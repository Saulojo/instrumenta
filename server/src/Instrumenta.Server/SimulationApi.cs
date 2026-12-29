using Instrumenta.Contracts;
using Instrumenta.Sessions;
using Instrumenta.Sessions.RealTime;
using Instrumenta.Sessions.Recording;

namespace Instrumenta.Server;

/// <summary>
/// API REST das plantas (Etapa 5): listar cenários, criar planta, listar, consultar estado, encerrar, baixar a
/// gravação do ensaio e ver as métricas do laço e da máquina (Etapa 9A). O Modbus de cada planta fica em <see cref="ModbusApi"/>.
/// Erros devolvem só um código (<see cref="ApiError"/>). Só quem tem acesso vê e usa uma planta (<see cref="PlantDirectory"/>);
/// para os outros, ela não existe.
/// </summary>
internal static class SimulationApi
{
    public static void MapSimulationApi(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/scenarios", (InstanceManager manager) => manager.Catalog.Scenarios.Select(ToSummary).ToArray());
        app.MapGet("/api/scenarios/{id}/model/{hash}.glb", GetModel);

        RouteGroupBuilder plants = app.MapGroup("/api/plants").AddEndpointFilter(DatabaseErrors);
        plants.MapGet("/", async (HttpContext context, PlantDirectory directory) =>
            await directory.ListAsync(Caller.Of(context), context.RequestAborted));
        plants.MapPost("/", Create);
        plants.MapGet("/{id:guid}", GetState);
        plants.MapDelete("/{id:guid}", End);
        plants.MapGet("/{id:guid}/recording", GetRecording);
        plants.MapModbusApi();
        plants.MapIoMapApi();
        plants.MapLogApi();
        plants.MapSavedPlantsApi();
        plants.MapSharingApi();
        plants.MapPlantSocket();

        app.MapGet("/api/simulation/metrics", (RealTimeLoop loop) => ToResponse(loop.GetMetrics()));
        app.MapGet("/api/simulation/lateness", (RealTimeLoop loop) =>
        {
            long[] counts = loop.GetLatenessCounts(out double bucketMs);
            return new LoopLatenessResponse(bucketMs, counts);
        });
        app.MapGet("/api/simulation/host", HostMetrics.Read);
    }

    /// <summary>
    /// Modelo 3D do cenário (Etapa 14A). O hash no endereço deixa o navegador guardar o arquivo sem perguntar de novo; um
    /// hash antigo (página aberta durante uma atualização) dá 404, e a página relê a lista de cenários.
    /// </summary>
    private static IResult GetModel(string id, string hash, HttpContext context, InstanceManager manager)
    {
        if (!manager.Catalog.TryGet(id, out ScenarioEntry? entry) || entry.Model is not { } model || model.Hash != hash)
        {
            return Results.NotFound();
        }

        context.Response.Headers.CacheControl = ImmutableFiles.CacheControl;
        return Results.File(model.Path, "model/gltf-binary");
    }

    private static async Task<IResult> Create(PlantCreateRequest? request, HttpContext context, PlantDirectory directory)
    {
        if (request is null || string.IsNullOrWhiteSpace(request.ScenarioId))
        {
            return Results.BadRequest(new ApiError(ApiErrorCodes.InvalidRequest));
        }

        // Comunicação inicial (T04): conferida antes de criar, para um valor inválido não deixar planta criada.
        PlantSettingsUpdate? settings = null;
        if (request.Format is not null || request.UnitId is not null)
        {
            settings = ContractMapping.Update(new UpdateSettingsCommand(Format: request.Format, UnitId: request.UnitId));
            if (settings is null)
            {
                return Results.BadRequest(new ApiError(ApiErrorCodes.InvalidSettings));
            }
        }

        PlantResult result = await directory.CreateAsync(context, request, settings);
        return result.Plant is { } plant ? Results.Created($"/api/plants/{plant.Id}", ToSummary(plant, Caller.Of(context))) : ToError(result.Error!);
    }

    private static IResult GetState(Guid id, HttpContext context, PlantDirectory directory)
    {
        if (directory.View(Caller.Of(context), id) is not { } instance)
        {
            return PlantNotFound();
        }

        instance.Touch();
        PlantState state = instance.GetState();
        RealTimeTracking tracking = instance.Tracking;
        return Results.Ok(new PlantStateResponse(
            ToSummary(instance, Caller.Of(context)),
            state.StepCount,
            state.SimulatedSeconds,
            state.WatchdogTripped,
            instance.FaultMessage,
            [.. state.Inputs.Select(s => new SignalReading(s.Name, s.Value))],
            [.. state.Outputs.Select(s => new SignalReading(s.Name, s.Value))],
            new RealTimeStats(instance.LoopThreadIndex, tracking.WallSeconds, tracking.SimulatedSeconds, tracking.Drift)));
    }

    /// <summary>Encerra a planta de visitante, ou exclui a planta salva com o estado e os ensaios (só quem a criou).</summary>
    private static async Task<IResult> End(Guid id, HttpContext context, PlantDirectory directory) =>
        await directory.DeleteAsync(Caller.Of(context), id, context.RequestAborted) is string error ? ToError(error) : Results.NoContent();

    private static IResult GetRecording(Guid id, HttpContext context, PlantDirectory directory)
    {
        if (directory.View(Caller.Of(context), id) is not { } instance)
        {
            return PlantNotFound();
        }

        bool student = instance.Activity is not null && Caller.Of(context).CanUse(instance);
        if (student && instance.Activity!.DiagnosticsLocked)
        {
            return ToError(ApiErrorCodes.TrialsLocked);
        }

        instance.Touch();
        return instance.RecordingPath is string path
            ? RecordingFile(context, directory.Recordings, Path.GetFileName(path), $"{instance.ScenarioId}-{instance.Id:N}.csv", hideFaults: student)
            : ToError(ApiErrorCodes.RecordingNotFound);
    }

    /// <summary>
    /// O CSV de um ensaio, descompactado na hora se for preciso; se ainda está sendo gravado, o que já foi descarregado no
    /// disco.
    /// </summary>
    /// <param name="fileName">Arquivo na pasta das gravações.</param>
    /// <param name="downloadName">Nome para quem baixa.</param>
    /// <param name="hideFaults">Se quem baixa é um aluno com a atividade aberta (<see cref="StudentRecording"/>).</param>
    internal static IResult RecordingFile(HttpContext context, RecordingStore store, string fileName, string downloadName, bool hideFaults)
    {
        if (store.Open(fileName) is not { } recording)
        {
            return ToError(ApiErrorCodes.RecordingNotFound);
        }

        context.Response.RegisterForDisposeAsync(recording.Stream);
        if (hideFaults)
        {
            return Results.Stream(output => StudentRecording.WriteAsync(recording.Stream, output, context.RequestAborted), "text/csv", downloadName);
        }

        if (!recording.Stream.CanSeek)
        {
            // Descompactando, o ASP.NET não sabe o tamanho; sem ele, o navegador não mostra quanto falta.
            context.Response.ContentLength = recording.Length;
        }

        return Results.File(recording.Stream, "text/csv", downloadName);
    }

    /// <summary>Com o banco fora do ar, as rotas que precisam dele respondem que as contas estão indisponíveis.</summary>
    internal static async ValueTask<object?> DatabaseErrors(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        try
        {
            return await next(context);
        }
        catch (Exception ex) when (Instrumenta.Accounts.AccountsServices.IsDatabaseUnavailable(ex))
        {
            return ToError(ApiErrorCodes.AccountsUnavailable);
        }
    }

    internal static IResult ToError(string code) => Results.Json(new ApiError(code), statusCode: code switch
    {
        ApiErrorCodes.PlantNotFound or ApiErrorCodes.RecordingNotFound or ApiErrorCodes.InviteNotFound or ApiErrorCodes.PersonNotFound
            or ApiErrorCodes.ClassNotFound or ApiErrorCodes.ActivityNotFound =>
            StatusCodes.Status404NotFound,
        ApiErrorCodes.NotSignedIn => StatusCodes.Status401Unauthorized,
        ApiErrorCodes.NotPlantOwner or ApiErrorCodes.NotTeacher or ApiErrorCodes.ActivityPlant or ApiErrorCodes.TrialsLocked => StatusCodes.Status403Forbidden,
        ApiErrorCodes.VisitorAddressLimit or ApiErrorCodes.TooManyAttempts => StatusCodes.Status429TooManyRequests,
        ApiErrorCodes.VisitorPlantLimit or ApiErrorCodes.AccountPlantLimit or ApiErrorCodes.AccountRunningLimit
            or ApiErrorCodes.OwnerRunningLimit or ApiErrorCodes.PlantFull or ApiErrorCodes.InviteLimit
            or ApiErrorCodes.PlantStateMismatch or ApiErrorCodes.PlantNotSaved or ApiErrorCodes.ClassLimit or ApiErrorCodes.ClassFull
            or ApiErrorCodes.ActivityLimit or ApiErrorCodes.TeamHasPlants or ApiErrorCodes.ActivityStarted or ApiErrorCodes.ActivityScheduled
            or ApiErrorCodes.ActivityClosed or ApiErrorCodes.NoTeam => StatusCodes.Status409Conflict,
        ApiErrorCodes.InstanceLimitReached or ApiErrorCodes.ModbusPortsExhausted or ApiErrorCodes.AccountsUnavailable =>
            StatusCodes.Status503ServiceUnavailable,
        _ => StatusCodes.Status400BadRequest,
    });

    internal static IResult PlantNotFound() => Results.NotFound(new ApiError(ApiErrorCodes.PlantNotFound));

    private static ScenarioSummary ToSummary(ScenarioEntry entry) => new(
        entry.Id,
        entry.Definition.StepSeconds,
        entry.Definition.NoiseSeed,
        [.. entry.Definition.Inputs.Select(i => i.Name)],
        [.. entry.Definition.Outputs.Select(o => o.Name)],
        entry.Definition.Io is { } io ? ToSummary(io) : null,
        Instrumenta.IO.IoMap.Transmitters(entry.Definition),
        [.. (entry.Definition.Hmi?.Disturbances ?? []).Select(d => new DisturbanceInfo(d.Input, d.Min, d.Max, d.Unit, d.UnitFactor))],
        entry.Model is { } model ? new ScenarioModelInfo($"/api/scenarios/{entry.Id}/model/{model.Hash}.glb", model.Bytes) : null);

    private static ScenarioIoSummary ToSummary(Instrumenta.Core.Scenarios.IoDefinition io) => new(
        io.Coils.Count,
        io.DiscreteInputs.Count + (io.Watchdog?.StatusDiscreteInput is null ? 0 : 1),
        io.HoldingRegisters.Count + (io.Watchdog is null ? 0 : 1),
        io.InputRegisters.Count,
        2 * (io.Diagnostics?.Values.Count ?? 0));

    internal static string ToStatus(InstanceStatus status) => status switch
    {
        InstanceStatus.Running => PlantStatuses.Running,
        InstanceStatus.Paused => PlantStatuses.Paused,
        InstanceStatus.Faulted => PlantStatuses.Faulted,
        _ => PlantStatuses.Ended,
    };

    internal static PlantSummary ToSummary(PlantInstance instance, Caller caller) => new(
        instance.Id,
        instance.ScenarioId,
        instance.NoiseSeed,
        ToStatus(instance.Status),
        instance.CreatedUtc,
        instance.LastActivityUtc,
        instance.ClientCount,
        instance.RecordingPath is not null,
        instance.Modbus.Port,
        instance.Name,
        instance.Saved,
        instance.Saved ? null : instance.ExpiresUtc,
        [.. instance.Modbus.Pairing.Authorized.Select(a => a.ToString())],
        Mine: caller.Owns(instance),
        People: (instance.Activity is null ? 1 : 0) + instance.Participants.Count,
        Activity: instance.Activity is { } a ? new PlantActivityInfo(a.ClassId, a.ClassName, a.ActivityId, a.Group, a.DiagnosticsLocked) : null);

    private static LoopMetricsResponse ToResponse(LoopMetrics metrics) => new(
        metrics.ThreadCount,
        metrics.PlantCount,
        metrics.WaiterKind,
        metrics.Cycles,
        metrics.Steps,
        metrics.LateCycles,
        metrics.DroppedCycles,
        metrics.Overruns,
        ToStats(metrics.StepLateness),
        ToStats(metrics.StepCost));

    private static DurationStats ToStats(DurationSummary summary) =>
        new(summary.Count, summary.MeanMs, summary.P50Ms, summary.P99Ms, summary.MaxMs);
}
