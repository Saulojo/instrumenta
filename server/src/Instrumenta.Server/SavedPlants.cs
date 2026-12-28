using System.Globalization;
using Instrumenta.Accounts;
using Instrumenta.Accounts.Data;
using Instrumenta.Contracts;
using Instrumenta.Core.Scenarios;
using Instrumenta.Sessions;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Instrumenta.Server;

/// <summary>Resultado de criar ou abrir uma planta: a planta em execução ou o código do erro.</summary>
internal readonly record struct PlantResult(PlantInstance? Plant, string? Error)
{
    public static implicit operator PlantResult(PlantInstance plant) => new(plant, null);

    public static implicit operator PlantResult(string error) => new(null, error);
}

/// <summary>
/// Plantas salvas das contas (D14): guarda no banco o estado de cada planta quando ela hiberna, quando o servidor
/// para e, contra uma queda, a cada <see cref="PlantOptions.CheckpointInterval"/>; e a põe de volta em execução, do
/// mesmo estado e na mesma porta se estiver livre.
/// </summary>
/// <remarks>
/// O que falta gravar fica em <see cref="_pending"/>, com só a versão mais nova de cada planta, e uma tarefa única
/// grava, tentando de novo enquanto o banco estiver fora do ar. Abrir uma planta olha primeiro ali: o estado de uma
/// planta que acabou de hibernar vale antes de chegar ao banco.
/// </remarks>
internal sealed partial class SavedPlants : BackgroundService
{
    private static readonly TimeSpan RetryDelay = TimeSpan.FromSeconds(5);
    private static readonly TimeSpan ShutdownTimeout = TimeSpan.FromSeconds(20);

    private readonly InstanceManager _manager;
    private readonly IServiceScopeFactory _scopes;
    private readonly AccountsDatabase _database;
    private readonly PlantOptions _options;
    private readonly TimeProvider _time;
    private readonly ILogger<SavedPlants> _logger;

    private readonly Lock _gate = new();
    private readonly Dictionary<Guid, Pending> _pending = [];
    private readonly SemaphoreSlim _signal = new(0);
    private readonly SemaphoreSlim _writer = new(1, 1);

    // Uma operação por vez em cada planta (abrir, renomear, excluir) e em cada conta (criar, duplicar, excluir);
    // faixas em vez de uma trava por identificador. Quem precisa das duas fecha primeiro a da conta.
    private readonly SemaphoreSlim[] _plantLocks = CreateLocks();
    private readonly SemaphoreSlim[] _accountLocks = CreateLocks();

    public SavedPlants(
        InstanceManager manager,
        IServiceScopeFactory scopes,
        AccountsDatabase database,
        PlantOptions options,
        TimeProvider time,
        ILogger<SavedPlants> logger)
    {
        _manager = manager;
        _scopes = scopes;
        _database = database;
        _options = options;
        _time = time;
        _logger = logger;
        _manager.Ended += OnEnded;
    }

    /// <summary>O que falta gravar de uma planta.</summary>
    /// <param name="Instance">Sessão de onde veio.</param>
    /// <param name="State">Estado; nulo numa planta que parou por falha, e então vale a última cópia.</param>
    /// <param name="Final">Se a sessão já terminou.</param>
    private sealed record Pending(PlantInstance Instance, PlantSavedState? State, bool Final);

    /// <summary>Se o banco está pronto; sem ele, só plantas de visitante.</summary>
    public bool IsReady => _database.IsReady;

    /// <summary>Cria uma planta salva e a põe em execução.</summary>
    /// <param name="accountId">Dono.</param>
    /// <param name="request">Pedido, já conferido.</param>
    /// <param name="settings">Configurações iniciais; nulas para as do cenário.</param>
    public async Task<PlantResult> CreateAsync(Guid accountId, PlantCreateRequest request, PlantSettingsUpdate? settings, CancellationToken cancellationToken)
    {
        if (!_manager.Catalog.TryGet(request.ScenarioId, out ScenarioEntry? scenario))
        {
            return ApiErrorCodes.ScenarioNotFound;
        }

        if (NormalizeName(request.Name ?? scenario.Id) is not string name)
        {
            return ApiErrorCodes.InvalidPlantName;
        }

        using IDisposable account = await LockAsync(_accountLocks, accountId, cancellationToken);
        await using AsyncServiceScope scope = _scopes.CreateAsyncScope();
        AccountsDbContext database = Database(scope);
        if (await database.Plants.CountAsync(p => p.OwnerId == accountId, cancellationToken) >= _options.SavedPlantsPerAccount)
        {
            return ApiErrorCodes.AccountPlantLimit;
        }

        DateTimeOffset now = _time.GetUtcNow();
        var row = new SavedPlant
        {
            Id = Guid.NewGuid(),
            OwnerId = accountId,
            Name = name,
            ScenarioId = scenario.Id,
            NoiseSeed = request.NoiseSeed ?? scenario.Definition.NoiseSeed,
            Record = request.Record,
            CreatedUtc = now,
            LastActivityUtc = now,
        };
        database.Plants.Add(row);
        if (!await TrySaveNewAsync(database, cancellationToken))
        {
            return ApiErrorCodes.NotSignedIn;
        }

        PlantResult result = Start(row, resume: null);
        if (result.Plant is not { } plant)
        {
            await database.Plants.Where(p => p.Id == row.Id).ExecuteDeleteAsync(CancellationToken.None);
            return result;
        }

        if (settings is not null)
        {
            plant.UpdateSettings(settings);
        }

        Capture(plant);
        return result;
    }

    /// <summary>
    /// A planta em execução, retomada do estado salvo se estava hibernada. Erro se não for da conta, se passar dos
    /// limites ou se o estado salvo não servir mais para o cenário.
    /// </summary>
    /// <param name="id">Planta.</param>
    /// <param name="accountId">Quem abre.</param>
    /// <param name="fromStart">Recomeçar do início, deixando o estado salvo para trás.</param>
    /// <param name="author">Quem abre, para o log se recomeçar.</param>
    public async Task<PlantResult> OpenAsync(Guid id, Guid accountId, bool fromStart, string? author, CancellationToken cancellationToken)
    {
        using IDisposable plantLock = await LockAsync(_plantLocks, id, cancellationToken);

        // Numa planta de atividade, a trava da turma: enquanto ela abre, o professor não injeta nem reinicia (D92).
        using IDisposable? classLock = await ClassOfAsync(id, accountId, cancellationToken) is Guid classId
            ? await LockClassAsync(classId, cancellationToken)
            : null;
        if (Running(id, accountId) is { } running)
        {
            if (!fromStart)
            {
                return running;
            }

            _manager.End(id);
        }

        (SavedPlant? row, PlantSavedState? unsaved) = await LoadAsync(id, accountId, cancellationToken);
        if (row is null)
        {
            return ApiErrorCodes.PlantNotFound;
        }

        ActivityContext? activity = null;
        if (row.ActivityId is not null)
        {
            activity = await LoadActivityAsync(row, cancellationToken);
            if (CheckOpen(activity.Activity) is string closed)
            {
                return closed;
            }
        }

        PlantSavedState? resume = null;
        if (!fromStart)
        {
            try
            {
                resume = unsaved ?? (row.State is null ? null : PlantSavedState.FromJson(row.State));
            }
            catch (CheckpointMismatchException ex)
            {
                LogStateMismatch(_logger, id, ex.Message);
                return ApiErrorCodes.PlantStateMismatch;
            }
        }

        PlantResult result = Start(row, resume, activity);
        if (result.Plant is { } plant)
        {
            if (activity is not null)
            {
                Prepare(plant, activity, fresh: resume is null);
            }

            if (fromStart)
            {
                plant.LogAction(PlantEventKinds.StartedOver, author);
            }

            Capture(plant); // a porta nova e, ao recomeçar, o estado novo
        }
        else if (result.Error == ApiErrorCodes.AccountRunningLimit && row.OwnerId != accountId)
        {
            return ApiErrorCodes.OwnerRunningLimit; // o limite é de quem criou, não de quem abre (D79)
        }

        return result;
    }

    /// <summary>Encerra a planta agora, guardando o estado. Falso se a conta não tem essa planta.</summary>
    public async Task<bool> HibernateAsync(Guid id, Guid accountId, CancellationToken cancellationToken)
    {
        if (!await ExistsAsync(id, accountId, cancellationToken))
        {
            return false;
        }

        _manager.End(id);
        await FlushAsync(cancellationToken);
        return true;
    }

    /// <summary>Plantas da conta e as compartilhadas com ela, a usada há menos tempo primeiro.</summary>
    public async Task<IReadOnlyList<PlantSummary>> ListAsync(Guid accountId, CancellationToken cancellationToken)
    {
        await using AsyncServiceScope scope = _scopes.CreateAsyncScope();
        AccountsDbContext database = Database(scope);
        var caller = new Caller(accountId, null, null, null);
        Dictionary<Guid, PlantActivityInfo> activities = await ActivitiesOfAsync(database, Usable(database, accountId), cancellationToken);
        var rows = await Usable(database, accountId)
            .Select(p => new
            {
                p.Id,
                p.Name,
                p.ScenarioId,
                p.NoiseSeed,
                p.Record,
                p.CreatedUtc,
                p.LastActivityUtc,
                p.ModbusPort,
                Members = p.Members.Count,
                Mine = p.OwnerId == accountId,
                OwnerName = p.OwnerId == accountId ? null : database.Users.Where(a => a.Id == p.OwnerId).Select(a => a.DisplayName).FirstOrDefault(),
            })
            .ToListAsync(cancellationToken);
        return [.. rows
            .Select(p => _manager.TryGet(p.Id, out PlantInstance? plant)
                ? SimulationApi.ToSummary(plant, caller) with { CreatedUtc = p.CreatedUtc, OwnerName = p.OwnerName }
                : new PlantSummary(
                    p.Id,
                    p.ScenarioId,
                    p.NoiseSeed,
                    PlantStatuses.Hibernated,
                    p.CreatedUtc,
                    LastActivity(p.Id) ?? p.LastActivityUtc,
                    ClientCount: 0,
                    p.Record,
                    p.ModbusPort ?? 0,
                    p.Name,
                    Saved: true,
                    ExpiresUtc: null,
                    Masters: [],
                    p.Mine,
                    People: 1 + p.Members,
                    p.OwnerName,
                    activities.GetValueOrDefault(p.Id)))
            .OrderByDescending(p => p.LastActivityUtc)];
    }

    /// <summary>Muda o nome; devolve o código do erro ou nulo.</summary>
    public async Task<string?> RenameAsync(Guid id, Guid accountId, string? name, string? author, CancellationToken cancellationToken)
    {
        if (NormalizeName(name) is not string valid)
        {
            return ApiErrorCodes.InvalidPlantName;
        }

        using IDisposable plantLock = await LockAsync(_plantLocks, id, cancellationToken);
        await using AsyncServiceScope scope = _scopes.CreateAsyncScope();
        int changed = await Accessible(Database(scope), accountId)
            .Where(p => p.Id == id)
            .ExecuteUpdateAsync(s => s.SetProperty(p => p.Name, valid), cancellationToken);
        if (changed == 0)
        {
            return await NotFoundAsync(id, accountId, cancellationToken);
        }

        if (_manager.TryGet(id, out PlantInstance? plant))
        {
            plant.Name = valid;
            plant.LogAction(PlantEventKinds.PlantRenamed, author, new PlantEventArgument("name", valid));
        }

        return null;
    }

    /// <summary>
    /// Cria outra planta salva, hibernada, com o estado e as configurações desta no momento. Os ensaios e as pessoas com
    /// acesso não vão junto, e a cópia é de quem copiou (D79).
    /// </summary>
    public async Task<(PlantSummary? Plant, string? Error)> DuplicateAsync(Guid id, Guid accountId, string? name, CancellationToken cancellationToken)
    {
        if (NormalizeName(name) is not string valid)
        {
            return (null, ApiErrorCodes.InvalidPlantName);
        }

        using IDisposable account = await LockAsync(_accountLocks, accountId, cancellationToken);
        await using AsyncServiceScope scope = _scopes.CreateAsyncScope();
        AccountsDbContext database = Database(scope);
        PlantSavedState? state = Running(id, accountId)?.CaptureState();
        (SavedPlant? source, PlantSavedState? unsaved) = await LoadAsync(id, accountId, cancellationToken);
        if (source is null)
        {
            return (null, ApiErrorCodes.PlantNotFound);
        }

        if (source.ActivityId is not null)
        {
            return (null, ApiErrorCodes.ActivityPlant);
        }

        if (await database.Plants.CountAsync(p => p.OwnerId == accountId, cancellationToken) >= _options.SavedPlantsPerAccount)
        {
            return (null, ApiErrorCodes.AccountPlantLimit);
        }

        state ??= unsaved;
        DateTimeOffset now = _time.GetUtcNow();
        var copy = new SavedPlant
        {
            Id = Guid.NewGuid(),
            OwnerId = accountId,
            Name = valid,
            ScenarioId = source.ScenarioId,
            NoiseSeed = source.NoiseSeed,
            Record = source.Record,
            CreatedUtc = now,
            LastActivityUtc = now,
            State = state?.ToJson() ?? source.State,
            StateHash = state?.StateHash ?? source.StateHash,
            StateUtc = state is null ? source.StateUtc : now,
        };
        database.Plants.Add(copy);
        if (!await TrySaveNewAsync(database, cancellationToken))
        {
            return (null, ApiErrorCodes.NotSignedIn);
        }

        return ((await ListAsync(accountId, cancellationToken)).Single(p => p.Id == copy.Id), null);
    }

    /// <summary>
    /// Exclui a planta, o estado e os ensaios, sem volta. Só quem criou pode (D46). Devolve o código do erro ou nulo.
    /// </summary>
    public async Task<string?> DeleteAsync(Guid id, Guid accountId, CancellationToken cancellationToken)
    {
        using IDisposable plantLock = await LockAsync(_plantLocks, id, cancellationToken);
        if (!await ExistsAsync(id, accountId, cancellationToken))
        {
            return ApiErrorCodes.PlantNotFound;
        }

        if (!await IsOwnerAsync(id, accountId, cancellationToken))
        {
            return await NotFoundAsync(id, accountId, cancellationToken) == ApiErrorCodes.ActivityPlant
                ? ApiErrorCodes.ActivityPlant
                : ApiErrorCodes.NotPlantOwner;
        }

        // Daqui em diante, até o fim: parar no meio deixaria arquivos sem planta.
        _manager.End(id);
        await using (AsyncServiceScope scope = _scopes.CreateAsyncScope())
        {
            await Database(scope).Plants.Where(p => p.Id == id).ExecuteDeleteAsync(CancellationToken.None);
        }

        await ForgetAsync(id);
        return null;
    }

    /// <summary>
    /// Exclui a conta com <paramref name="deleteAccount"/> e tira do servidor o que era dela: plantas em execução,
    /// estados por gravar, arquivos de ensaio e o acesso às plantas de outros. As linhas do banco saem com a conta,
    /// menos os convites para o e-mail dela, apagados aqui.
    /// </summary>
    public async Task DeleteAccountAsync(Guid accountId, Func<Task> deleteAccount)
    {
        using IDisposable account = await LockAsync(_accountLocks, accountId, CancellationToken.None);
        List<Guid> ids;
        await using (AsyncServiceScope scope = _scopes.CreateAsyncScope())
        {
            AccountsDbContext database = Database(scope);
            // As plantas dela, as que recebeu como aluna e as das turmas que ela criou.
            ids = await database.Plants
                .Where(p => p.OwnerId == accountId || p.StudentId == accountId)
                .Union(TaughtBy(database, accountId))
                .Select(p => p.Id)
                .ToListAsync();
            await database.PlantInvites
                .Where(i => database.Users.Any(a => a.Id == accountId && a.NormalizedEmail == i.NormalizedEmail))
                .ExecuteDeleteAsync();
        }

        await deleteAccount();
        foreach (Guid id in ids)
        {
            using IDisposable plantLock = await LockAsync(_plantLocks, id, CancellationToken.None);
            _manager.End(id);
            await ForgetAsync(id);
        }

        foreach (PlantInstance plant in _manager.List())
        {
            plant.RemoveParticipant(Caller.AccountKey(accountId));
        }
    }

    /// <summary>Ensaios gravados da planta, o mais novo primeiro; nulo se a conta não tem essa planta.</summary>
    public async Task<IReadOnlyList<TrialSummary>?> ListTrialsAsync(Guid id, Guid accountId, CancellationToken cancellationToken)
    {
        if (_manager.TryGet(id, out PlantInstance? running))
        {
            Capture(running); // o ensaio em andamento também aparece
        }

        await FlushAsync(cancellationToken);
        await using AsyncServiceScope scope = _scopes.CreateAsyncScope();
        AccountsDbContext database = Database(scope);
        SavedPlant? row = await Usable(database, accountId).Union(TaughtBy(database, accountId)).AsNoTracking()
            .Include(p => p.Trials).SingleOrDefaultAsync(p => p.Id == id, cancellationToken);
        return row is null ? null : Trials(row);
    }

    /// <summary>
    /// Arquivo de um ensaio e o nome para baixar, ou o código do erro: não existe, não é da conta ou a atividade ainda
    /// não o libera para o aluno (D90).
    /// </summary>
    public async Task<(string Path, string DownloadName, bool HideFaults, string? Error)> FindTrialAsync(Guid id, Guid trialId, Guid accountId, CancellationToken cancellationToken)
    {
        await using AsyncServiceScope scope = _scopes.CreateAsyncScope();
        AccountsDbContext database = Database(scope);
        DateTimeOffset now = _time.GetUtcNow();
        ClassActivity? open = await Usable(database, accountId)
            .Where(p => p.Id == id)
            .Join(database.Activities, p => p.ActivityId, a => a.Id, (p, a) => a)
            .SingleOrDefaultAsync(a => a.ClosesUtc == null || a.ClosesUtc > now, cancellationToken);
        if (open is { DiagnosticsEnabled: false })
        {
            return ("", "", false, ApiErrorCodes.TrialsLocked);
        }

        var trial = await Usable(database, accountId).Union(TaughtBy(database, accountId))
            .Where(p => p.Id == id)
            .SelectMany(p => p.Trials, (p, t) => new { p.ScenarioId, t.Id, t.FileName, t.StartedUtc })
            .SingleOrDefaultAsync(t => t.Id == trialId, cancellationToken);
        if (trial is null || !File.Exists(TrialPath(trial.FileName)))
        {
            return ("", "", false, ApiErrorCodes.RecordingNotFound);
        }

        return (TrialPath(trial.FileName), string.Create(CultureInfo.InvariantCulture, $"{trial.ScenarioId}-{trial.StartedUtc:yyyyMMdd-HHmmss}.csv"), open is not null, null);
    }

    /// <summary>Plantas da conta para a exportação de dados.</summary>
    public async Task<IReadOnlyList<ExportedPlant>> ExportAsync(Guid accountId, CancellationToken cancellationToken)
    {
        foreach (PlantInstance plant in _manager.List().Where(p => Caller.AccountOf(p) == accountId))
        {
            Capture(plant);
        }

        await FlushAsync(cancellationToken);
        await using AsyncServiceScope scope = _scopes.CreateAsyncScope();
        List<SavedPlant> rows = await Database(scope).Plants.AsNoTracking().Include(p => p.Trials)
            .Where(p => p.OwnerId == accountId).OrderBy(p => p.CreatedUtc).ToListAsync(cancellationToken);
        return [.. rows.Select(p => new ExportedPlant(p.Id, p.Name, p.ScenarioId, p.CreatedUtc, p.LastActivityUtc, p.State, Trials(p)))];
    }

    /// <summary>Copia agora o estado de todas as plantas salvas em execução e grava.</summary>
    public async Task CheckpointAsync(CancellationToken cancellationToken)
    {
        CaptureAll();
        await FlushAsync(cancellationToken);
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await _database.WaitUntilReadyAsync(stoppingToken);
        using ITimer timer = _time.CreateTimer(_ => CaptureAll(), null, _options.CheckpointInterval, _options.CheckpointInterval);
        while (true)
        {
            await _signal.WaitAsync(stoppingToken);
            try
            {
                await FlushAsync(stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                LogSaveFailed(_logger, ex);
                await Task.Delay(RetryDelay, stoppingToken);
                _signal.Release();
            }
        }
    }

    /// <summary>
    /// Grava o que falta depois que as plantas encerraram: este serviço é registrado antes das plantas, e o host os
    /// para na ordem contrária.
    /// </summary>
    public override async Task StopAsync(CancellationToken cancellationToken)
    {
        await base.StopAsync(cancellationToken);
        _manager.Ended -= OnEnded;
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeout.CancelAfter(ShutdownTimeout);
        try
        {
            while (IsReady && HasPending())
            {
                try
                {
                    await FlushAsync(timeout.Token);
                }
                catch (Exception ex) when (ex is not OperationCanceledException)
                {
                    LogSaveFailed(_logger, ex);
                    await Task.Delay(TimeSpan.FromSeconds(1), timeout.Token);
                }
            }
        }
        catch (OperationCanceledException)
        {
            LogLostOnShutdown(_logger, _pending.Count);
        }
    }

    /// <summary>
    /// O nome sem espaços em volta; nulo se vazio, longo demais ou com caracteres de controle.
    /// </summary>
    private static string? NormalizeName(string? name)
    {
        name = name?.Trim();
        return name is { Length: > 0 and <= SavedPlant.MaxNameLength } && !name.Any(char.IsControl) ? name : null;
    }

    /// <summary>
    /// Põe a planta em execução. No limite da conta, hiberna antes a que está parada há mais tempo; só recusa se
    /// todas estão em uso.
    /// </summary>
    private PlantResult Start(SavedPlant row, PlantSavedState? resume, ActivityContext? activity = null)
    {
        var request = new CreatePlantRequest(
            row.ScenarioId,
            row.NoiseSeed,
            row.OwnerId is Guid owner ? Caller.AccountKey(owner) : Caller.ActivityKey(row.ActivityId!.Value),
            row.Record,
            row.Id,
            row.ModbusPort,
            resume,
            row.Name,
            activity is null ? new PlantLimits(_options.RunningPlantsPerAccount) : null,
            Saved: true,
            activity?.Participants ?? [.. row.Members.Select(m => Caller.AccountKey(m.AccountId))],
            activity?.Info,
            activity?.Activity.ClosesUtc);
        CreatePlantResult result = _manager.Create(request);
        while (result.Status == CreatePlantStatus.OwnerLimitReached && _manager.EndLongestIdle(request.OwnerId!))
        {
            result = _manager.Create(request);
        }

        return result.Status switch
        {
            CreatePlantStatus.Created or CreatePlantStatus.AlreadyRunning => result.Instance!,
            CreatePlantStatus.ScenarioNotFound => ApiErrorCodes.ScenarioNotFound,
            CreatePlantStatus.OwnerLimitReached => ApiErrorCodes.AccountRunningLimit,
            CreatePlantStatus.ModbusPortsExhausted => ApiErrorCodes.ModbusPortsExhausted,
            CreatePlantStatus.StateMismatch => ApiErrorCodes.PlantStateMismatch,
            _ => ApiErrorCodes.InstanceLimitReached,
        };
    }

    /// <summary>A planta em execução, se a conta tem acesso a ela.</summary>
    internal PlantInstance? Running(Guid id, Guid accountId) =>
        _manager.TryGet(id, out PlantInstance? plant) && Caller.HasAccess(plant, accountId) ? plant : null;

    private void OnEnded(PlantInstance plant)
    {
        if (!plant.Saved)
        {
            return;
        }

        lock (_gate)
        {
            _pending[plant.Id] = new Pending(plant, plant.FinalState, Final: true);
        }

        _signal.Release();
    }

    private void CaptureAll()
    {
        foreach (PlantInstance plant in _manager.List().Where(p => p.Saved))
        {
            Capture(plant);
        }
    }

    /// <summary>
    /// Copia o estado de uma planta em execução. A cópia é tirada com a trava fechada: se deu certo, a planta ainda
    /// não encerrou, e o estado final dela, que passa pela mesma trava, só pode vir depois.
    /// </summary>
    private void Capture(PlantInstance plant)
    {
        lock (_gate)
        {
            if (plant.CaptureState() is not { } state)
            {
                return;
            }

            _pending[plant.Id] = new Pending(plant, state, Final: false);
        }

        _signal.Release();
    }

    /// <summary>
    /// A planta no banco e, se ainda não chegou lá, o estado em que a última sessão terminou. A ordem importa: espera
    /// a sessão terminar, olha o que está por gravar e só então lê o banco. Se não havia nada por gravar, o banco já
    /// tem o estado final; ao contrário, uma gravação entre as duas leituras devolveria um estado velho.
    /// </summary>
    private async Task<(SavedPlant? Row, PlantSavedState? Unsaved)> LoadAsync(Guid id, Guid accountId, CancellationToken cancellationToken)
    {
        while (_manager.IsEnding(id))
        {
            await Task.Delay(TimeSpan.FromMilliseconds(10), cancellationToken);
        }

        Pending? pending;
        lock (_gate)
        {
            _pending.TryGetValue(id, out pending);
        }

        await using AsyncServiceScope scope = _scopes.CreateAsyncScope();
        SavedPlant? row = await Usable(Database(scope), accountId).AsNoTracking().Include(p => p.Members).SingleOrDefaultAsync(p => p.Id == id, cancellationToken);
        if (row is not null && pending is not null)
        {
            row.ModbusPort = pending.Instance.Modbus.Port;
        }

        return (row, pending?.State);
    }

    private DateTimeOffset? LastActivity(Guid id)
    {
        lock (_gate)
        {
            return _pending.TryGetValue(id, out Pending? pending) ? pending.Instance.LastActivityUtc : null;
        }
    }

    private bool HasPending()
    {
        lock (_gate)
        {
            return _pending.Count > 0;
        }
    }

    /// <summary>Grava tudo o que estava por gravar. Lança se o banco falhar; o que não foi gravado continua na fila.</summary>
    private async Task FlushAsync(CancellationToken cancellationToken)
    {
        await _writer.WaitAsync(cancellationToken);
        try
        {
            Pending[] batch;
            lock (_gate)
            {
                batch = [.. _pending.Values];
            }

            foreach (Pending pending in batch)
            {
                await SaveAsync(pending, cancellationToken);
                lock (_gate)
                {
                    // Uma versão mais nova que chegou durante a gravação fica para a próxima volta.
                    if (_pending.TryGetValue(pending.Instance.Id, out Pending? current) && ReferenceEquals(current, pending))
                    {
                        _pending.Remove(pending.Instance.Id);
                    }
                }
            }
        }
        finally
        {
            _writer.Release();
        }
    }

    private async Task SaveAsync(Pending pending, CancellationToken cancellationToken)
    {
        PlantInstance plant = pending.Instance;
        DateTimeOffset lastActivity = plant.LastActivityUtc;
        DateTimeOffset now = _time.GetUtcNow();
        int port = plant.Modbus.Port;
        await using AsyncServiceScope scope = _scopes.CreateAsyncScope();
        AccountsDbContext database = Database(scope);
        IQueryable<SavedPlant> row = database.Plants.Where(p => p.Id == plant.Id);
        int changed;
        if (pending.State is { } state)
        {
            string json = state.ToJson();
            changed = await row.ExecuteUpdateAsync(
                s => s.SetProperty(p => p.ModbusPort, port)
                    .SetProperty(p => p.LastActivityUtc, lastActivity)
                    .SetProperty(p => p.State, json)
                    .SetProperty(p => p.StateHash, state.StateHash)
                    .SetProperty(p => p.InjectionCursor, state.InjectionCursor)
                    .SetProperty(p => p.StateUtc, now),
                cancellationToken);
        }
        else
        {
            changed = await row.ExecuteUpdateAsync(
                s => s.SetProperty(p => p.ModbusPort, port).SetProperty(p => p.LastActivityUtc, lastActivity), cancellationToken);
        }

        if (changed > 0 && plant.Recordings is { Count: > 0 } recordings)
        {
            await SaveTrialsAsync(database, plant.Id, recordings, cancellationToken);
        }

        if (pending.Final)
        {
            LogHibernated(_logger, plant.Id, pending.State?.StateHash ?? "-");
        }
    }

    private async Task SaveTrialsAsync(AccountsDbContext database, Guid plantId, IReadOnlyList<RecordingInfo> recordings, CancellationToken cancellationToken)
    {
        Dictionary<string, SavedTrial> known = await database.Trials.Where(t => t.PlantId == plantId).ToDictionaryAsync(t => t.FileName, cancellationToken);
        foreach (RecordingInfo recording in recordings)
        {
            if (!known.TryGetValue(recording.FileName, out SavedTrial? trial))
            {
                trial = new SavedTrial
                {
                    Id = Guid.NewGuid(),
                    PlantId = plantId,
                    FileName = recording.FileName,
                    StartedUtc = recording.StartedUtc,
                    FirstStep = recording.FirstStep,
                };
                known.Add(recording.FileName, trial);
                database.Trials.Add(trial);
            }

            trial.EndedUtc = recording.EndedUtc;
            trial.LastStep = recording.LastStep;
        }

        SavedTrial[] excess = [.. known.Values.OrderByDescending(t => t.StartedUtc).Skip(_options.TrialsPerPlant).Where(t => t.EndedUtc is not null)];
        database.Trials.RemoveRange(excess);
        try
        {
            await database.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.ForeignKeyViolation })
        {
            return; // a planta foi excluída neste meio-tempo
        }

        foreach (SavedTrial trial in excess)
        {
            DeleteFile(TrialPath(trial.FileName));
        }
    }

    private IReadOnlyList<TrialSummary> Trials(SavedPlant plant)
    {
        double step = _manager.Catalog.TryGet(plant.ScenarioId, out ScenarioEntry? scenario) ? scenario.Definition.StepSeconds : 0;
        return [.. plant.Trials.OrderByDescending(t => t.StartedUtc).Select(t =>
        {
            var file = new FileInfo(TrialPath(t.FileName));
            return new TrialSummary(t.Id, t.StartedUtc, t.EndedUtc, t.FirstStep * step, (t.LastStep - t.FirstStep) * step, file.Exists ? file.Length : 0);
        })];
    }

    /// <summary>Tira o que restou de uma planta excluída: o que estava por gravar e os arquivos de ensaio.</summary>
    private async Task ForgetAsync(Guid id)
    {
        // Espera uma gravação em andamento, que poderia estar com esta planta.
        await _writer.WaitAsync(CancellationToken.None);
        try
        {
            lock (_gate)
            {
                _pending.Remove(id);
            }
        }
        finally
        {
            _writer.Release();
        }

        DeleteRecordings(_manager.Options.RecordingDirectory, id, _logger);
    }

    /// <summary>Apaga os arquivos de gravação de uma planta.</summary>
    internal static void DeleteRecordings(string directory, Guid id, ILogger logger)
    {
        if (!Directory.Exists(directory))
        {
            return;
        }

        foreach (string file in Directory.GetFiles(directory, $"{id:N}*.csv"))
        {
            try
            {
                File.Delete(file);
            }
            catch (IOException ex)
            {
                LogDeleteFailed(logger, ex, file);
            }
        }
    }

    private void DeleteFile(string path)
    {
        try
        {
            File.Delete(path);
        }
        catch (IOException ex)
        {
            LogDeleteFailed(_logger, ex, path);
        }
    }

    private string TrialPath(string fileName) => Path.Combine(_manager.Options.RecordingDirectory, fileName);

    private async Task<bool> ExistsAsync(Guid id, Guid accountId, CancellationToken cancellationToken)
    {
        await using AsyncServiceScope scope = _scopes.CreateAsyncScope();
        return await Usable(Database(scope), accountId).AnyAsync(p => p.Id == id, cancellationToken);
    }

    private async Task<bool> IsOwnerAsync(Guid id, Guid accountId, CancellationToken cancellationToken)
    {
        await using AsyncServiceScope scope = _scopes.CreateAsyncScope();
        return await Database(scope).Plants.AnyAsync(p => p.Id == id && p.OwnerId == accountId, cancellationToken);
    }

    /// <summary>Plantas que a conta criou ou que foram compartilhadas com ela (D46).</summary>
    internal static IQueryable<SavedPlant> Accessible(AccountsDbContext database, Guid accountId) =>
        database.Plants.Where(p => p.OwnerId == accountId || p.Members.Any(m => m.AccountId == accountId));

    /// <summary>
    /// Trava usada por quem muda o acesso a uma planta: abrir a planta passa pela mesma, então a que está em execução
    /// tem sempre as pessoas que estão no banco. A ordem, para quem precisar de mais de uma: conta, planta, turma.
    /// </summary>
    internal Task<IDisposable> LockPlantAsync(Guid id, CancellationToken cancellationToken) => LockAsync(_plantLocks, id, cancellationToken);

    /// <summary>Trava da conta: impede que ela seja excluída no meio de uma mudança.</summary>
    internal Task<IDisposable> LockAccountAsync(Guid id, CancellationToken cancellationToken) => LockAsync(_accountLocks, id, cancellationToken);

    /// <summary>Falso se a conta foi excluída enquanto a sessão dela ainda valia.</summary>
    internal static async Task<bool> TrySaveNewAsync(AccountsDbContext database, CancellationToken cancellationToken)
    {
        try
        {
            await database.SaveChangesAsync(cancellationToken);
            return true;
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.ForeignKeyViolation })
        {
            return false;
        }
    }

    private static AccountsDbContext Database(AsyncServiceScope scope) => scope.ServiceProvider.GetRequiredService<AccountsDbContext>();

    private static SemaphoreSlim[] CreateLocks() => [.. Enumerable.Range(0, 64).Select(_ => new SemaphoreSlim(1, 1))];

    private static async Task<IDisposable> LockAsync(SemaphoreSlim[] locks, Guid key, CancellationToken cancellationToken)
    {
        SemaphoreSlim gate = locks[(uint)key.GetHashCode() % locks.Length];
        await gate.WaitAsync(cancellationToken);
        return new Release(gate);
    }

    private sealed class Release(SemaphoreSlim gate) : IDisposable
    {
        public void Dispose() => gate.Release();
    }

    [LoggerMessage(EventId = 2100, Level = LogLevel.Information, Message = "Planta {PlantId} hibernada, hash do estado {StateHash}.")]
    private static partial void LogHibernated(ILogger logger, Guid plantId, string stateHash);

    [LoggerMessage(EventId = 2101, Level = LogLevel.Error, Message = "Estado das plantas não gravado; nova tentativa em instantes.")]
    private static partial void LogSaveFailed(ILogger logger, Exception exception);

    [LoggerMessage(EventId = 2102, Level = LogLevel.Error,
        Message = "O servidor parou sem gravar o estado final de {Count} plantas; elas voltam da última cópia.")]
    private static partial void LogLostOnShutdown(ILogger logger, int count);

    [LoggerMessage(EventId = 2103, Level = LogLevel.Warning, Message = "Planta {PlantId}: o estado salvo não pode ser retomado: {Reason}")]
    private static partial void LogStateMismatch(ILogger logger, Guid plantId, string reason);

    [LoggerMessage(EventId = 2104, Level = LogLevel.Warning, Message = "O arquivo de ensaio {Path} não pôde ser apagado.")]
    private static partial void LogDeleteFailed(ILogger logger, Exception exception, string path);
}
