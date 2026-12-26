using Instrumenta.Accounts;
using Instrumenta.Contracts;
using Instrumenta.Sessions;

namespace Instrumenta.Server;

/// <summary>
/// Porta de entrada das plantas para a API e o WebSocket: confere de quem é cada planta, cria plantas salvas para
/// contas e temporárias para visitantes, e aplica os limites (RNF06). Para quem não é o dono, a planta não existe.
/// </summary>
internal sealed class PlantDirectory
{
    private readonly InstanceManager _manager;
    private readonly PlantOptions _options;
    private readonly SavedPlants? _saved;
    private readonly ILogger<PlantDirectory> _logger;

    /// <param name="saved">Plantas salvas; nulo num servidor sem contas.</param>
    public PlantDirectory(InstanceManager manager, PlantOptions options, ILogger<PlantDirectory> logger, SavedPlants? saved)
    {
        _manager = manager;
        _options = options;
        _logger = logger;
        _saved = saved;
        _manager.Ended += OnEnded;
    }

    /// <summary>Planta em execução de quem pede; nula se não estiver em execução ou não for dele.</summary>
    public PlantInstance? Find(Caller caller, Guid id) => _manager.TryGet(id, out PlantInstance? plant) && caller.Owns(plant) ? plant : null;

    /// <summary>Plantas salvas da conta e a planta de visitante deste navegador, se houver.</summary>
    public async Task<IReadOnlyList<PlantSummary>> ListAsync(Caller caller, CancellationToken cancellationToken)
    {
        IEnumerable<PlantSummary> visitor = _manager.List()
            .Where(p => Caller.AccountOf(p) is null && caller.Owns(p))
            .Select(SimulationApi.ToSummary);
        return caller.AccountId is Guid account && _saved is not null
            ? [.. visitor, .. await Ready(_saved).ListAsync(account, cancellationToken)]
            : [.. visitor];
    }

    public async Task<PlantResult> CreateAsync(HttpContext context, PlantCreateRequest request, PlantSettingsUpdate? settings)
    {
        if (Caller.Of(context).AccountId is Guid account && _saved is not null)
        {
            return await Ready(_saved).CreateAsync(account, request, settings, context.RequestAborted);
        }

        // O cookie dura um pouco mais que a planta, para a página ainda poder dizer que o tempo acabou.
        string visitor = Caller.EnsureVisitor(context, _options.VisitorLifetime + TimeSpan.FromHours(1));
        CreatePlantResult result = _manager.Create(new CreatePlantRequest(
            request.ScenarioId,
            request.NoiseSeed,
            visitor,
            request.Record,
            Limits: new PlantLimits(
                _options.VisitorPlantsPerBrowser, AccountLimits.ClientKey(context), _options.VisitorPlantsPerAddress, _options.VisitorLifetime)));
        if (result.Status == CreatePlantStatus.Created && settings is not null)
        {
            // Vale antes de qualquer mestre conectar: a conexão só é atendida depois do pareamento (D38).
            result.Instance!.UpdateSettings(settings);
        }

        return result.Status switch
        {
            CreatePlantStatus.Created => result.Instance!,
            CreatePlantStatus.ScenarioNotFound => ApiErrorCodes.ScenarioNotFound,
            CreatePlantStatus.ModbusPortsExhausted => ApiErrorCodes.ModbusPortsExhausted,
            CreatePlantStatus.OwnerLimitReached => ApiErrorCodes.VisitorPlantLimit,
            CreatePlantStatus.AddressLimitReached => ApiErrorCodes.VisitorAddressLimit,
            _ => ApiErrorCodes.InstanceLimitReached,
        };
    }

    /// <summary>A planta em execução; uma planta salva que estava hibernada é retomada.</summary>
    public async Task<PlantResult> OpenAsync(Caller caller, Guid id, bool fromStart, CancellationToken cancellationToken)
    {
        if (!fromStart && Find(caller, id) is { } running)
        {
            return running;
        }

        if (caller.AccountId is not Guid account || _saved is null)
        {
            return ApiErrorCodes.PlantNotFound;
        }

        try
        {
            return await Ready(_saved).OpenAsync(id, account, fromStart, cancellationToken);
        }
        catch (Exception ex) when (AccountsServices.IsDatabaseUnavailable(ex))
        {
            return ApiErrorCodes.AccountsUnavailable;
        }
    }

    /// <summary>Encerra a planta de visitante ou exclui a planta salva. Falso se não for de quem pede.</summary>
    public async Task<bool> DeleteAsync(Caller caller, Guid id, CancellationToken cancellationToken)
    {
        if (Find(caller, id) is { } plant && Caller.AccountOf(plant) is null)
        {
            return _manager.End(id);
        }

        return caller.AccountId is Guid account && _saved is not null && await Ready(_saved).DeleteAsync(id, account, cancellationToken);
    }

    /// <summary>As plantas salvas da conta de quem pede, ou o código do erro se ele não tem conta ou a planta é de visitante.</summary>
    public (SavedPlants Saved, Guid Account)? Saved(Caller caller, Guid id, out string error)
    {
        error = Find(caller, id) is { } plant && Caller.AccountOf(plant) is null ? ApiErrorCodes.PlantNotSaved : ApiErrorCodes.NotSignedIn;
        return error == ApiErrorCodes.NotSignedIn && caller.AccountId is Guid account && _saved is not null ? (Ready(_saved), account) : null;
    }

    /// <summary>O banco ainda não respondeu desde que o servidor subiu.</summary>
    private static SavedPlants Ready(SavedPlants saved) =>
        saved.IsReady ? saved : throw new Npgsql.NpgsqlException("O banco das contas ainda não está pronto.");

    /// <summary>A gravação de um visitante não fica: ele a baixa enquanto a planta existe.</summary>
    private void OnEnded(PlantInstance plant)
    {
        if (plant.OwnerId is not null && Caller.AccountOf(plant) is null)
        {
            SavedPlants.DeleteRecordings(_manager.Options.RecordingDirectory, plant.Id, _logger);
        }
    }
}
