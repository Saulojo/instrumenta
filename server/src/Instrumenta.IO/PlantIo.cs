using Instrumenta.Core.Scenarios;

namespace Instrumenta.IO;

/// <summary>
/// Liga uma planta à sua imagem de I/O, como cartões de entrada e saída ligam um processo a um CLP.
/// </summary>
/// <remarks>
/// Cada passo (<see cref="Step"/>) tem três fases:
/// 1. <b>Comandos</b>: as configurações pendentes entram em vigor; coils e holding registers são copiados da
///    imagem, de uma vez, e convertidos em entradas da planta (contagens → mA → valor pela faixa). O watchdog é
///    avaliado e, se disparado, impõe o estado seguro. Uma escrita do mestre depois dessa cópia só vale no
///    passo seguinte (D06).
/// 2. <b>Planta</b>: avança um passo.
/// 3. <b>Medições</b>: as saídas da planta viram corrente (pela faixa LRV/URV, com os limites da NAMUR NE 43) e
///    depois contagens ou <c>float32</c>, no formato da planta, e são publicadas na imagem de uma vez.
/// O watchdog conta tempo simulado (passos), não tempo de relógio: o resultado é reproduzível (RNF02).
/// <para>
/// Threads: <see cref="Step"/> é chamado por uma única thread (a do laço da planta). Os métodos de configuração
/// (formato, valores forçados, faixa, falha) podem ser chamados de outras threads e valem a partir do passo
/// seguinte. A planta em si só é tocada pela thread do passo.
/// </para>
/// </remarks>
public sealed class PlantIo
{
    private readonly Lock _sync = new();
    private readonly IoImage.CommandRewriter _encodeInitialCommands;

    // Áreas de trabalho da thread do passo, do tamanho das áreas da imagem.
    private readonly bool[] _coils;
    private readonly ushort[] _holdingRegisters;
    private readonly bool[] _discreteInputs;
    private readonly ushort[] _inputRegisters;
    private readonly bool[] _forcedDiscreteFlags;
    private readonly bool[] _forcedRegisterFlags;

    // Estado por ponto, protegido por _sync.
    private readonly bool[] _discreteInputMapped;
    private readonly bool?[] _forcedDiscreteInputs;
    private readonly double?[] _forcedInputRegisters;
    private readonly double[] _lrv;
    private readonly double[] _urv;
    private readonly TransmitterFault[] _faults;
    private readonly TransmitterFaultState?[] _faultStates;
    private readonly (TransmitterFault Fault, long? Steps)?[] _pendingFaults;
    private readonly Dictionary<int, int> _inputRegisterIndexes = [];

    private IoSettings _settings;
    private IoSettings? _pendingSettings;
    private ushort _lastHeartbeat;
    private int _staleSteps;
    private bool _watchdogTripped;
    private long _faultVersion;

    /// <param name="plant">Planta montada de um cenário com a seção <c>io</c>.</param>
    /// <param name="settings">Configurações iniciais; por padrão, 0–27648, watchdog desligado e o tempo limite do cenário.</param>
    public PlantIo(ScenarioPlant plant, IoSettings? settings = null)
    {
        ArgumentNullException.ThrowIfNull(plant);

        Plant = plant;
        Map = IoMap.Create(plant);
        _settings = Validate(settings ?? new IoSettings(WatchdogTimeoutSeconds: Map.DefaultWatchdogTimeoutSeconds));
        Image = new IoImage(Map.CoilCount, Map.DiscreteInputCount, Map.HoldingRegisterCount, Map.InputRegisterCount);

        _coils = new bool[Map.CoilCount];
        _holdingRegisters = new ushort[Map.HoldingRegisterCount];
        _discreteInputs = new bool[Map.DiscreteInputCount];
        _inputRegisters = new ushort[Map.InputRegisterCount];
        _forcedDiscreteFlags = new bool[Map.DiscreteInputCount];
        _forcedRegisterFlags = new bool[Map.InputRegisterCount];

        _discreteInputMapped = new bool[Map.DiscreteInputCount];
        _forcedDiscreteInputs = new bool?[Map.DiscreteInputCount];
        foreach (DigitalPoint point in Map.DiscreteInputs)
        {
            _discreteInputMapped[point.Address] = true;
        }

        if (Map.WatchdogStatusDiscreteInput is int status)
        {
            _discreteInputMapped[status] = true;
        }

        int count = Map.InputRegisters.Count;
        _forcedInputRegisters = new double?[count];
        _lrv = new double[count];
        _urv = new double[count];
        _faults = new TransmitterFault[count];
        _faultStates = new TransmitterFaultState?[count];
        _pendingFaults = new (TransmitterFault, long?)?[count];
        for (int i = 0; i < count; i++)
        {
            AnalogPoint point = Map.InputRegisters[i];
            _inputRegisterIndexes.Add(point.Address, i);
            _lrv[i] = point.Lrv;
            _urv[i] = point.Urv;
        }

        // A imagem começa coerente com a planta: os comandos valem o que as entradas externas valem no
        // instante inicial, e as medições, o que a planta mostra antes do primeiro passo.
        _encodeInitialCommands = EncodeCommandsFromPlant;
        Image.RewriteCommands(_encodeInitialCommands);
        PublishInputs();
    }

    /// <summary>Planta ligada à imagem; muda só em <see cref="ReplacePlant"/> (reinício).</summary>
    public ScenarioPlant Plant { get; private set; }

    public IoMap Map { get; }

    public IoImage Image { get; }

    /// <summary>Configurações em vigor (as do último passo).</summary>
    public IoSettings Settings
    {
        get
        {
            lock (_sync)
            {
                return _settings;
            }
        }
    }

    /// <summary>
    /// Configurações pedidas: as que valem a partir do passo seguinte (as em vigor, se nenhuma troca estiver
    /// pendente). É o que a tela de configurações mostra logo depois de uma troca.
    /// </summary>
    public IoSettings RequestedSettings
    {
        get
        {
            lock (_sync)
            {
                return _pendingSettings ?? _settings;
            }
        }
    }

    /// <summary>Se o watchdog está disparado (planta no estado seguro).</summary>
    public bool WatchdogTripped
    {
        get
        {
            lock (_sync)
            {
                return _watchdogTripped;
            }
        }
    }

    /// <summary>
    /// Troca as configurações com a planta rodando; valem a partir do passo seguinte. Ao trocar o formato ou a
    /// ordem das palavras, os comandos que estão nos holding registers são regravados no novo formato, para a
    /// planta não levar um tranco enquanto o mestre não reescreve os seus valores.
    /// </summary>
    public void UpdateSettings(IoSettings settings)
    {
        ArgumentNullException.ThrowIfNull(settings);
        Validate(settings);
        lock (_sync)
        {
            _pendingSettings = settings;
        }
    }

    /// <summary>
    /// Força o input register do sinal de endereço <paramref name="address"/> (o endereço do cenário) num valor
    /// em unidade de engenharia (D30). O valor passa pela faixa e pelo formato atuais, como uma medição, e
    /// ignora a planta e a falha do transmissor até ser liberado. Falso se o endereço não for de um sinal.
    /// </summary>
    public bool ForceInputRegister(int address, double engineeringValue)
    {
        if (!double.IsFinite(engineeringValue))
        {
            throw new ArgumentOutOfRangeException(nameof(engineeringValue), engineeringValue, "O valor forçado deve ser finito.");
        }

        lock (_sync)
        {
            if (!_inputRegisterIndexes.TryGetValue(address, out int index))
            {
                return false;
            }

            _forcedInputRegisters[index] = engineeringValue;
            return true;
        }
    }

    /// <summary>Libera o input register forçado: ele volta a seguir a planta no passo seguinte.</summary>
    public bool ReleaseInputRegister(int address)
    {
        lock (_sync)
        {
            if (!_inputRegisterIndexes.TryGetValue(address, out int index))
            {
                return false;
            }

            _forcedInputRegisters[index] = null;
            return true;
        }
    }

    /// <summary>Força uma entrada discreta. Falso se o endereço não estiver no mapa.</summary>
    public bool ForceDiscreteInput(int address, bool value)
    {
        lock (_sync)
        {
            if (!IsDiscreteInput(address))
            {
                return false;
            }

            _forcedDiscreteInputs[address] = value;
            return true;
        }
    }

    /// <summary>Libera a entrada discreta forçada.</summary>
    public bool ReleaseDiscreteInput(int address)
    {
        lock (_sync)
        {
            if (!IsDiscreteInput(address))
            {
                return false;
            }

            _forcedDiscreteInputs[address] = null;
            return true;
        }
    }

    /// <summary>Libera todos os valores forçados.</summary>
    public void ReleaseAll()
    {
        lock (_sync)
        {
            Array.Clear(_forcedDiscreteInputs);
            Array.Clear(_forcedInputRegisters);
        }
    }

    /// <summary>
    /// Valores forçados: entradas discretas (valor 0 ou 1) e input registers (valor em unidade de engenharia),
    /// com o endereço do cenário, em ordem de área e endereço.
    /// </summary>
    public IReadOnlyList<ForcedInput> GetForced()
    {
        var forced = new List<ForcedInput>();
        lock (_sync)
        {
            for (int address = 0; address < _forcedDiscreteInputs.Length; address++)
            {
                if (_forcedDiscreteInputs[address] is bool value)
                {
                    forced.Add(new ForcedInput(ModbusArea.DiscreteInput, address, DiscreteInputSignal(address), value ? 1.0 : 0.0));
                }
            }

            for (int i = 0; i < _forcedInputRegisters.Length; i++)
            {
                if (_forcedInputRegisters[i] is double value)
                {
                    AnalogPoint point = Map.InputRegisters[i];
                    forced.Add(new ForcedInput(ModbusArea.InputRegister, point.Address, point.Signal, value));
                }
            }
        }

        return forced;
    }

    /// <summary>
    /// Valor de engenharia de cada linha do mapa (<see cref="IoMap.Describe"/> no formato da cópia), lido de uma
    /// cópia da imagem como o mestre o obteria ao escalar o registrador: contagens → mA → faixa × fator de unidade
    /// (D29), ou o próprio <c>float32</c>. Bits valem 0 ou 1; o heartbeat vale o registrador sem sinal.
    /// </summary>
    /// <remarks>
    /// Nas medições usa a faixa atual de cada transmissor (que o HART pode mudar); nos comandos, a do cenário.
    /// </remarks>
    public double[] DecodeEngineering(IReadOnlyList<IoMapEntry> entries, IoSnapshot snapshot)
    {
        ArgumentNullException.ThrowIfNull(entries);
        ArgumentNullException.ThrowIfNull(snapshot);
        var values = new double[entries.Count];
        (double Lrv, double Urv)[] ranges;
        lock (_sync)
        {
            ranges = [.. _lrv.Zip(_urv)];
        }

        for (int k = 0; k < entries.Count; k++)
        {
            IoMapEntry entry = entries[k];
            values[k] = entry.Kind switch
            {
                IoPointKind.Digital or IoPointKind.WatchdogStatus => Bit(entry, snapshot) ? 1.0 : 0.0,
                IoPointKind.Heartbeat => snapshot.HoldingRegisters[entry.Address],
                IoPointKind.Diagnostic => AnalogCodec.ReadFloat32(snapshot.InputRegisters.AsSpan(entry.Address, 2), snapshot.WordOrder),
                _ when entry.Area == ModbusArea.HoldingRegister =>
                    DecodeAnalog(Map.HoldingRegisters[entry.Index], Map.HoldingRegisters[entry.Index].Lrv, Map.HoldingRegisters[entry.Index].Urv, snapshot.HoldingRegisters.AsSpan(entry.Address, entry.Length), snapshot),
                _ => DecodeAnalog(Map.InputRegisters[entry.Index], ranges[entry.Index].Lrv, ranges[entry.Index].Urv, snapshot.InputRegisters.AsSpan(entry.Address, entry.Length), snapshot),
            };
        }

        return values;

        static bool Bit(IoMapEntry entry, IoSnapshot snapshot) =>
            entry.Area == ModbusArea.Coil ? snapshot.Coils[entry.Address] : snapshot.DiscreteInputs[entry.Address];
    }

    /// <summary>Faixa atual (LRV, URV) do sinal de endereço <paramref name="address"/>, na unidade da planta.</summary>
    public (double Lrv, double Urv) GetRange(int address)
    {
        lock (_sync)
        {
            int index = InputRegisterIndex(address);
            return (_lrv[index], _urv[index]);
        }
    }

    /// <summary>
    /// Troca a faixa de um transmissor (o que o HART fará a partir da Etapa 16): muda a corrente e, portanto,
    /// as contagens que o mestre lê. Na unidade da planta; vale a partir do passo seguinte.
    /// </summary>
    public void SetRange(int address, double lrv, double urv)
    {
        if (!double.IsFinite(lrv) || !double.IsFinite(urv) || lrv == urv)
        {
            throw new ArgumentException($"Faixa inválida: LRV = {lrv}, URV = {urv}. Os dois devem ser finitos e diferentes.");
        }

        lock (_sync)
        {
            int index = InputRegisterIndex(address);
            _lrv[index] = lrv;
            _urv[index] = urv;
        }
    }

    /// <summary>Quanto a medição se afasta por minuto na deriva, como fração da faixa (D89).</summary>
    public const double DriftPerMinute = 0.01;

    /// <summary>
    /// Põe um transmissor em falha ou, com <see cref="TransmitterFault.None"/>, o conserta (D89); vale a partir do
    /// passo seguinte. Pôr a mesma falha de novo a recomeça.
    /// </summary>
    /// <param name="address">Endereço do sinal no cenário; precisa ser de um transmissor.</param>
    /// <param name="fault">Falha.</param>
    /// <param name="durationSeconds">Tempo simulado até a falha acabar sozinha; nulo para durar até ser retirada.</param>
    public void SetFault(int address, TransmitterFault fault, double? durationSeconds = null)
    {
        if (!Enum.IsDefined(fault))
        {
            throw new ArgumentOutOfRangeException(nameof(fault), fault, "Falha desconhecida.");
        }

        if (durationSeconds is double seconds && (!double.IsFinite(seconds) || seconds <= 0.0))
        {
            throw new ArgumentOutOfRangeException(nameof(durationSeconds), seconds, "A duração deve ser finita e maior que zero.");
        }

        lock (_sync)
        {
            int index = InputRegisterIndex(address);
            if (!Map.InputRegisters[index].IsTransmitter)
            {
                throw new ArgumentException($"O sinal '{Map.InputRegisters[index].Signal}' não é de um transmissor.", nameof(address));
            }

            _pendingFaults[index] = (fault, durationSeconds is double s ? Math.Max(1, (long)Math.Ceiling((s / Plant.Clock.StepSeconds) - 1e-9)) : null);
        }
    }

    /// <summary>Falhas em vigor (as pedidas entram no passo seguinte), na ordem do mapa.</summary>
    public IReadOnlyList<ActiveTransmitterFault> GetFaults()
    {
        lock (_sync)
        {
            var active = new List<ActiveTransmitterFault>();
            for (int i = 0; i < _faults.Length; i++)
            {
                if (_faults[i] != TransmitterFault.None)
                {
                    active.Add(new ActiveTransmitterFault(Map.InputRegisters[i].Signal, _faults[i], _faultStates[i]!.RemainingSteps * Plant.Clock.StepSeconds));
                }
            }

            return active;
        }
    }

    /// <summary>Muda a cada falha que entra ou sai de vigor, também quando ela acaba sozinha.</summary>
    public long FaultVersion
    {
        get
        {
            lock (_sync)
            {
                return _faultVersion;
            }
        }
    }

    /// <summary>
    /// Saídas externas como os instrumentos as mostram, na ordem do cenário e na unidade da planta: a de um transmissor
    /// em falha é a leitura errada dele (D89), e as outras são as da planta. Não considera os valores forçados (D57).
    /// </summary>
    public void CopyReadings(Span<double> outputs)
    {
        for (int k = 0; k < outputs.Length; k++)
        {
            outputs[k] = Plant.GetOutput(k);
        }

        lock (_sync)
        {
            for (int i = 0; i < _faults.Length; i++)
            {
                if (_faults[i] != TransmitterFault.None)
                {
                    outputs[Map.InputRegisters[i].PlantIndex] = Reading(i);
                }
            }
        }
    }

    /// <summary>
    /// Troca a planta por outra montada do mesmo cenário, no estado inicial (reinício da planta, D41). A imagem
    /// de I/O continua a mesma: os comandos que o mestre escreveu valem no passo seguinte, e as configurações,
    /// faixas, falhas e valores forçados ficam como estavam. O watchdog volta a contar do zero e as medições são
    /// publicadas já com o estado inicial.
    /// </summary>
    /// <remarks>
    /// A planta só é tocada pela thread do passo: chame entre dois passos, na mesma thread ou sob a mesma trava
    /// que protege <see cref="Step"/>.
    /// </remarks>
    /// <param name="plant">Planta nova, montada da mesma definição de cenário que a atual.</param>
    public void ReplacePlant(ScenarioPlant plant)
    {
        ArgumentNullException.ThrowIfNull(plant);
        if (!ReferenceEquals(plant.Definition, Plant.Definition))
        {
            throw new ArgumentException("A planta nova precisa vir da mesma definição de cenário da atual.", nameof(plant));
        }

        lock (_sync)
        {
            Plant = plant;
            _staleSteps = 0;
            _watchdogTripped = false;
        }

        PublishInputs();
    }

    /// <summary>
    /// Ponto de retomada da imagem de I/O e da planta (D14): comandos do mestre, configurações, forçados, faixas,
    /// falhas e a contagem do watchdog. Chame entre dois passos, sob a mesma trava que protege <see cref="Step"/>.
    /// </summary>
    public PlantIoCheckpoint Capture()
    {
        lock (_sync)
        {
            ApplyPendingFaults();
            var coils = new bool[Image.CoilCount];
            var holding = new ushort[Image.HoldingRegisterCount];
            Image.CopyCommands(coils, holding);
            return new PlantIoCheckpoint(
                Plant.Capture(),
                coils,
                holding,
                _settings,
                _pendingSettings,
                [.. _forcedDiscreteInputs],
                [.. _forcedInputRegisters],
                [.. _lrv],
                [.. _urv],
                [.. _faults],
                _lastHeartbeat,
                _staleSteps,
                _watchdogTripped,
                _faultStates.Any(f => f is not null) ? [.. _faultStates] : null);
        }
    }

    /// <summary>
    /// Volta ao ponto de <see cref="Capture"/> e publica as medições dele na imagem. Chame antes do primeiro
    /// passo. Lança <see cref="CheckpointMismatchException"/>, sem mudar nada, se o ponto não for deste cenário.
    /// </summary>
    public void Restore(PlantIoCheckpoint checkpoint)
    {
        ArgumentNullException.ThrowIfNull(checkpoint);
        if (checkpoint.Coils.Count != Image.CoilCount
            || checkpoint.HoldingRegisters.Count != Image.HoldingRegisterCount
            || checkpoint.ForcedDiscreteInputs.Count != _forcedDiscreteInputs.Length
            || checkpoint.ForcedInputRegisters.Count != _forcedInputRegisters.Length
            || checkpoint.Lrv.Count != _lrv.Length
            || checkpoint.Urv.Count != _urv.Length
            || checkpoint.Faults.Count != _faults.Length
            || (checkpoint.FaultStates is { } states && states.Count != _faults.Length))
        {
            throw new CheckpointMismatchException($"o mapa de I/O do estado salvo não corresponde ao do cenário '{Plant.Definition.Id}'.");
        }

        try
        {
            Validate(checkpoint.Settings);
            if (checkpoint.PendingSettings is { } pending)
            {
                Validate(pending);
            }
        }
        catch (ArgumentOutOfRangeException ex)
        {
            throw new CheckpointMismatchException($"configurações inválidas no estado salvo: {ex.Message}");
        }

        lock (_sync)
        {
            Plant.Restore(checkpoint.Plant);
            _settings = checkpoint.Settings;
            _pendingSettings = checkpoint.PendingSettings;
            bool[] coilValues = [.. checkpoint.Coils];
            ushort[] holdingValues = [.. checkpoint.HoldingRegisters];
            Image.RewriteCommands((coils, holding) =>
            {
                coilValues.CopyTo(coils);
                holdingValues.CopyTo(holding);
            });

            for (int i = 0; i < _forcedDiscreteInputs.Length; i++)
            {
                _forcedDiscreteInputs[i] = checkpoint.ForcedDiscreteInputs[i];
            }

            for (int i = 0; i < _lrv.Length; i++)
            {
                _forcedInputRegisters[i] = checkpoint.ForcedInputRegisters[i];
                _lrv[i] = checkpoint.Lrv[i];
                _urv[i] = checkpoint.Urv[i];
                _faults[i] = checkpoint.Faults[i];
                _faultStates[i] = _faults[i] == TransmitterFault.None ? null : checkpoint.FaultStates?[i] ?? new TransmitterFaultState(0, null, 0.0);
                _pendingFaults[i] = null;
            }

            _faultVersion++;
            _lastHeartbeat = checkpoint.LastHeartbeat;
            _staleSteps = checkpoint.StaleSteps;
            _watchdogTripped = checkpoint.WatchdogTripped;
        }

        PublishInputs();
    }

    /// <summary>
    /// Recebe, a cada passo, os comandos copiados da imagem e as configurações em vigor (gravação de ensaios).
    /// Chamado pela thread do passo; defina antes do primeiro passo.
    /// </summary>
    public ICommandLatchObserver? LatchObserver { get; set; }

    /// <summary>Avança um passo: comandos, planta, medições.</summary>
    public void Step()
    {
        LatchCommands();
        Plant.Step();
        PublishInputs();
    }

    /// <summary>
    /// Avança um passo com os comandos e as configurações dados (reprodução de uma gravação), no lugar dos que
    /// estão na imagem. Os comandos são escritos na imagem já no formato de <paramref name="settings"/>, que
    /// passa a valer neste passo sem regravar os comandos (D31 não se aplica: eles já estão no formato novo).
    /// </summary>
    /// <param name="coils">Coils.</param>
    /// <param name="holdingRegisters">Holding registers brutos.</param>
    /// <param name="settings">Configurações deste passo.</param>
    /// <param name="faults">
    /// Falha de cada sinal analógico neste passo, na ordem do mapa; vazio para não mexer nas falhas.
    /// </param>
    public void StepWithCommands(
        ReadOnlySpan<bool> coils, ReadOnlySpan<ushort> holdingRegisters, IoSettings settings, ReadOnlySpan<TransmitterFault> faults = default)
    {
        ArgumentNullException.ThrowIfNull(settings);
        if (coils.Length != Image.CoilCount || holdingRegisters.Length != Image.HoldingRegisterCount)
        {
            throw new ArgumentException(
                $"A imagem tem {Image.CoilCount} coils e {Image.HoldingRegisterCount} holding registers; vieram {coils.Length} e {holdingRegisters.Length}.");
        }

        Validate(settings);
        bool[] coilValues = coils.ToArray();
        ushort[] holdingValues = holdingRegisters.ToArray();
        lock (_sync)
        {
            for (int i = 0; i < faults.Length; i++)
            {
                if (faults[i] != _faults[i])
                {
                    _pendingFaults[i] = (faults[i], null);
                }
            }

            _pendingSettings = null;
            ApplySettings(settings, rewriteCommands: false);
            Image.RewriteCommands((coilArea, holdingArea) =>
            {
                coilValues.CopyTo(coilArea);
                holdingValues.CopyTo(holdingArea);
            });
        }

        Step();
    }

    /// <summary>Fase 1 do passo: copia os comandos da imagem para a planta e avalia o watchdog.</summary>
    internal void LatchCommands()
    {
        lock (_sync)
        {
            ApplyPendingSettings();
            ApplyPendingFaults();
            AdvanceFaults();
            Image.CopyCommands(_coils, _holdingRegisters);

            foreach (DigitalPoint point in Map.Coils)
            {
                Plant.SetInput(point.PlantIndex, _coils[point.Address] ? 1.0 : 0.0);
            }

            foreach (AnalogPoint point in Map.HoldingRegisters)
            {
                if (DecodeCommand(point, _holdingRegisters, _settings) is double value)
                {
                    Plant.SetInput(point.PlantIndex, value);
                }
            }

            UpdateWatchdog();
            if (_watchdogTripped)
            {
                foreach (SafeStatePoint safe in Map.SafeState)
                {
                    Plant.SetInput(safe.PlantIndex, safe.Value);
                }
            }

            LatchObserver?.OnCommandsLatched(Plant.Clock.StepCount, _coils, _holdingRegisters, _settings, _faults);
        }
    }

    /// <summary>
    /// Publica de novo as medições da planta como estão, sem avançar (planta pausada): um valor forçado ou liberado, ou
    /// uma falha, aparece já para o mestre. Chame entre dois passos, sob a mesma trava que protege <see cref="Step"/>.
    /// </summary>
    public void RepublishInputs()
    {
        lock (_sync)
        {
            ApplyPendingFaults();
        }

        PublishInputs();
    }

    /// <summary>Fase 3 do passo: converte as saídas da planta e publica na imagem.</summary>
    internal void PublishInputs()
    {
        lock (_sync)
        {
            IoSettings settings = _settings;
            Array.Clear(_discreteInputs);
            Array.Clear(_inputRegisters);
            Array.Clear(_forcedDiscreteFlags);
            Array.Clear(_forcedRegisterFlags);

            foreach (DigitalPoint point in Map.DiscreteInputs)
            {
                SetDiscreteInput(point.Address, Plant.GetOutput(point.PlantIndex) >= 0.5);
            }

            if (Map.WatchdogStatusDiscreteInput is int status)
            {
                SetDiscreteInput(status, _watchdogTripped);
            }

            bool isFloat = settings.Format == AnalogFormat.Float32;
            for (int i = 0; i < Map.InputRegisters.Count; i++)
            {
                AnalogPoint point = Map.InputRegisters[i];
                double lrv = _lrv[i];
                double urv = _urv[i];
                bool forced = _forcedInputRegisters[i].HasValue;

                double milliamps;
                if (_forcedInputRegisters[i] is double engineering)
                {
                    milliamps = CurrentLoop.Saturate(CurrentLoop.ToMilliamps(engineering / point.UnitFactor, lrv, urv));
                }
                else
                {
                    milliamps = _faults[i] switch
                    {
                        TransmitterFault.OpenSensor => CurrentLoop.FaultLowMilliamps,
                        TransmitterFault.Electronics => CurrentLoop.FaultHighMilliamps,
                        _ => CurrentLoop.Saturate(CurrentLoop.ToMilliamps(Reading(i), lrv, urv)),
                    };
                }

                int register = IoMap.RegisterAddress(point.Address, settings.Format);
                if (isFloat)
                {
                    // O que o mestre obteria ao escalar a corrente pela faixa, já em unidade de engenharia.
                    double value = CurrentLoop.FromMilliamps(milliamps, lrv, urv) * point.UnitFactor;
                    AnalogCodec.WriteFloat32((float)value, settings.WordOrder, _inputRegisters.AsSpan(register, 2));
                    _forcedRegisterFlags[register] = forced;
                    _forcedRegisterFlags[register + 1] = forced;
                }
                else
                {
                    _inputRegisters[register] = AnalogCodec.ToRegister(AnalogCodec.MilliampsToCounts(milliamps, settings.Format));
                    _forcedRegisterFlags[register] = forced;
                }
            }

            if (settings.DiagnosticsEnabled && Map.DiagnosticsAddress is int diagnostics)
            {
                for (int k = 0; k < Map.Diagnostics.Count; k++)
                {
                    DiagnosticPoint point = Map.Diagnostics[k];
                    float value = (float)(Plant.GetOutput(point.PlantIndex) * point.UnitFactor);
                    AnalogCodec.WriteFloat32(value, settings.WordOrder, _inputRegisters.AsSpan(diagnostics + (2 * k), 2));
                }
            }

            Image.Publish(
                _discreteInputs,
                _inputRegisters,
                _forcedDiscreteFlags,
                _forcedRegisterFlags,
                settings.Format,
                settings.WordOrder,
                Plant.Clock.StepCount,
                _watchdogTripped);
        }
    }

    private static IoSettings Validate(IoSettings settings)
    {
        if (!Enum.IsDefined(settings.Format))
        {
            throw new ArgumentOutOfRangeException(nameof(settings), settings.Format, "Formato analógico desconhecido.");
        }

        if (!Enum.IsDefined(settings.WordOrder))
        {
            throw new ArgumentOutOfRangeException(nameof(settings), settings.WordOrder, "Ordem de palavras desconhecida.");
        }

        if (!double.IsFinite(settings.WatchdogTimeoutSeconds) || settings.WatchdogTimeoutSeconds <= 0.0)
        {
            throw new ArgumentOutOfRangeException(
                nameof(settings),
                settings.WatchdogTimeoutSeconds,
                "O tempo limite do watchdog deve ser finito e maior que zero.");
        }

        return settings;
    }

    /// <summary>
    /// Valor da entrada da planta que o registrador comanda, limitado à faixa do comando. Nulo se o registrador
    /// não for um número (<c>float32</c> NaN): a entrada fica como estava.
    /// </summary>
    private static double? DecodeCommand(AnalogPoint point, ReadOnlySpan<ushort> holdingRegisters, IoSettings settings)
    {
        int register = IoMap.RegisterAddress(point.Address, settings.Format);
        double value;
        if (settings.Format == AnalogFormat.Float32)
        {
            float engineering = AnalogCodec.ReadFloat32(holdingRegisters.Slice(register, 2), settings.WordOrder);
            if (float.IsNaN(engineering))
            {
                return null;
            }

            value = engineering / point.UnitFactor;
        }
        else
        {
            short counts = AnalogCodec.FromRegister(holdingRegisters[register]);
            value = CurrentLoop.FromMilliamps(AnalogCodec.CountsToMilliamps(counts, settings.Format), point.Lrv, point.Urv);
        }

        return Math.Clamp(value, Math.Min(point.Lrv, point.Urv), Math.Max(point.Lrv, point.Urv));
    }

    private static void EncodeCommand(AnalogPoint point, double value, Span<ushort> holdingRegisters, IoSettings settings)
    {
        int register = IoMap.RegisterAddress(point.Address, settings.Format);
        if (settings.Format == AnalogFormat.Float32)
        {
            AnalogCodec.WriteFloat32((float)(value * point.UnitFactor), settings.WordOrder, holdingRegisters.Slice(register, 2));
        }
        else
        {
            double milliamps = CurrentLoop.ToMilliamps(value, point.Lrv, point.Urv);
            holdingRegisters[register] = AnalogCodec.ToRegister(AnalogCodec.MilliampsToCounts(milliamps, settings.Format));
        }
    }

    /// <summary>Leitura do transmissor na unidade da planta, com o efeito da falha. Chame sob a trava.</summary>
    private double Reading(int index)
    {
        double actual = Plant.GetOutput(Map.InputRegisters[index].PlantIndex);
        double span = _urv[index] - _lrv[index];
        return _faults[index] switch
        {
            TransmitterFault.OpenSensor => CurrentLoop.FromMilliamps(CurrentLoop.FaultLowMilliamps, _lrv[index], _urv[index]),
            TransmitterFault.Electronics => CurrentLoop.FromMilliamps(CurrentLoop.FaultHighMilliamps, _lrv[index], _urv[index]),
            TransmitterFault.Drift => actual + (span * DriftPerMinute * (_faultStates[index]!.Steps * Plant.Clock.StepSeconds / 60.0)),
            TransmitterFault.Stuck => _faultStates[index]!.HeldValue,
            _ => actual,
        };
    }

    private void ApplyPendingFaults()
    {
        for (int i = 0; i < _pendingFaults.Length; i++)
        {
            if (_pendingFaults[i] is not var (fault, steps))
            {
                continue;
            }

            // Trava no que ele mostrava. Vindo de uma corrente de falha, não havia medição: vale a da planta.
            double held = _faults[i] is TransmitterFault.Drift or TransmitterFault.Stuck
                ? Reading(i)
                : Plant.GetOutput(Map.InputRegisters[i].PlantIndex);
            _pendingFaults[i] = null;
            _faults[i] = fault;
            _faultStates[i] = fault == TransmitterFault.None ? null : new TransmitterFaultState(0, steps, held);
            _faultVersion++;
        }
    }

    /// <summary>Conta um passo em cada falha e tira a que chegou ao fim do prazo (tempo simulado, como o watchdog, D32).</summary>
    private void AdvanceFaults()
    {
        for (int i = 0; i < _faults.Length; i++)
        {
            if (_faultStates[i] is not { } state)
            {
                continue;
            }

            if (state.RemainingSteps == 0)
            {
                _faults[i] = TransmitterFault.None;
                _faultStates[i] = null;
                _faultVersion++;
            }
            else
            {
                _faultStates[i] = state with { Steps = state.Steps + 1, RemainingSteps = state.RemainingSteps - 1 };
            }
        }
    }

    private void ApplyPendingSettings()
    {
        if (_pendingSettings is not { } next)
        {
            return;
        }

        _pendingSettings = null;
        ApplySettings(next, rewriteCommands: true);
    }

    private void ApplySettings(IoSettings next, bool rewriteCommands)
    {
        IoSettings previous = _settings;
        if (rewriteCommands && (next.Format != previous.Format || next.WordOrder != previous.WordOrder))
        {
            // Dentro da trava da imagem: lê os comandos no formato antigo e regrava no novo, sem que uma
            // escrita do mestre caia no meio.
            Image.RewriteCommands((_, holding) =>
            {
                double?[] decoded = new double?[Map.HoldingRegisters.Count];
                for (int i = 0; i < decoded.Length; i++)
                {
                    decoded[i] = DecodeCommand(Map.HoldingRegisters[i], holding, previous);
                }

                holding[..Map.HoldingAnalogLength].Clear();
                for (int i = 0; i < decoded.Length; i++)
                {
                    AnalogPoint point = Map.HoldingRegisters[i];
                    EncodeCommand(point, decoded[i] ?? Plant.GetInput(point.PlantIndex), holding, next);
                }
            });
        }

        if (next.WatchdogEnabled != previous.WatchdogEnabled || next.WatchdogTimeoutSeconds != previous.WatchdogTimeoutSeconds)
        {
            _staleSteps = 0;
        }

        _settings = next;
    }

    private void EncodeCommandsFromPlant(Span<bool> coils, Span<ushort> holdingRegisters)
    {
        foreach (DigitalPoint point in Map.Coils)
        {
            coils[point.Address] = Plant.GetInput(point.PlantIndex) >= 0.5;
        }

        foreach (AnalogPoint point in Map.HoldingRegisters)
        {
            EncodeCommand(point, Plant.GetInput(point.PlantIndex), holdingRegisters, _settings);
        }
    }

    /// <summary>
    /// Conta os passos seguidos em que o heartbeat não mudou. Com o watchdog ligado, ao completar o tempo limite
    /// a planta vai ao estado seguro; quando o heartbeat muda, os comandos do mestre voltam a valer.
    /// </summary>
    private void UpdateWatchdog()
    {
        if (Map.HeartbeatRegister is not int register)
        {
            return;
        }

        ushort heartbeat = _holdingRegisters[register];
        if (!_settings.WatchdogEnabled || heartbeat != _lastHeartbeat)
        {
            _staleSteps = 0;
            _watchdogTripped = false;
        }
        else
        {
            int limit = Math.Max(1, (int)Math.Ceiling((_settings.WatchdogTimeoutSeconds / Plant.Clock.StepSeconds) - 1e-9));
            if (_staleSteps < limit)
            {
                _staleSteps++;
            }

            _watchdogTripped = _staleSteps >= limit;
        }

        _lastHeartbeat = heartbeat;
    }

    private static double DecodeAnalog(AnalogPoint point, double lrv, double urv, ReadOnlySpan<ushort> registers, IoSnapshot snapshot)
    {
        if (snapshot.Format == AnalogFormat.Float32)
        {
            return AnalogCodec.ReadFloat32(registers, snapshot.WordOrder);
        }

        double milliamps = AnalogCodec.CountsToMilliamps(AnalogCodec.FromRegister(registers[0]), snapshot.Format);
        return CurrentLoop.FromMilliamps(milliamps, lrv, urv) * point.UnitFactor;
    }

    private string DiscreteInputSignal(int address) =>
        address == Map.WatchdogStatusDiscreteInput
            ? IoMap.WatchdogSignal
            : Map.DiscreteInputs.First(p => p.Address == address).Signal;

    private void SetDiscreteInput(int address, bool plantValue)
    {
        bool? forced = _forcedDiscreteInputs[address];
        _discreteInputs[address] = forced ?? plantValue;
        _forcedDiscreteFlags[address] = forced.HasValue;
    }

    private bool IsDiscreteInput(int address) =>
        address >= 0 && address < _discreteInputMapped.Length && _discreteInputMapped[address];

    private int InputRegisterIndex(int address) =>
        _inputRegisterIndexes.TryGetValue(address, out int index)
            ? index
            : throw new KeyNotFoundException(
                $"O mapa não tem sinal de input register no endereço {address}. Disponíveis: {string.Join(", ", _inputRegisterIndexes.Keys)}.");
}
