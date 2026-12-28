using Instrumenta.Accounts;
using Instrumenta.Contracts;

namespace Instrumenta.Server;

/// <summary>
/// API das turmas (Etapa 12), em <c>/api/classes</c>, só para quem entrou numa conta. Entrar numa turma é pelo mesmo
/// caminho do código de planta (<c>POST /api/invites/redeem</c>, D94).
/// </summary>
internal static class ClassesApi
{
    public static void MapClassesApi(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder classes = app.MapGroup("/api/classes").AddEndpointFilter(SimulationApi.DatabaseErrors).AddEndpointFilter(RequireAccount);
        classes.MapGet("/", async (HttpContext context, ClassDirectory directory) =>
            Results.Ok(await directory.ListAsync(Account(context), context.RequestAborted)));
        classes.MapPost("/", async (ClassRequest request, HttpContext context, ClassDirectory directory) =>
            await CreatedAsync(await directory.CreateAsync(Account(context), request, context.RequestAborted), id => id, context, directory));
        classes.MapGet("/{id:guid}", async (Guid id, HttpContext context, ClassDirectory directory) =>
            await directory.GetAsync(id, Account(context), context.RequestAborted) is { } details
                ? Results.Ok(details)
                : SimulationApi.ToError(ApiErrorCodes.ClassNotFound));
        classes.MapPut("/{id:guid}", async (Guid id, ClassRequest request, HttpContext context, ClassDirectory directory) =>
            ToResult(await directory.UpdateAsync(id, Account(context), request, context.RequestAborted)));
        classes.MapDelete("/{id:guid}", async (Guid id, HttpContext context, ClassDirectory directory) =>
            ToResult(await directory.DeleteAsync(id, Account(context), context.RequestAborted)));
        classes.MapPost("/{id:guid}/code", async (Guid id, HttpContext context, ClassDirectory directory) =>
            ToResult(await directory.ChangeCodeAsync(id, Account(context), context.RequestAborted)));
        classes.MapDelete("/{id:guid}/students/{studentId:guid}", async (Guid id, Guid studentId, HttpContext context, ClassDirectory directory) =>
            ToResult(await directory.RemoveStudentAsync(id, Account(context), studentId, context.RequestAborted)));
        classes.MapPut("/{id:guid}/teams", async (Guid id, TeamsRequest request, HttpContext context, ClassDirectory directory) =>
            ToResult(await directory.SetTeamsAsync(id, Account(context), request, context.RequestAborted)));

        classes.MapPost("/{id:guid}/activities", async (Guid id, ActivityRequest request, HttpContext context, ClassDirectory directory) =>
            await CreatedAsync(await directory.CreateActivityAsync(id, Account(context), request, context.RequestAborted), _ => id, context, directory));
        RouteGroupBuilder activity = classes.MapGroup("/{id:guid}/activities/{activityId:guid}");
        activity.MapPut("/", async (Guid id, Guid activityId, ActivityRequest request, HttpContext context, ClassDirectory directory) =>
            ToResult(await directory.UpdateActivityAsync(id, activityId, Account(context), request, context.RequestAborted)));
        activity.MapDelete("/", async (Guid id, Guid activityId, HttpContext context, ClassDirectory directory) =>
            ToResult(await directory.DeleteActivityAsync(id, activityId, Account(context), context.RequestAborted)));
        activity.MapPost("/open", async (Guid id, Guid activityId, HttpContext context, SavedPlants plants) =>
        {
            Caller caller = Caller.Of(context);
            PlantResult result = await plants.OpenActivityAsync(id, activityId, Account(context), caller.Author, context.RequestAborted);
            return result.Plant is { } plant ? Results.Ok(SimulationApi.ToSummary(plant, caller)) : SimulationApi.ToError(result.Error!);
        });
        activity.MapPost("/injections", async (Guid id, Guid activityId, InjectionRequest request, HttpContext context, ClassDirectory directory) =>
        {
            (InjectionResult? result, string? error) = await directory.InjectAsync(id, activityId, Account(context), request, context.RequestAborted);
            return result is null ? SimulationApi.ToError(error!) : Results.Ok(result);
        });
        activity.MapPost("/close", async (Guid id, Guid activityId, HttpContext context, ClassDirectory directory) =>
            ToResult(await directory.CloseActivityAsync(id, activityId, Account(context), context.RequestAborted)));
        activity.MapPost("/restart", async (Guid id, Guid activityId, HttpContext context, ClassDirectory directory) =>
            ToResult(await directory.RestartActivityAsync(id, activityId, Account(context), context.RequestAborted)));
        activity.MapGet("/trials.zip", async (Guid id, Guid activityId, bool? all, HttpContext context, ClassDirectory directory) =>
        {
            var (name, files, error) = await directory.TrialsAsync(id, activityId, Account(context), all == true, context.RequestAborted);
            return error is not null
                ? SimulationApi.ToError(error)
                : files.Count == 0
                    ? SimulationApi.ToError(ApiErrorCodes.RecordingNotFound)
                    // O ZipArchive ainda faz algumas escritas síncronas, que o corpo da resposta recusa e o BodyWriter aceita.
                    : Results.Stream(
                        _ => TrialArchive.WriteAsync(context.Response.BodyWriter.AsStream(leaveOpen: true), directory.Recordings, files, context.RequestAborted),
                        "application/zip",
                        name + ".zip");
        });
        activity.Map("/live", ActivityLiveSocket.HandleAsync);
    }

    /// <summary>Quem fez o pedido; o filtro do grupo garante que é uma conta.</summary>
    private static Guid Account(HttpContext context) => AccountClaims.AccountId(context.User)!.Value;

    private static async Task<IResult> CreatedAsync(
        (Guid? Id, string? Error) created, Func<Guid, Guid> classId, HttpContext context, ClassDirectory directory) =>
        created.Id is Guid id && await directory.GetAsync(classId(id), Account(context), context.RequestAborted) is { } details
            ? Results.Created($"/api/classes/{details.Id}", details)
            : SimulationApi.ToError(created.Error ?? ApiErrorCodes.ClassNotFound);

    internal static IResult ToResult(string? error) => error is null ? Results.NoContent() : SimulationApi.ToError(error);

    private static async ValueTask<object?> RequireAccount(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        if (!context.HttpContext.RequestServices.GetRequiredService<SavedPlants>().IsReady)
        {
            return SimulationApi.ToError(ApiErrorCodes.AccountsUnavailable);
        }

        return AccountClaims.AccountId(context.HttpContext.User) is null ? SimulationApi.ToError(ApiErrorCodes.NotSignedIn) : await next(context);
    }
}
