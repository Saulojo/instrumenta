using Instrumenta.Core.Scenarios;
using Instrumenta.IO;
using Instrumenta.Modbus;
using Instrumenta.Sessions.Modbus;
using Instrumenta.Sessions.RealTime;
using Instrumenta.Sessions.Recording;
using Microsoft.Extensions.Logging;

namespace Instrumenta.Sessions;

/// <summary>Situação de uma planta em execução.</summary>
public enum InstanceStatus
{
    /// <summary>Avançando em tempo real.</summary>
    Running,

    /// <summary>Parou por uma exceção no passo; continua listada até ser encerrada ou expirar.</summary>
    Faulted,

    /// <summary>Encerrada: fora do laço e do gerenciador.</summary>
    Ended,

    /// <summary>
    /// Pausada: continua no laço, mas não avança (o tempo simulado e o watchdog param). Mestres e IHM continuam
    /// conectados; os comandos escritos valem no primeiro passo depois de retomar (D43).
    /// </summary>
    Paused,
}

/// <summary>Por que uma planta foi encerrada.</summary>
public enum EndReason
{
    /// <summary>A pedido (API ou código).</summary>
    Requested,

    /// <summary>Ficou sem cliente pelo tempo configurado.</summary>
    Expired,

    /// <summary>O servidor está encerrando.</summary>
    Shutdown,

    /// <summary>Chegou ao prazo de uma planta de visitante (<see cref="PlantInstance.ExpiresUtc"/>).</summary>
    TimeLimit,
}

/// <summary>Uma gravação de ensaio (RF07) feita nesta sessão da planta.</summary>
/// <param name="FileName">Nome do arquivo na pasta das gravações.</param>
/// <param name="StartedUtc">Início.</param>
/// <param name="EndedUtc">Fim; nulo se ainda está gravando.</param>
/// <param name="FirstStep">Passo de onde a gravação parte.</param>
/// <param name="LastStep">Último passo gravado.</param>
public sealed record RecordingInfo(string FileName, DateTimeOffset StartedUtc, DateTimeOffset? EndedUtc, long FirstStep, long LastStep);

/// <summary>Valor de um sinal externo da planta.</summary>
public readonly record struct SignalValue(string Name, double Value);

/// <summary>Estado de uma planta num instante: entradas e saídas externas, em SI (D06), do mesmo passo.</summary>
/// <param name="Status">Situação da planta.</param>
/// <param name="StepCount">Passos simulados.</param>
/// <param name="SimulatedSeconds">Tempo simulado.</param>
/// <param name="WatchdogTripped">Se o watchdog está disparado.</param>
/// <param name="Inputs">Entradas externas, na ordem do cenário.</param>
/// <param name="Outputs">Saídas externas, na ordem do cenário.</param>
public sealed record PlantState(
    InstanceStatus Status,
    long StepCount,
    double SimulatedSeconds,
    bool WatchdogTripped,
    IReadOnlyList<SignalValue> Inputs,
    IReadOnlyList<SignalValue> Outputs);

/// <summary>
/// Uma planta em execução no servidor: a planta do cenário, a sua imagem de I/O e os dados de quem a usa.
/// </summary>
/// <remarks>
/// O passo roda na thread do laço, sob a trava da instância; a leitura do estado usa a mesma trava, então vê
/// sempre um passo completo. Depois de <see cref="InstanceManager.End"/>, nenhum passo começa.
/// <para>
/// "Cliente" é quem mantém a planta em uso (o WebSocket da Etapa 7 e os mestres Modbus autorizados), por
/// <see cref="AttachClient"/> e <see cref="AttachMaster"/>. Parada além do tempo configurado, a planta expira: a de
/// visitante acaba, e a salva hiberna (D14; os tempos estão em <see cref="InstanceManagerOptions"/>).
/// </para>
/// </remarks>
public sealed class PlantInstance : IRealTimeStepper
{
    private readonly Lock _sync = new();
    private readonly TimeProvider _time;
    private readonly ILogger _logger;
    private readonly HashSet<string> _participants = new(StringComparer.Ordinal);
    private InstanceStatus _status = InstanceStatus.Running;
    private EndReason? _endReason;
    private string? _faultMessage;
    private int _clientCount;
    private int _masterCount;
    private DateTimeOffset _lastActivityUtc;
    private readonly List<PlantSubscription> _subscribers = [];
    private readonly PlantAlarms _alarms;
    private readonly PlantHistory _history = new();
    private readonly int _publishEverySteps;
    private readonly (string Path, int SampleEverySteps)? _recording;
    private RecordingFile? _recordingFile;
    private PlantRecorder? _recorder;
    private LoopRegistration? _registration;
    private int _run;
    private long _pausedTicks;
    private readonly Lock _settingsGate = new();
    private PlantSavedState? _finalState;
    private int _nextRecording;
    private readonly List<RecordingInfo> _recordings = [];
    private readonly List<PlantFault> _faults = [];
    private long _faultVersion;
    private long _injectionCursor;
    private DateTimeOffset? _expiresUtc;

    /// <param name="recording">Onde gravar o ensaio e de quanto em quanto amostrar; nulo para não gravar.</param>
    /// <param name="publishEverySteps">Um <see cref="PlantSnapshot"/> para os assinantes a cada tantos passos.</param>
    /// <param name="startModbus">
    /// Cria o Modbus da planta, já escutando numa porta; nulo se não houver porta livre, e então a planta não é
    /// criada (<see cref="ModbusPortsExhaustedException"/>). Roda antes de a gravação abrir o arquivo.
    /// </param>
    /// <param name="resume">
    /// Estado de onde continuar (D14); nulo para começar do estado inicial do cenário. Se não servir para o cenário,
    /// a planta não é criada (<see cref="CheckpointMismatchException"/>).
    /// </param>
    internal PlantInstance(
        Guid id,
        ScenarioEntry scenario,
        ulong noiseSeed,
        string? ownerId,
        (string Path, int SampleEverySteps)? recording,
        int publishEverySteps,
        Func<PlantInstance, PlantModbus?> startModbus,
        TimeProvider time,
        ILogger logger,
        PlantSavedState? resume = null)
    {
        Id = id;
        Scenario = scenario;
        NoiseSeed = noiseSeed;
        OwnerId = ownerId;
        _time = time;
        _logger = logger;
        ArgumentOutOfRangeException.ThrowIfLessThan(publishEverySteps, 1);
        _publishEverySteps = publishEverySteps;
        Events = new PlantEventLog(time);
        Presence = new PlantPresence(time);
        Io = new PlantIo(ScenarioPlant.Create(scenario.Definition, noiseSeed: noiseSeed));
        _alarms = new PlantAlarms(Io.Plant, Io.Map.InputRegisters.Where(p => p.IsTransmitter).Select(p => p.Signal));
        if (resume is not null)
        {
            RestoreState(resume);
        }

        CreatedUtc = time.GetUtcNow();
        _lastActivityUtc = CreatedUtc;
        Modbus = startModbus(this) ?? throw new ModbusPortsExhaustedException();
        Modbus.Device.Writes.ConflictsStarted += OnConflictsStarted;

        if (resume is not null)
        {
            // Nenhum mestre foi atendido ainda: a conexão só é respondida depois do pareamento (D38).
            Modbus.UnitId = resume.UnitId;
            Modbus.Pairing.TrySetPolicy(resume.MasterPolicy);
        }

        _recording = recording;
        StartRecording(resume?.Io);
    }

    /// <summary>
    /// Estado da planta no momento em que ela foi encerrada, para retomá-la depois (D14); nulo enquanto ela roda e
    /// se ela parou por falha (o passo que falhou ficou pela metade).
    /// </summary>
    public PlantSavedState? FinalState
    {
        get
        {
            lock (_sync)
            {
                return _finalState;
            }
        }
    }

    /// <summary>Estado atual, entre dois passos; nulo se a planta não estiver rodando nem pausada.</summary>
    public PlantSavedState? CaptureState()
    {
        MasterPolicy policy = Modbus.Pairing.Policy;
        lock (_sync)
        {
            return CaptureStateLocked(policy);
        }
    }

    /// <summary>
    /// Arquivo CSV da gravação do ensaio (RF07) desde o último reinício; nulo se a planta não grava. Cada reinício
    /// fecha o arquivo e começa outro (<c>{id}-{reinício}.csv</c>), porque a gravação recomeça do passo 0 (D41).
    /// </summary>
    public string? RecordingPath
    {
        get
        {
            lock (_sync)
            {
                return _recordingFile?.Path;
            }
        }
    }

    /// <summary>Número do reinício (0 até o primeiro).</summary>
    public int Run
    {
        get
        {
            lock (_sync)
            {
                return _run;
            }
        }
    }

    /// <summary>Sinais que podem virar alarme: os da seção <c>hmi</c> do cenário e o watchdog, por último.</summary>
    public IReadOnlyList<string> AlarmSignals => _alarms.Signals;

    /// <summary>Intervalo de tempo simulado entre dois <see cref="PlantSnapshot"/> publicados.</summary>
    public double PublishPeriodSeconds => _publishEverySteps * Scenario.Definition.StepSeconds;

    public Guid Id { get; }

    public ScenarioEntry Scenario { get; }

    public string ScenarioId => Scenario.Id;

    /// <summary>Semente do ruído dos instrumentos (D22, D25).</summary>
    public ulong NoiseSeed { get; }

    /// <summary>Dono: quem pode usar a planta (Etapa 10); nulo para uma planta sem dono.</summary>
    public string? OwnerId { get; }

    /// <summary>Nome dado pelo dono; nulo numa planta sem nome.</summary>
    public string? Name { get; set; }

    /// <summary>Se a planta é salva: ao encerrar, hiberna.</summary>
    public bool Saved { get; init; }

    /// <summary>Atividade de turma a que a planta pertence; nula numa planta de conta ou de visitante (D87).</summary>
    public PlantActivity? Activity { get; init; }

    /// <summary>Última ação do professor que a planta já recebeu (D92).</summary>
    public long InjectionCursor
    {
        get
        {
            lock (_sync)
            {
                return _injectionCursor;
            }
        }

        set
        {
            lock (_sync)
            {
                _injectionCursor = value;
            }
        }
    }

    /// <summary>Alarmes ativos agora.</summary>
    public AlarmSet Alarms
    {
        get
        {
            lock (_sync)
            {
                return _alarms.Current;
            }
        }
    }

    /// <summary>Endereço de onde a planta foi criada, se há limite por endereço.</summary>
    public string? CreatorAddress { get; init; }

    /// <summary>
    /// Quando a planta encerra, mesmo em uso: o prazo do visitante ou o fim da atividade; nulo se não tem prazo.
    /// </summary>
    public DateTimeOffset? ExpiresUtc
    {
        get
        {
            lock (_sync)
            {
                return _expiresUtc;
            }
        }

        set
        {
            lock (_sync)
            {
                _expiresUtc = value;
            }
        }
    }

    /// <summary>Porta que a planta tinha antes, se não estava livre ao retomar (D14).</summary>
    public int? PreviousPort { get; internal set; }

    /// <summary>Gravações desta sessão, da mais antiga para a mais nova.</summary>
    public IReadOnlyList<RecordingInfo> Recordings
    {
        get
        {
            lock (_sync)
            {
                return [.. _recordings.Select(r => r.EndedUtc is null ? r with { LastStep = Io.Plant.Clock.StepCount } : r)];
            }
        }
    }

    public DateTimeOffset CreatedUtc { get; }

    /// <summary>Imagem de I/O e configurações; é o que o Modbus (Etapa 6) e a IHM (Etapas 7 e 8) usam.</summary>
    public PlantIo Io { get; }

    /// <summary>Servidor Modbus da planta: porta, Unit ID, pareamento e conexões dos mestres.</summary>
    public PlantModbus Modbus { get; }

    /// <summary>Log da planta: eventos do Modbus e ações das pessoas (RF05).</summary>
    public PlantEventLog Events { get; }

    /// <summary>Quem está com a planta aberta agora.</summary>
    public PlantPresence Presence { get; }

    /// <summary>Pontos do mapa que mais de um mestre está escrevendo agora (D84).</summary>
    public IReadOnlyList<(IoMapEntry Point, WriteConflict Conflict)> Conflicts() =>
        Modbus.Device.Writes.Conflicts(_time.GetUtcNow()) is { Count: > 0 } conflicts ? ByPoint(conflicts) : [];

    /// <summary>Configurações de comunicação pedidas (as de I/O valem a partir do passo seguinte).</summary>
    public PlantSettings Settings => new(Io.RequestedSettings, Modbus.UnitId, Modbus.Pairing.Policy);

    /// <summary>Nome nos logs do laço.</summary>
    string IRealTimeStepper.Name => $"Planta {Id}";

    public InstanceStatus Status
    {
        get
        {
            lock (_sync)
            {
                return _status;
            }
        }
    }

    public EndReason? EndReason
    {
        get
        {
            lock (_sync)
            {
                return _endReason;
            }
        }
    }

    /// <summary>Mensagem da exceção que parou a planta, se ela estiver em falha.</summary>
    public string? FaultMessage
    {
        get
        {
            lock (_sync)
            {
                return _faultMessage;
            }
        }
    }

    /// <summary>Quem está ligado agora: todos os clientes e, entre eles, os mestres Modbus.</summary>
    internal (int Clients, int Masters) Usage
    {
        get
        {
            lock (_sync)
            {
                return (_clientCount, _masterCount);
            }
        }
    }

    public int ClientCount
    {
        get
        {
            lock (_sync)
            {
                return _clientCount;
            }
        }
    }

    /// <summary>Última atividade: criação, <see cref="Touch"/> ou saída de um cliente.</summary>
    public DateTimeOffset LastActivityUtc
    {
        get
        {
            lock (_sync)
            {
                return _lastActivityUtc;
            }
        }
    }

    /// <summary>Contas com acesso à planta, além do dono (D46).</summary>
    public IReadOnlyList<string> Participants
    {
        get
        {
            lock (_sync)
            {
                return [.. _participants.Order(StringComparer.Ordinal)];
            }
        }
    }

    /// <summary>Quanto a planta acompanhou o relógio (deriva, RNF05).</summary>
    public RealTimeTracking Tracking
    {
        get
        {
            LoopRegistration? registration;
            lock (_sync)
            {
                registration = _registration;
            }

            return registration?.GetTracking() ?? new RealTimeTracking(0, 0.0, 0.0, 0.0);
        }
    }

    /// <summary>Thread do laço que avança a planta.</summary>
    public int LoopThreadIndex
    {
        get
        {
            lock (_sync)
            {
                return _registration?.ThreadIndex ?? -1;
            }
        }
    }

    /// <summary>Se a conta recebeu acesso à planta.</summary>
    public bool IsParticipant(string userId)
    {
        lock (_sync)
        {
            return _participants.Contains(userId);
        }
    }

    /// <summary>Dá acesso à planta. Falso se a conta já tinha.</summary>
    public bool AddParticipant(string userId)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(userId);
        lock (_sync)
        {
            return _participants.Add(userId);
        }
    }

    /// <summary>
    /// Tira o acesso. O estado é publicado na hora: as conexões conferem o acesso a cada estado, e a de quem saiu
    /// fecha sem esperar o próximo passo (que não vem numa planta em falha).
    /// </summary>
    public bool RemoveParticipant(string userId)
    {
        lock (_sync)
        {
            if (!_participants.Remove(userId))
            {
                return false;
            }

            PublishLocked();
            return true;
        }
    }

    /// <summary>Marca atividade agora (por exemplo, uma consulta pela API).</summary>
    public void Touch()
    {
        lock (_sync)
        {
            _lastActivityUtc = _time.GetUtcNow();
        }
    }

    /// <summary>
    /// Registra um cliente (uma página aberta). Descartar o objeto devolvido tira o cliente e conta como atividade.
    /// </summary>
    public IDisposable AttachClient() => Attach(master: false);

    /// <summary>Registra um mestre Modbus autorizado; enquanto houver algum, a planta não expira.</summary>
    public IDisposable AttachMaster() => Attach(master: true);

    private ClientLease Attach(bool master)
    {
        lock (_sync)
        {
            _clientCount++;
            _masterCount += master ? 1 : 0;
            _lastActivityUtc = _time.GetUtcNow();
        }

        return new ClientLease(this, master);
    }

    public PlantState GetState()
    {
        lock (_sync)
        {
            ScenarioPlant plant = Io.Plant;
            var inputs = new SignalValue[plant.InputNames.Count];
            for (int i = 0; i < inputs.Length; i++)
            {
                inputs[i] = new SignalValue(plant.InputNames[i], plant.GetInput(i));
            }

            var readings = new double[plant.OutputNames.Count];
            Io.CopyReadings(readings);
            var outputs = new SignalValue[readings.Length];
            for (int i = 0; i < outputs.Length; i++)
            {
                outputs[i] = new SignalValue(plant.OutputNames[i], readings[i]);
            }

            return new PlantState(_status, plant.Clock.StepCount, plant.Clock.TimeSeconds, Io.WatchdogTripped, inputs, outputs);
        }
    }

    void IRealTimeStepper.Step()
    {
        lock (_sync)
        {
            if (_status == InstanceStatus.Paused)
            {
                // Pausada: a planta não avança, mas a IHM continua recebendo o estado (e, com ele, o monitor).
                if (_subscribers.Count > 0 && ++_pausedTicks % _publishEverySteps == 0)
                {
                    PublishLocked();
                }

                return;
            }

            if (_status != InstanceStatus.Running)
            {
                return;
            }

            Io.Step();
            _recorder?.OnStepCompleted();
            SyncFaultsLocked();
            _alarms.Evaluate(Io.Plant, Io.WatchdogTripped, _time);
            if (Io.Plant.Clock.StepCount % _publishEverySteps == 0)
            {
                // O histórico da sessão (D47) guarda cada estado publicado, com ou sem alguém olhando.
                PlantSnapshot snapshot = CreateSnapshotLocked();
                _history.Add(snapshot.SimulatedSeconds, snapshot.Inputs, snapshot.Outputs);
                PublishLocked(snapshot);
            }
        }
    }

    /// <summary>
    /// Histórico da sessão (D47): os estados publicados desde a criação ou o último reinício, os mais antigos
    /// reduzidos a 1 por segundo.
    /// </summary>
    public HistorySnapshot History()
    {
        lock (_sync)
        {
            return new HistorySnapshot(_run, _history.Samples());
        }
    }

    /// <summary>
    /// Assina o estado da planta: o estado atual chega logo, e depois um a cada <see cref="PublishPeriodSeconds"/>
    /// de tempo simulado. Numa planta encerrada, a assinatura já vem completada.
    /// </summary>
    public PlantSubscription Subscribe()
    {
        var subscription = new PlantSubscription(RemoveSubscriber);
        lock (_sync)
        {
            if (_status != InstanceStatus.Ended)
            {
                _subscribers.Add(subscription);
                subscription.Publish(CreateSnapshotLocked());
                return subscription;
            }
        }

        subscription.Complete();
        return subscription;
    }

    /// <summary>
    /// Muda um distúrbio da seção <c>hmi</c> do cenário (D39). O valor é limitado à faixa do cenário e vale no
    /// passo seguinte (D06); a gravação o registra junto com as entradas da planta. Falso se a entrada não for
    /// um distúrbio do cenário, se o valor não for finito ou se a planta não estiver rodando.
    /// </summary>
    /// <param name="input">Entrada do distúrbio.</param>
    /// <param name="value">Valor na unidade da planta.</param>
    /// <param name="author">Quem mudou, para o log.</param>
    public bool SetDisturbance(string input, double value, string? author = null)
    {
        DisturbanceDefinition? disturbance = Scenario.Definition.Hmi?.Disturbances.FirstOrDefault(d => d.Input == input);
        if (disturbance is null || !double.IsFinite(value))
        {
            return false;
        }

        double clamped = Math.Clamp(value, disturbance.Min, disturbance.Max);
        lock (_sync)
        {
            if (_status is not (InstanceStatus.Running or InstanceStatus.Paused))
            {
                return false;
            }

            if (Io.Plant.GetInput(input) == clamped)
            {
                return true;
            }

            Io.Plant.SetInput(input, clamped);
        }

        SessionsLog.DisturbanceChanged(_logger, Id, input, clamped);
        double engineering = double.Parse(
            (clamped * disturbance.UnitFactor).ToString("G9", System.Globalization.CultureInfo.InvariantCulture),
            System.Globalization.CultureInfo.InvariantCulture);
        Events.Add(
            PlantEventKinds.DisturbanceChanged,
            WithAuthor(author, new("signal", input), new("value", SettingText.Of(engineering)), new("unit", disturbance.Unit)));
        return true;
    }

    /// <summary>Falhas injetadas em vigor (D89).</summary>
    public IReadOnlyList<PlantFault> Faults
    {
        get
        {
            lock (_sync)
            {
                return [.. _faults];
            }
        }
    }

    /// <summary>
    /// Injeta uma falha num transmissor (D89), no lugar da que ele tiver. Vale no passo seguinte e, com a planta
    /// pausada, já na imagem. Falso se o sinal não for de um transmissor do mapa, se a duração não servir ou se a planta
    /// não estiver rodando nem pausada.
    /// </summary>
    /// <param name="signal">Sinal do transmissor.</param>
    /// <param name="fault">Falha.</param>
    /// <param name="durationSeconds">Duração em tempo simulado; nula para durar até ser retirada.</param>
    /// <param name="announced">Se quem opera a planta é avisado, com um alarme.</param>
    /// <param name="author">Quem injeta, para o log.</param>
    public bool InjectFault(string signal, TransmitterFault fault, double? durationSeconds, bool announced, string? author = null)
    {
        if (fault == TransmitterFault.None
            || !Enum.IsDefined(fault)
            || (durationSeconds is double seconds && (!double.IsFinite(seconds) || seconds <= 0.0))
            || Transmitter(signal) is not AnalogPoint point)
        {
            return false;
        }

        lock (_sync)
        {
            if (_status is not (InstanceStatus.Running or InstanceStatus.Paused))
            {
                return false;
            }

            Io.SetFault(point.Address, fault, durationSeconds);
            _faults.RemoveAll(f => f.Signal == signal);
            _faults.Add(new PlantFault(signal, fault, announced, _time.GetUtcNow(), author));
            OnFaultsChangedLocked();
        }

        PlantEventArgument[] arguments = [new("signal", signal), new("fault", SettingText.Of(fault))];
        Events.Record(
            PlantEventKinds.FaultInjected,
            restricted: !announced,
            WithAuthor(author, durationSeconds is double s ? [.. arguments, new("seconds", SettingText.Of(s))] : arguments));
        return true;
    }

    /// <summary>Retira a falha de um transmissor. Falso se ele não tem nenhuma.</summary>
    public bool RemoveFault(string signal, string? author = null)
    {
        PlantFault? removed;
        lock (_sync)
        {
            removed = _faults.Find(f => f.Signal == signal);
            if (removed is null || _status is not (InstanceStatus.Running or InstanceStatus.Paused))
            {
                return false;
            }

            Io.SetFault(Transmitter(signal)!.Address, TransmitterFault.None);
            _faults.Remove(removed);
            OnFaultsChangedLocked();
        }

        Events.Record(
            PlantEventKinds.FaultRemoved,
            restricted: !removed.Announced,
            WithAuthor(author, new("signal", signal), new("fault", SettingText.Of(removed.Fault))));
        return true;
    }

    private AnalogPoint? Transmitter(string signal) => Io.Map.InputRegisters.FirstOrDefault(p => p.IsTransmitter && p.Signal == signal);

    private void OnFaultsChangedLocked()
    {
        _alarms.SetAnnouncedFaults(_faults.Where(f => f.Announced).Select(f => f.Signal));
        if (_status == InstanceStatus.Paused)
        {
            Io.RepublishInputs();
            _faultVersion = Io.FaultVersion;
            _alarms.Evaluate(Io.Plant, Io.WatchdogTripped, _time);
            PublishLocked();
        }
    }

    /// <summary>Depois de um passo: esquece as falhas que chegaram ao fim do prazo.</summary>
    private void SyncFaultsLocked()
    {
        long version = Io.FaultVersion;
        if (version == _faultVersion)
        {
            return;
        }

        _faultVersion = version;
        IReadOnlyList<ActiveTransmitterFault> active = Io.GetFaults();
        foreach (PlantFault ended in _faults.Where(f => !active.Any(a => a.Signal == f.Signal)).ToList())
        {
            _faults.Remove(ended);
            Events.Record(
                PlantEventKinds.FaultEnded, restricted: !ended.Announced, new("signal", ended.Signal), new("fault", SettingText.Of(ended.Fault)));
        }

        _alarms.SetAnnouncedFaults(_faults.Where(f => f.Announced).Select(f => f.Signal));
    }

    /// <summary>
    /// Reinicia a planta no estado inicial do cenário, com a mesma semente (D41): a imagem de I/O, o Modbus e os
    /// mestres continuam como estão, e os comandos do mestre valem já no primeiro passo. Os distúrbios voltam
    /// ao valor inicial. Se a planta grava, o arquivo atual é fechado e outro começa. Uma planta pausada continua
    /// pausada. Falso se a planta não estiver rodando nem pausada.
    /// </summary>
    /// <param name="author">Quem reiniciou, para o log de comunicação.</param>
    public bool Restart(string? author = null)
    {
        RecordingFile? previousFile;
        long stepCount;
        int run;
        lock (_sync)
        {
            if (_status is not (InstanceStatus.Running or InstanceStatus.Paused))
            {
                return false;
            }

            stepCount = Io.Plant.Clock.StepCount;
            EndRecordingLocked();
            Io.ReplacePlant(ScenarioPlant.Create(Scenario.Definition, noiseSeed: NoiseSeed));
            _alarms.Clear();
            _history.Clear();
            run = ++_run;

            previousFile = _recordingFile;
            if (previousFile is not null)
            {
                Io.LatchObserver = null;
                StartRecording();
            }

            PublishLocked();
        }

        CompleteRecording(previousFile);
        SessionsLog.InstanceRestarted(_logger, Id, run, stepCount);
        Events.Add(PlantEventKinds.Restarted, WithAuthor(author, new PlantEventArgument("run", SettingText.Of(run))));
        return true;
    }

    /// <summary>
    /// Pausa a planta: ela deixa de avançar, com o estado intacto, até <see cref="Resume"/> (D43). Falso se não
    /// estiver rodando.
    /// </summary>
    /// <param name="author">Quem pausou, para o log de comunicação.</param>
    public bool Pause(string? author = null) => ChangeRunState(InstanceStatus.Running, InstanceStatus.Paused, PlantEventKinds.Paused, author);

    /// <summary>Retoma a planta pausada do mesmo estado. Falso se não estiver pausada.</summary>
    /// <param name="author">Quem retomou, para o log de comunicação.</param>
    public bool Resume(string? author = null) => ChangeRunState(InstanceStatus.Paused, InstanceStatus.Running, PlantEventKinds.Resumed, author);

    /// <summary>
    /// Muda as configurações de comunicação (só os campos dados). Tudo é conferido antes: ou todas as mudanças
    /// valem, ou nenhuma. As de I/O valem a partir do passo seguinte (D31 regrava os comandos ao trocar o
    /// formato); o Unit ID, na próxima requisição. Cada valor que de fato mudou vira uma linha no log, com o
    /// valor antigo, o novo e o autor.
    /// </summary>
    /// <param name="update">Campos a mudar.</param>
    /// <param name="author">Quem mudou (até as contas, o IP do navegador).</param>
    /// <param name="byActivity">Se quem muda é a atividade, que não está sujeita à trava do bloco de diagnóstico (D90).</param>
    public SettingsUpdateResult UpdateSettings(PlantSettingsUpdate update, string? author = null, bool byActivity = false)
    {
        ArgumentNullException.ThrowIfNull(update);
        if ((update.Format is { } format && !Enum.IsDefined(format))
            || (update.WordOrder is { } order && !Enum.IsDefined(order))
            || (update.MasterPolicy is { } policy && !Enum.IsDefined(policy))
            || update.UnitId == 0
            || (update.WatchdogTimeoutSeconds is double timeout && (!double.IsFinite(timeout) || timeout <= 0.0 || timeout > MaxWatchdogTimeoutSeconds)))
        {
            return SettingsUpdateResult.Invalid;
        }

        var changes = new List<(string Name, string Old, string New)>();
        lock (_settingsGate)
        {
            InstanceStatus status = Status;
            if (status is not (InstanceStatus.Running or InstanceStatus.Paused))
            {
                return SettingsUpdateResult.PlantNotRunning;
            }

            PlantSettings before = Settings;
            if (!byActivity && Activity?.DiagnosticsLocked == true
                && update.DiagnosticsEnabled is bool diagnostics && diagnostics != before.Io.DiagnosticsEnabled)
            {
                return SettingsUpdateResult.DiagnosticsLocked;
            }

            if (update.MasterPolicy is { } newPolicy && newPolicy != before.MasterPolicy)
            {
                if (!Modbus.Pairing.TrySetPolicy(newPolicy))
                {
                    return SettingsUpdateResult.SeveralMastersAuthorized;
                }

                changes.Add((PlantSettingNames.MasterPolicy, SettingText.Of(before.MasterPolicy), SettingText.Of(newPolicy)));
            }

            IoSettings io = before.Io;
            IoSettings next = io with
            {
                Format = update.Format ?? io.Format,
                WordOrder = update.WordOrder ?? io.WordOrder,
                WatchdogEnabled = update.WatchdogEnabled ?? io.WatchdogEnabled,
                WatchdogTimeoutSeconds = update.WatchdogTimeoutSeconds ?? io.WatchdogTimeoutSeconds,
                DiagnosticsEnabled = update.DiagnosticsEnabled ?? io.DiagnosticsEnabled,
            };
            if (next != io)
            {
                Io.UpdateSettings(next);
                Compare(PlantSettingNames.Format, SettingText.Of(io.Format), SettingText.Of(next.Format));
                Compare(PlantSettingNames.WordOrder, SettingText.Of(io.WordOrder), SettingText.Of(next.WordOrder));
                Compare(PlantSettingNames.WatchdogEnabled, SettingText.Of(io.WatchdogEnabled), SettingText.Of(next.WatchdogEnabled));
                Compare(PlantSettingNames.WatchdogTimeout, SettingText.Of(io.WatchdogTimeoutSeconds), SettingText.Of(next.WatchdogTimeoutSeconds));
                Compare(PlantSettingNames.DiagnosticsEnabled, SettingText.Of(io.DiagnosticsEnabled), SettingText.Of(next.DiagnosticsEnabled));
            }

            if (update.UnitId is byte unitId && unitId != before.UnitId)
            {
                Modbus.UnitId = unitId;
                changes.Add((PlantSettingNames.UnitId, SettingText.Of(before.UnitId), SettingText.Of(unitId)));
            }

            foreach ((string name, string old, string value) in changes)
            {
                Events.Add(
                    PlantEventKinds.SettingChanged,
                    WithAuthor(author, new("setting", name), new("old", old), new("new", value)));
                SessionsLog.SettingChanged(_logger, Id, name, old, value);
            }
        }

        return SettingsUpdateResult.Applied;

        void Compare(string name, string old, string value)
        {
            if (!string.Equals(old, value, StringComparison.Ordinal))
            {
                changes.Add((name, old, value));
            }
        }
    }

    /// <summary>
    /// Força uma entrada que o mestre lê (D30): uma entrada discreta (valor diferente de zero = 1) ou o input
    /// register de um sinal, em unidade de engenharia. Vale a partir do passo seguinte (com a planta pausada, já
    /// na imagem). Falso se o sinal não estiver nessa área do mapa ou se o valor não for finito.
    /// </summary>
    /// <param name="area">Entrada discreta ou input register.</param>
    /// <param name="signal">Sinal (ou <c>watchdog</c>, para a entrada discreta do watchdog).</param>
    /// <param name="value">Valor em unidade de engenharia; nas entradas discretas, 0 ou 1.</param>
    /// <param name="author">Quem forçou, para o log de comunicação.</param>
    public bool Force(ModbusArea area, string signal, double value, string? author = null)
    {
        if (!double.IsFinite(value) || FindForceable(area, signal) is not int address)
        {
            return false;
        }

        bool done = area == ModbusArea.DiscreteInput
            ? Io.ForceDiscreteInput(address, value != 0.0)
            : Io.ForceInputRegister(address, value);
        if (!done)
        {
            return false;
        }

        double logged = area == ModbusArea.DiscreteInput ? (value != 0.0 ? 1.0 : 0.0) : value;
        RepublishInputsIfPaused();
        Events.Add(
            PlantEventKinds.InputForced,
            WithAuthor(author, new("area", SettingText.OfArea(area)), new("signal", signal), new("value", SettingText.Of(logged))));
        return true;
    }

    /// <summary>Libera uma entrada forçada. Falso se o sinal não estiver nessa área do mapa.</summary>
    /// <param name="area">Entrada discreta ou input register.</param>
    /// <param name="signal">Sinal.</param>
    /// <param name="author">Quem liberou, para o log de comunicação.</param>
    public bool Release(ModbusArea area, string signal, string? author = null)
    {
        if (FindForceable(area, signal) is not int address)
        {
            return false;
        }

        bool done = area == ModbusArea.DiscreteInput ? Io.ReleaseDiscreteInput(address) : Io.ReleaseInputRegister(address);
        if (!done)
        {
            return false;
        }

        RepublishInputsIfPaused();
        Events.Add(PlantEventKinds.InputReleased, WithAuthor(author, new("area", SettingText.OfArea(area)), new("signal", signal)));
        return true;
    }

    /// <summary>Maior tempo limite do watchdog aceito pela tela de configurações, em segundos.</summary>
    public const double MaxWatchdogTimeoutSeconds = 600.0;

    private int? FindForceable(ModbusArea area, string signal)
    {
        IoMap map = Io.Map;
        return area switch
        {
            ModbusArea.DiscreteInput when signal == IoMap.WatchdogSignal => map.WatchdogStatusDiscreteInput,
            ModbusArea.DiscreteInput => map.DiscreteInputs.FirstOrDefault(p => p.Signal == signal)?.Address,
            ModbusArea.InputRegister => map.InputRegisters.FirstOrDefault(p => p.Signal == signal)?.Address,
            _ => null,
        };
    }

    /// <summary>
    /// Com a planta pausada, não há passo para publicar as medições: publica já, para o mestre ler o valor forçado
    /// (ou liberado) e o monitor mostrar a marca.
    /// </summary>
    private void RepublishInputsIfPaused()
    {
        lock (_sync)
        {
            if (_status == InstanceStatus.Paused)
            {
                Io.RepublishInputs();
            }
        }
    }

    private bool ChangeRunState(InstanceStatus from, InstanceStatus to, string kind, string? author)
    {
        long step;
        lock (_sync)
        {
            if (_status != from)
            {
                return false;
            }

            _status = to;
            _pausedTicks = 0;
            step = Io.Plant.Clock.StepCount;
            PublishLocked();
        }

        SessionsLog.RunStateChanged(_logger, Id, to, step);
        Events.Add(kind, WithAuthor(author, new PlantEventArgument("step", step.ToString(System.Globalization.CultureInfo.InvariantCulture))));
        return true;
    }

    /// <summary>Registra no log uma ação feita fora da planta em execução (nome, pessoas, convites).</summary>
    public void LogAction(string kind, string? author, params PlantEventArgument[] arguments) =>
        Events.Add(kind, WithAuthor(author, arguments));

    private void OnConflictsStarted(IReadOnlyList<WriteConflict> started)
    {
        foreach ((IoMapEntry point, WriteConflict conflict) in ByPoint(started))
        {
            IReadOnlyList<string> writers = conflict.Writers;
            Events.Add(
                PlantEventKinds.WriteConflict,
                new PlantEventArgument("area", SettingText.OfArea(point.Area)),
                new PlantEventArgument("signal", point.Signal),
                new PlantEventArgument("register", point.Address.ToString(System.Globalization.CultureInfo.InvariantCulture)),
                new PlantEventArgument("first", writers[0]),
                new PlantEventArgument("second", writers[1]));
        }
    }

    /// <summary>
    /// Os conflitos por ponto do mapa, no formato atual: um <c>float32</c> ocupa dois registradores e conta uma vez.
    /// Registradores fora do mapa não comandam nada e ficam de fora.
    /// </summary>
    private List<(IoMapEntry Point, WriteConflict Conflict)> ByPoint(IReadOnlyList<WriteConflict> conflicts)
    {
        var points = new List<(IoMapEntry, WriteConflict)>();
        foreach (IoMapEntry point in Io.Map.Describe(Io.RequestedSettings.Format))
        {
            if (conflicts.FirstOrDefault(c => c.Area == point.Area && c.Address >= point.Address && c.Address < point.Address + point.Length) is { } conflict)
            {
                points.Add((point, conflict));
            }
        }

        return points;
    }

    private static PlantEventArgument[] WithAuthor(string? author, params PlantEventArgument[] arguments) =>
        string.IsNullOrEmpty(author) ? arguments : [.. arguments, new PlantEventArgument("author", author)];

    /// <param name="policy">
    /// Mestres permitidos, lidos antes de fechar a trava da planta: o pareamento chama a planta
    /// (<see cref="AttachClient"/>) com a trava dele fechada, e a ordem contrária travaria os dois.
    /// </param>
    private PlantSavedState? CaptureStateLocked(MasterPolicy policy)
    {
        if (_status is not (InstanceStatus.Running or InstanceStatus.Paused))
        {
            return null;
        }

        return new PlantSavedState(
            PlantSavedState.CurrentVersion,
            Scenario.Id,
            NoiseSeed,
            _run,
            _status == InstanceStatus.Paused,
            Modbus.UnitId,
            policy,
            Io.Plant.StateHash().ToString("x16", System.Globalization.CultureInfo.InvariantCulture),
            Io.Capture(),
            _faults.Count > 0 ? [.. _faults] : null,
            _injectionCursor);
    }

    private void RestoreState(PlantSavedState state)
    {
        if (state.ScenarioId != Scenario.Id)
        {
            throw new CheckpointMismatchException($"o estado salvo é do cenário '{state.ScenarioId}', não de '{Scenario.Id}'.");
        }

        Io.Restore(state.Io);
        string hash = Io.Plant.StateHash().ToString("x16", System.Globalization.CultureInfo.InvariantCulture);
        if (hash != state.StateHash)
        {
            throw new CheckpointMismatchException($"o hash do estado restaurado ({hash}) difere do gravado ({state.StateHash}).");
        }

        _run = state.Run;
        _status = state.Paused ? InstanceStatus.Paused : InstanceStatus.Running;

        _injectionCursor = state.InjectionCursor;
        _faults.AddRange(state.Faults ?? []);
        _faultVersion = Io.FaultVersion;
        _alarms.SetAnnouncedFaults(_faults.Where(f => f.Announced).Select(f => f.Signal));

        // Pausada, a planta não dá passo: os alarmes que estavam ativos aparecem já.
        _alarms.Evaluate(Io.Plant, Io.WatchdogTripped, _time);
    }

    /// <summary>
    /// Abre o próximo arquivo de gravação da planta: <c>{id}.csv</c>, <c>{id}-1.csv</c>… Uma planta retomada pula os
    /// que já existem, dos ensaios de antes de hibernar. Chamado no construtor ou sob a trava.
    /// </summary>
    /// <param name="initialState">De onde a gravação parte; nulo se for do passo 0.</param>
    private void StartRecording(PlantIoCheckpoint? initialState = null)
    {
        if (_recording is not var (path, sampleEverySteps))
        {
            return;
        }

        string runPath;
        do
        {
            runPath = _nextRecording == 0 ? path : System.IO.Path.ChangeExtension(path, null) + $"-{_nextRecording}.csv";
            _nextRecording++;
        }
        while (File.Exists(runPath));

        _recordingFile = new RecordingFile(runPath, _logger);
        var header = new RecordingHeader(Scenario.Id, NoiseSeed, Scenario.Definition.StepSeconds, sampleEverySteps, InitialState: initialState);
        _recorder = new PlantRecorder(Io, header, _recordingFile.WriteLine);
        long firstStep = Io.Plant.Clock.StepCount;
        _recordings.Add(new RecordingInfo(System.IO.Path.GetFileName(runPath), _time.GetUtcNow(), null, firstStep, firstStep));
    }

    private void EndRecordingLocked()
    {
        if (_recordings is [.., { EndedUtc: null } current])
        {
            _recordings[^1] = current with { EndedUtc = _time.GetUtcNow(), LastStep = Io.Plant.Clock.StepCount };
        }
    }

    private void CompleteRecording(RecordingFile? file)
    {
        if (file is not null && !file.Complete(RecordingFlushTimeout))
        {
            SessionsLog.RecordingNotFlushed(_logger, file.Path, RecordingFlushTimeout.TotalSeconds);
        }
    }

    private PlantSnapshot CreateSnapshotLocked()
    {
        ScenarioPlant plant = Io.Plant;
        var inputs = new double[plant.InputNames.Count];
        for (int i = 0; i < inputs.Length; i++)
        {
            inputs[i] = plant.GetInput(i);
        }

        var outputs = new double[plant.OutputNames.Count];
        Io.CopyReadings(outputs);

        return new PlantSnapshot(plant.Clock.StepCount, plant.Clock.TimeSeconds, _run, _status, Io.WatchdogTripped, inputs, outputs, _alarms.Current);
    }

    private void PublishLocked(PlantSnapshot? ready = null)
    {
        if (_subscribers.Count == 0)
        {
            return;
        }

        PlantSnapshot snapshot = ready ?? CreateSnapshotLocked();
        foreach (PlantSubscription subscriber in _subscribers)
        {
            subscriber.Publish(snapshot);
        }
    }

    private void RemoveSubscriber(PlantSubscription subscription)
    {
        lock (_sync)
        {
            _subscribers.Remove(subscription);
        }
    }

    void IRealTimeStepper.OnFault(Exception exception)
    {
        lock (_sync)
        {
            if (_status != InstanceStatus.Running)
            {
                return;
            }

            _status = InstanceStatus.Faulted;
            _faultMessage = exception.Message;
            PublishLocked();
        }

        SessionsLog.InstanceFaulted(_logger, Id, exception.Message);
    }

    internal void AttachToLoop(LoopRegistration registration)
    {
        lock (_sync)
        {
            _registration = registration;
        }
    }

    /// <summary>
    /// Fecha o Modbus, tira a planta do laço e fecha a gravação. Ao retornar, nenhum mestre está conectado,
    /// nenhum passo novo começa, o arquivo da gravação está completo e as assinaturas receberam o estado final e
    /// foram completadas. Falso se já estava encerrada.
    /// </summary>
    internal bool End(EndReason reason)
    {
        LoopRegistration? registration;
        RecordingFile? recordingFile;
        PlantSubscription[] subscribers;
        MasterPolicy policy = Modbus.Pairing.Policy;
        lock (_sync)
        {
            if (_status == InstanceStatus.Ended)
            {
                return false;
            }

            _finalState = CaptureStateLocked(policy);
            EndRecordingLocked();
            _status = InstanceStatus.Ended;
            _endReason = reason;
            registration = _registration;
            recordingFile = _recordingFile;
            PublishLocked();
            subscribers = [.. _subscribers];
            _subscribers.Clear();
        }

        Modbus.Dispose();
        registration?.Dispose();
        CompleteRecording(recordingFile);
        foreach (PlantSubscription subscriber in subscribers)
        {
            subscriber.Complete();
        }

        return true;
    }

    private static readonly TimeSpan RecordingFlushTimeout = TimeSpan.FromSeconds(5);

    private void Detach(bool master)
    {
        lock (_sync)
        {
            _clientCount--;
            _masterCount -= master ? 1 : 0;
            _lastActivityUtc = _time.GetUtcNow();
        }
    }

    private sealed class ClientLease(PlantInstance owner, bool master) : IDisposable
    {
        private int _disposed;

        public void Dispose()
        {
            if (Interlocked.Exchange(ref _disposed, 1) == 0)
            {
                owner.Detach(master);
            }
        }
    }
}

/// <summary>Nenhuma porta Modbus livre na faixa: a planta não pode ser criada.</summary>
internal sealed class ModbusPortsExhaustedException() : Exception("Nenhuma porta Modbus livre na faixa configurada.");
