using Instrumenta.Contracts;

namespace Instrumenta.Server;

/// <summary>
/// API das plantas salvas (Etapa 10): abrir, hibernar, renomear, duplicar e o histórico de ensaios. Excluir é o
/// <c>DELETE</c> de <see cref="SimulationApi"/>. A página não pede para hibernar, porque isso é automático; o pedido
/// serve a scripts e aos testes.
/// </summary>
internal static class SavedPlantsApi
{
    public static void MapSavedPlantsApi(this RouteGroupBuilder plants)
    {
        plants.MapPost("/{id:guid}/open", Open);
        plants.MapPost("/{id:guid}/hibernate", (Guid id, HttpContext context, PlantDirectory directory) =>
            WithSaved(id, context, directory, async (saved, account) =>
                await saved.HibernateAsync(id, account, context.RequestAborted) ? Results.NoContent() : SimulationApi.PlantNotFound()));
        plants.MapPut("/{id:guid}", (Guid id, PlantNameRequest request, HttpContext context, PlantDirectory directory) =>
            WithSaved(id, context, directory, async (saved, account) =>
                await saved.RenameAsync(id, account, request.Name, Caller.Of(context).Author, context.RequestAborted) is string error ? SimulationApi.ToError(error) : Results.NoContent()));
        plants.MapPost("/{id:guid}/duplicate", (Guid id, PlantNameRequest request, HttpContext context, PlantDirectory directory) =>
            WithSaved(id, context, directory, async (saved, account) =>
            {
                (PlantSummary? copy, string? error) = await saved.DuplicateAsync(id, account, request.Name, context.RequestAborted);
                return copy is null ? SimulationApi.ToError(error!) : Results.Created($"/api/plants/{copy.Id}", copy);
            }));
        plants.MapGet("/{id:guid}/trials", (Guid id, HttpContext context, PlantDirectory directory) =>
            WithSaved(id, context, directory, async (saved, account) =>
                await saved.ListTrialsAsync(id, account, context.RequestAborted) is { } trials ? Results.Ok(trials) : SimulationApi.PlantNotFound()));
        plants.MapGet("/{id:guid}/trials/{trialId:guid}", (Guid id, Guid trialId, HttpContext context, PlantDirectory directory) =>
            WithSaved(id, context, directory, async (saved, account) =>
            {
                (string file, string name, bool hideFaults, string? error) = await saved.FindTrialAsync(id, trialId, account, context.RequestAborted);
                return error is null ? SimulationApi.RecordingFile(context, directory.Recordings, file, name, hideFaults) : SimulationApi.ToError(error);
            }));
    }

    private static async Task<IResult> Open(Guid id, PlantOpenRequest? request, HttpContext context, PlantDirectory directory)
    {
        PlantResult result = await directory.OpenAsync(Caller.Of(context), id, request?.FromStart == true, context.RequestAborted);
        return result.Plant is { } plant ? Results.Ok(SimulationApi.ToSummary(plant, Caller.Of(context))) : SimulationApi.ToError(result.Error!);
    }

    internal static async Task<IResult> WithSaved(
        Guid id, HttpContext context, PlantDirectory directory, Func<SavedPlants, Guid, Task<IResult>> action) =>
        directory.Saved(Caller.Of(context), id, out string error) is var (saved, account)
            ? await action(saved, account)
            : SimulationApi.ToError(error);
}
