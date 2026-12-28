using System.Diagnostics.CodeAnalysis;
using Instrumenta.Core.Scenarios;
using Instrumenta.Sessions.Modbus;
using Instrumenta.Sessions.RealTime;
using Instrumenta.Sessions.Recording;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;

namespace Instrumenta.Sessions;

/// <summary>Limites e tempos do gerenciador de plantas (seção <c>Simulation:Instances</c> do appsettings).</summary>
public sealed record InstanceManagerOptions
{
    /// <summary>Plantas em execução ao mesmo tempo, no máximo (RF06 pede pelo menos 30).</summary>
    public int MaxInstances { get; init; } = 100;

    /// <summary>
    /// Tempo sem atividade até a planta expirar: a que não é salva, sem cliente; a salva, com a página aberta e
    /// esquecida, sem mestre.
    /// </summary>
    public TimeSpan IdleTimeout { get; init; } = TimeSpan.FromMinutes(30);

    /// <summary>
    /// Tempo sem página e sem mestre até uma planta salva hibernar. Não é na hora: recarregar a página ou perder a
    /// rede por um instante também desconecta, e hibernar perde os gráficos da sessão e o pareamento.
    /// </summary>
    public TimeSpan AbandonedTimeout { get; init; } = TimeSpan.FromMinutes(5);

    /// <summary>Intervalo entre verificações de expiração.</summary>
    public TimeSpan ExpiryCheckInterval { get; init; } = TimeSpan.FromSeconds(5);

    /// <summary>Pasta das gravações de ensaio; um arquivo <c>{id da planta}.csv</c> por planta gravada.</summary>
    public string RecordingDirectory { get; init; } = "recordings";

    /// <summary>Uma linha de medição na gravação a cada tantos passos (padrão: 10, ou seja, 100 ms).</summary>
    public int RecordingSampleEverySteps { get; init; } = 10;

    /// <summary>Compactação dos ensaios terminados.</summary>
    public RecordingCompactionOptions RecordingCompaction { get; init; } = new();

    /// <summary>
    /// Estado publicado para a IHM a cada tantos passos (padrão: 5, ou seja, 20 Hz com o passo de 10 ms; RNF04
    /// pede de 20 a 30 Hz).
    /// </summary>
    public int StatePublishEverySteps { get; init; } = 5;

    /// <summary>Servidor Modbus das plantas (seção <c>Simulation:Modbus</c>).</summary>
    public ModbusEndpointOptions Modbus { get; init; } = new();

    internal void Validate()
    {
        ArgumentNullException.ThrowIfNull(Modbus, nameof(Modbus));
        Modbus.Validate();
        ArgumentNullException.ThrowIfNull(RecordingCompaction, nameof(RecordingCompaction));
        RecordingCompaction.Validate();
        ArgumentOutOfRangeException.ThrowIfLessThan(MaxInstances, 1, nameof(MaxInstances));
        ArgumentException.ThrowIfNullOrWhiteSpace(RecordingDirectory, nameof(RecordingDirectory));
        ArgumentOutOfRangeException.ThrowIfLessThan(RecordingSampleEverySteps, 1, nameof(RecordingSampleEverySteps));
        ArgumentOutOfRangeException.ThrowIfLessThan(StatePublishEverySteps, 1, nameof(StatePublishEverySteps));
        ArgumentOutOfRangeException.ThrowIfLessThanOrEqual(IdleTimeout, TimeSpan.Zero, nameof(IdleTimeout));
        ArgumentOutOfRangeException.ThrowIfLessThanOrEqual(AbandonedTimeout, TimeSpan.Zero, nameof(AbandonedTimeout));
        ArgumentOutOfRangeException.ThrowIfLessThanOrEqual(ExpiryCheckInterval, TimeSpan.Zero, nameof(ExpiryCheckInterval));
    }
}

/// <summary>Resultado de <see cref="InstanceManager.Create"/>.</summary>
public enum CreatePlantStatus
{
    Created,
    ScenarioNotFound,
    LimitReached,

    /// <summary>Nenhuma porta Modbus livre na faixa configurada.</summary>
    ModbusPortsExhausted,

    /// <summary>Já há uma planta em execução com o identificador pedido; é a devolvida.</summary>
    AlreadyRunning,

    /// <summary>O estado salvo não serve para a versão atual do cenário; nada foi criado.</summary>
    StateMismatch,

    /// <summary>O dono já tem o máximo de plantas em execução (<see cref="PlantLimits.PerOwner"/>).</summary>
    OwnerLimitReached,

    /// <summary>O endereço já tem o máximo de plantas em execução (<see cref="PlantLimits.PerAddress"/>).</summary>
    AddressLimitReached,

    /// <summary>A planta com o identificador pedido está terminando de encerrar; tente de novo em instantes.</summary>
    Ending,
}

/// <summary>Limites de uma planta a criar (RNF06), conferidos junto com a criação.</summary>
/// <param name="PerOwner">Plantas em execução do mesmo dono, no máximo.</param>
/// <param name="Address">De onde o pedido veio, para o limite por endereço; nulo para não limitar.</param>
/// <param name="PerAddress">Plantas em execução criadas do mesmo endereço, no máximo.</param>
/// <param name="Lifetime">Tempo de vida da planta, mesmo em uso; nulo para não ter prazo.</param>
public sealed record PlantLimits(int PerOwner, string? Address = null, int PerAddress = int.MaxValue, TimeSpan? Lifetime = null);

/// <summary>Pedido de criação de uma planta.</summary>
/// <param name="ScenarioId">Cenário do catálogo.</param>
/// <param name="NoiseSeed">Semente do ruído; nula para usar a do cenário.</param>
/// <param name="OwnerId">Dono: quem pode usar a planta; nulo para uma planta sem dono (testes e ferramentas).</param>
/// <param name="Record">Gravar o ensaio em CSV desde o primeiro passo (RF07).</param>
/// <param name="Id">Identificador de uma planta salva; nulo para sortear um.</param>
/// <param name="PreferredPort">Porta Modbus que a planta tinha; devolvida se estiver livre (D14).</param>
/// <param name="Resume">Estado de onde continuar; nulo para começar do estado inicial do cenário.</param>
/// <param name="Name">Nome dado pelo dono; nulo numa planta sem nome.</param>
/// <param name="Limits">Limites do dono; nulo para valer só o limite geral.</param>
/// <param name="Saved">Se a planta é salva: encerrar só a hiberna, então ela sai de execução mais cedo.</param>
/// <param name="Participants">Contas com acesso, além do dono; nulo se ninguém mais tem.</param>
/// <param name="Activity">Atividade de turma, se a planta é de uma (D87).</param>
/// <param name="ExpiresUtc">Quando a planta encerra, mesmo em uso: o fim da atividade; nulo para não ter prazo.</param>
public sealed record CreatePlantRequest(
    string ScenarioId,
    ulong? NoiseSeed = null,
    string? OwnerId = null,
    bool Record = false,
    Guid? Id = null,
    int? PreferredPort = null,
    PlantSavedState? Resume = null,
    string? Name = null,
    PlantLimits? Limits = null,
    bool Saved = false,
    IReadOnlyList<string>? Participants = null,
    PlantActivity? Activity = null,
    DateTimeOffset? ExpiresUtc = null);

/// <summary>Resultado de <see cref="InstanceManager.Create"/>: a planta, se criada ou se já estava rodando.</summary>
public sealed record CreatePlantResult(CreatePlantStatus Status, PlantInstance? Instance);

/// <summary>
/// Plantas em execução no servidor: cria, lista, encerra e expira por falta de cliente, com limite de plantas
/// ao mesmo tempo. Cada planta é isolada: tem a sua planta, a sua imagem de I/O, o seu gerador de ruído e a sua
/// porta Modbus, com o seu pareamento.
/// </summary>
public sealed class InstanceManager : IDisposable
{
    private readonly Lock _gate = new();
    private readonly Dictionary<Guid, PlantInstance> _instances = [];

    // Plantas que já saíram de _instances e ainda estão encerrando: uma nova com o mesmo id espera por elas, para
    // continuar do estado final e poder reaver a porta.
    private readonly HashSet<Guid> _ending = [];

    // Sinalizado quando o primeiro Dispose encerra todas as plantas; não é descartado, para quem espera nele.
    private readonly ManualResetEventSlim _allEnded = new(initialState: false);
    private readonly RealTimeLoop _loop;
    private readonly TimeProvider _time;
    private readonly ILogger _logger;
    private readonly PortAllocator _ports;
    private ITimer? _expiryTimer;
    private ITimer? _pairingTimer;
    private bool _disposed;

    public InstanceManager(
        ScenarioCatalog catalog,
        RealTimeLoop loop,
        InstanceManagerOptions? options = null,
        TimeProvider? time = null,
        ILogger<InstanceManager>? logger = null)
    {
        ArgumentNullException.ThrowIfNull(catalog);
        ArgumentNullException.ThrowIfNull(loop);
        Catalog = catalog;
        _loop = loop;
        Options = options ?? new InstanceManagerOptions();
        Options.Validate();
        _time = time ?? TimeProvider.System;
        _logger = logger ?? NullLogger<InstanceManager>.Instance;
        RecordingStore = new RecordingStore(Options.RecordingDirectory, Options.RecordingCompaction, _logger);
        _ports = new PortAllocator(Options.Modbus.PortRangeStart, Options.Modbus.PortRangeEnd, Options.Modbus.PreferredPortWait);
    }

    /// <summary>
    /// Uma planta terminou de encerrar: <see cref="PlantInstance.FinalState"/> está pronto e a gravação, fechada. É
    /// chamado antes de o identificador poder ser usado de novo; não deve demorar nem lançar exceções.
    /// </summary>
    public event Action<PlantInstance>? Ended;

    public ScenarioCatalog Catalog { get; }

    public InstanceManagerOptions Options { get; }

    /// <summary>Arquivos das gravações de ensaio, compactados ou não.</summary>
    public RecordingStore RecordingStore { get; }

    public int Count
    {
        get
        {
            lock (_gate)
            {
                return _instances.Count;
            }
        }
    }

    /// <summary>Portas Modbus em uso pelas plantas em execução.</summary>
    public int ModbusPortsInUse => _ports.InUseCount;

    /// <summary>
    /// Passa a verificar a expiração das plantas a cada <see cref="InstanceManagerOptions.ExpiryCheckInterval"/> e,
    /// a cada <see cref="ModbusEndpointOptions.PairingCheckInterval"/>, os pedidos de pareamento vencidos e a taxa
    /// de requisições Modbus de cada planta.
    /// </summary>
    public void StartExpiryTimer()
    {
        lock (_gate)
        {
            ObjectDisposedException.ThrowIf(_disposed, this);
            _expiryTimer ??= _time.CreateTimer(_ => ExpireIdle(), null, Options.ExpiryCheckInterval, Options.ExpiryCheckInterval);
            TimeSpan pairing = Options.Modbus.PairingCheckInterval;
            _pairingTimer ??= _time.CreateTimer(_ => CheckModbus(), null, pairing, pairing);
        }
    }

    /// <summary>Cria uma planta e a põe no laço; ela dá o primeiro passo no próximo ciclo.</summary>
    public CreatePlantResult Create(CreatePlantRequest request)
    {
        ArgumentNullException.ThrowIfNull(request);
        if (!Catalog.TryGet(request.ScenarioId, out ScenarioEntry? scenario))
        {
            return new CreatePlantResult(CreatePlantStatus.ScenarioNotFound, null);
        }

        PlantInstance instance;
        int count;
        lock (_gate)
        {
            ObjectDisposedException.ThrowIf(_disposed, this);
            if (request.Id is Guid existingId && _instances.TryGetValue(existingId, out PlantInstance? running))
            {
                return new CreatePlantResult(CreatePlantStatus.AlreadyRunning, running);
            }

            if (request.Id is Guid endingId && _ending.Contains(endingId))
            {
                return new CreatePlantResult(CreatePlantStatus.Ending, null);
            }

            if (request.Limits is { } limits)
            {
                if (_instances.Values.Count(i => i.OwnerId == request.OwnerId) >= limits.PerOwner)
                {
                    return new CreatePlantResult(CreatePlantStatus.OwnerLimitReached, null);
                }

                if (limits.Address is not null && _instances.Values.Count(i => i.CreatorAddress == limits.Address) >= limits.PerAddress)
                {
                    SessionsLog.AddressLimitReached(_logger, scenario.Id, limits.PerAddress);
                    return new CreatePlantResult(CreatePlantStatus.AddressLimitReached, null);
                }
            }

            if (_instances.Count >= Options.MaxInstances)
            {
                SessionsLog.InstanceLimitReached(_logger, scenario.Id, Options.MaxInstances);
                return new CreatePlantResult(CreatePlantStatus.LimitReached, null);
            }

            ulong seed = request.Resume?.NoiseSeed ?? request.NoiseSeed ?? scenario.Definition.NoiseSeed;
            Guid id = request.Id ?? Guid.NewGuid();
            (RecordingStore, int)? recording = request.Record
                ? (RecordingStore, Options.RecordingSampleEverySteps)
                : null;
            try
            {
                instance = new PlantInstance(id, scenario, seed, request.OwnerId, recording, Options.StatePublishEverySteps, plant => StartModbus(plant, request.PreferredPort), _time, _logger, request.Resume)
                {
                    Name = request.Name,
                    Saved = request.Saved,
                    CreatorAddress = request.Limits?.Address,
                    Activity = request.Activity,
                    ExpiresUtc = request.Limits?.Lifetime is TimeSpan lifetime ? _time.GetUtcNow() + lifetime : request.ExpiresUtc,
                };
            }
            catch (ModbusPortsExhaustedException)
            {
                SessionsLog.ModbusPortsExhausted(_logger, scenario.Id, Options.Modbus.PortRangeStart, Options.Modbus.PortRangeEnd);
                return new CreatePlantResult(CreatePlantStatus.ModbusPortsExhausted, null);
            }
            catch (CheckpointMismatchException ex)
            {
                SessionsLog.StateMismatch(_logger, id, scenario.Id, ex.Message);
                return new CreatePlantResult(CreatePlantStatus.StateMismatch, null);
            }

            foreach (string participant in request.Participants ?? [])
            {
                instance.AddParticipant(participant);
            }

            instance.AttachToLoop(_loop.Add(instance));
            _instances.Add(instance.Id, instance);
            count = _instances.Count;
        }

        SessionsLog.InstanceCreated(_logger, instance.Id, scenario.Id, instance.NoiseSeed, instance.LoopThreadIndex, count);
        if (request.PreferredPort is int preferred && preferred != instance.Modbus.Port)
        {
            instance.PreviousPort = preferred;
            SessionsLog.PortChanged(_logger, instance.Id, preferred, instance.Modbus.Port);
        }

        return new CreatePlantResult(CreatePlantStatus.Created, instance);
    }

    public bool TryGet(Guid id, [NotNullWhen(true)] out PlantInstance? instance)
    {
        lock (_gate)
        {
            return _instances.TryGetValue(id, out instance);
        }
    }

    /// <summary>Se a planta já saiu de <see cref="TryGet"/> e ainda está encerrando (<see cref="Ended"/> não terminou).</summary>
    public bool IsEnding(Guid id)
    {
        lock (_gate)
        {
            return _ending.Contains(id);
        }
    }

    /// <summary>Plantas em execução, da mais antiga para a mais nova.</summary>
    public IReadOnlyList<PlantInstance> List()
    {
        lock (_gate)
        {
            return [.. _instances.Values.OrderBy(i => i.CreatedUtc).ThenBy(i => i.Id)];
        }
    }

    /// <summary>Encerra uma planta: sai do laço e do gerenciador. Falso se não existir.</summary>
    public bool End(Guid id, EndReason reason = EndReason.Requested)
    {
        PlantInstance? instance;
        int count;
        lock (_gate)
        {
            if (!_instances.Remove(id, out instance))
            {
                return false;
            }

            _ending.Add(id);
            count = _instances.Count;
        }

        try
        {
            if (instance.End(reason))
            {
                SessionsLog.InstanceEnded(_logger, instance.Id, reason, Math.Round(instance.Tracking.SimulatedSeconds, 3), count);
            }

            Ended?.Invoke(instance);
        }
        finally
        {
            _ports.Release(instance.Modbus.Port);
            lock (_gate)
            {
                _ending.Remove(id);
            }
        }

        return true;
    }

    /// <summary>
    /// Encerra as plantas paradas há tempo demais (<see cref="IdleLimit"/>) e as que passaram do prazo
    /// (<see cref="PlantInstance.ExpiresUtc"/>), estas mesmo em uso. Devolve quantas expiraram.
    /// </summary>
    public int ExpireIdle()
    {
        DateTimeOffset now = _time.GetUtcNow();
        List<(Guid Id, EndReason Reason)> due;
        lock (_gate)
        {
            due = [.. _instances.Values
                .Where(i => i.ExpiresUtc <= now || now - i.LastActivityUtc >= IdleLimit(i))
                .Select(i => (i.Id, i.ExpiresUtc <= now ? EndReason.TimeLimit : EndReason.Expired))];
        }

        int expired = 0;
        foreach ((Guid id, EndReason reason) in due)
        {
            if (End(id, reason))
            {
                expired++;
            }
        }

        return expired;
    }

    /// <summary>Quanto a planta pode ficar sem atividade; nulo se quem está ligado a ela a mantém.</summary>
    private TimeSpan? IdleLimit(PlantInstance plant)
    {
        (int clients, int masters) = plant.Usage;
        return plant.Saved
            ? masters > 0 ? null : clients > 0 ? Options.IdleTimeout : Options.AbandonedTimeout
            : clients > 0 ? null : Options.IdleTimeout;
    }

    /// <summary>
    /// Encerra, entre as plantas salvas do dono, sem página nem mestre, a que está parada há mais tempo, para dar
    /// lugar a outra. Falso se todas estão em uso.
    /// </summary>
    public bool EndLongestIdle(string ownerId)
    {
        PlantInstance? idle;
        lock (_gate)
        {
            idle = _instances.Values
                .Where(i => i.Saved && i.OwnerId == ownerId && i.ClientCount == 0)
                .MinBy(i => i.LastActivityUtc);
        }

        return idle is not null && End(idle.Id, EndReason.Expired);
    }

    /// <summary>
    /// Fecha, em todas as plantas, os pedidos de pareamento sem resposta no tempo limite (D07: 60 s). Devolve
    /// quantos venceram.
    /// </summary>
    public int ExpirePairingRequests() => List().Sum(i => i.Modbus.Pairing.ExpirePending());

    private void CheckModbus()
    {
        foreach (PlantInstance instance in List())
        {
            instance.Modbus.Pairing.ExpirePending();
            instance.Modbus.SampleRequestRate();
        }
    }

    /// <summary>
    /// Para a verificação de expiração e encerra todas as plantas. Uma chamada simultânea espera a primeira
    /// terminar.
    /// </summary>
    public void Dispose()
    {
        List<Guid> ids;
        bool alreadyDisposing;
        lock (_gate)
        {
            alreadyDisposing = _disposed;
            _disposed = true;
            _expiryTimer?.Dispose();
            _expiryTimer = null;
            _pairingTimer?.Dispose();
            _pairingTimer = null;
            ids = alreadyDisposing ? [] : [.. _instances.Keys];
        }

        if (alreadyDisposing)
        {
            _allEnded.Wait();
            return;
        }

        // Os ensaios que fecham agora são compactados quando o servidor subir de novo.
        RecordingStore.StopCompaction();
        foreach (Guid id in ids)
        {
            End(id, EndReason.Shutdown);
        }

        _allEnded.Set();
    }

    private PlantModbus? StartModbus(PlantInstance instance, int? preferredPort) =>
        PlantModbus.Start(instance.Id, instance.Io, instance.AttachMaster, instance.Events, Options.Modbus, _ports, _time, _logger, preferredPort);
}
