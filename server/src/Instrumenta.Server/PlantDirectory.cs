using Instrumenta.Accounts;
using Instrumenta.Contracts;
using Instrumenta.Sessions;
using Instrumenta.Sessions.Recording;

namespace Instrumenta.Server;

/// <summary>
/// Porta de entrada das plantas para a API e o WebSocket: confere quem tem acesso a cada planta, cria plantas salvas
/// para contas e temporárias para visitantes, e aplica os limites (RNF06). Para quem não tem acesso, a planta não existe.
/// </summary>
internal sealed class PlantDirectory
{
    private readonly InstanceManager _manager;
    private readonly PlantOptions _options;
    private readonly SavedPlants? _saved;
    private readonly PlantSharing? _sharing;

    /// <param name="saved">Plantas salvas; nulo num servidor sem contas.</param>
    /// <param name="sharing">Compartilhamento; nulo num servidor sem contas.</param>
    public PlantDirectory(InstanceManager manager, PlantOptions options, SavedPlants? saved, PlantSharing? sharing)
    {
        _manager = manager;
        _options = options;
        _saved = saved;
        _sharing = sharing;
        _manager.Ended += OnEnded;
    }

    /// <summary>Pasta das gravações de ensaio.</summary>
    public RecordingStore Recordings => _manager.RecordingStore;

    /// <summary>Planta em execução que quem pede pode usar; nula se não estiver em execução ou ele não tiver acesso.</summary>
    public PlantInstance? Find(Caller caller, Guid id) => _manager.TryGet(id, out PlantInstance? plant) && caller.CanUse(plant) ? plant : null;

    /// <summary>O mesmo, também para o professor que observa a planta (D91): só para o que não muda nada nela.</summary>
    public PlantInstance? View(Caller caller, Guid id) =>
        _manager.TryGet(id, out PlantInstance? plant) && (caller.CanUse(plant) || caller.CanObserve(plant)) ? plant : null;

    /// <summary>
    /// A planta para a página: em execução, retomada se quem pede a opera, ou só observada, se é o professor da turma.
    /// </summary>
    public async Task<PlantResult> OpenPageAsync(Caller caller, Guid id, CancellationToken cancellationToken)
    {
        if (View(caller, id) is { } running)
        {
            return running;
        }

        PlantResult opened = await OpenAsync(caller, id, fromStart: false, cancellationToken);
        return opened.Error == ApiErrorCodes.PlantNotFound
            && caller.AccountId is Guid account && _saved is not null
            && await _saved.TeachesAsync(id, account, cancellationToken)
                ? SocketErrorCodes.PlantAsleep
                : opened;
    }

    /// <summary>Plantas salvas da conta, as compartilhadas com ela e a planta de visitante deste navegador, se houver.</summary>
    public async Task<IReadOnlyList<PlantSummary>> ListAsync(Caller caller, CancellationToken cancellationToken)
    {
        IEnumerable<PlantSummary> visitor = _manager.List()
            .Where(p => !p.Saved && caller.Owns(p))
            .Select(p => SimulationApi.ToSummary(p, caller));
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
            return await Ready(_saved).OpenAsync(id, account, fromStart, caller.Author, cancellationToken);
        }
        catch (Exception ex) when (AccountsServices.IsDatabaseUnavailable(ex))
        {
            return ApiErrorCodes.AccountsUnavailable;
        }
    }

    /// <summary>Encerra a planta de visitante ou exclui a planta salva. Devolve o código do erro ou nulo.</summary>
    public async Task<string?> DeleteAsync(Caller caller, Guid id, CancellationToken cancellationToken)
    {
        if (Find(caller, id) is { Saved: false })
        {
            return _manager.End(id) ? null : ApiErrorCodes.PlantNotFound;
        }

        return caller.AccountId is Guid account && _saved is not null
            ? await Ready(_saved).DeleteAsync(id, account, cancellationToken)
            : ApiErrorCodes.PlantNotFound;
    }

    /// <summary>As plantas salvas da conta de quem pede, ou o código do erro se ele não tem conta ou a planta é de visitante.</summary>
    public (SavedPlants Saved, Guid Account)? Saved(Caller caller, Guid id, out string error)
    {
        error = Find(caller, id) is { Saved: false } ? ApiErrorCodes.PlantNotSaved : ApiErrorCodes.NotSignedIn;
        return error == ApiErrorCodes.NotSignedIn && caller.AccountId is Guid account && _saved is not null ? (Ready(_saved), account) : null;
    }

    /// <summary>O compartilhamento, para quem entrou numa conta; nulo para visitantes.</summary>
    public PlantSharing? Sharing(Caller caller)
    {
        if (caller.AccountId is null || _saved is null)
        {
            return null;
        }

        Ready(_saved);
        return _sharing;
    }

    /// <summary>O mesmo, para uma planta; se ela não pode ser compartilhada por quem pede, o código do erro.</summary>
    public PlantSharing? Sharing(Caller caller, Guid id, out string error) => Saved(caller, id, out error) is null ? null : _sharing;

    /// <summary>O banco ainda não respondeu desde que o servidor subiu.</summary>
    private static SavedPlants Ready(SavedPlants saved) =>
        saved.IsReady ? saved : throw new Npgsql.NpgsqlException("O banco das contas ainda não está pronto.");

    /// <summary>A gravação de um visitante não fica: ele a baixa enquanto a planta existe.</summary>
    private void OnEnded(PlantInstance plant)
    {
        if (plant.OwnerId is not null && !plant.Saved)
        {
            _manager.RecordingStore.DeletePlant(plant.Id);
        }
    }
}
