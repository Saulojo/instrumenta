using Instrumenta.Accounts;
using Instrumenta.Contracts;

namespace Instrumenta.Server;

/// <summary>
/// API do compartilhamento (Etapa 11, D46): pessoas e convites de uma planta, em <c>/api/plants/{id}</c>, e o que uma
/// conta faz com um código ou com um convite recebido, em <c>/api/invites</c>.
/// </summary>
internal static class SharingApi
{
    public static void MapSharingApi(this RouteGroupBuilder plants)
    {
        plants.MapGet("/{id:guid}/sharing", (Guid id, HttpContext context, PlantDirectory directory) =>
            WithSharing(id, context, directory, async (sharing, caller) =>
                await sharing.GetAsync(id, caller.AccountId!.Value, context.RequestAborted) is { } response
                    ? Results.Ok(response)
                    : SimulationApi.PlantNotFound()));
        plants.MapPost("/{id:guid}/codes", (Guid id, CreateCodeRequest request, HttpContext context, PlantDirectory directory) =>
            WithSharing(id, context, directory, async (sharing, caller) =>
            {
                if (!TryParseValidity(request.Validity, out TimeSpan? lifetime))
                {
                    return SimulationApi.ToError(ApiErrorCodes.InvalidRequest);
                }

                (PlantInviteInfo? invite, string? error) = await sharing.CreateCodeAsync(id, caller, request.SingleUse, lifetime, context.RequestAborted);
                return invite is null ? SimulationApi.ToError(error!) : Results.Created($"/api/plants/{id}/invites/{invite.Id}", invite);
            }));
        plants.MapPost("/{id:guid}/email-invites", (Guid id, EmailRequest request, HttpContext context, PlantDirectory directory, AccountsOptions accounts) =>
            WithSharing(id, context, directory, async (sharing, caller) =>
                await sharing.InviteEmailAsync(id, caller, request.Email, AccountApi.SiteUrl(context, accounts), context.RequestAborted) is string error
                    ? SimulationApi.ToError(error)
                    : Results.Accepted()));
        plants.MapDelete("/{id:guid}/invites/{inviteId:guid}", (Guid id, Guid inviteId, HttpContext context, PlantDirectory directory) =>
            WithSharing(id, context, directory, async (sharing, caller) =>
                ToResult(await sharing.RevokeInviteAsync(id, caller, inviteId, context.RequestAborted))));
        plants.MapDelete("/{id:guid}/people/{accountId:guid}", (Guid id, Guid accountId, HttpContext context, PlantDirectory directory) =>
            WithSharing(id, context, directory, async (sharing, caller) =>
                ToResult(await sharing.RemovePersonAsync(id, caller, accountId, context.RequestAborted))));
    }

    public static void MapInvitesApi(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder invites = app.MapGroup("/api/invites").AddEndpointFilter(SimulationApi.DatabaseErrors);
        invites.MapGet("/", (HttpContext context, PlantDirectory directory) =>
            WithAccount(context, directory, async (sharing, caller) =>
                Results.Ok(await sharing.ReceivedAsync(caller.AccountId!.Value, context.RequestAborted))));
        invites.MapPost("/redeem", (RedeemCodeRequest request, HttpContext context, PlantDirectory directory) =>
            WithAccount(context, directory, async (sharing, caller) =>
            {
                (RedeemedCode? opened, string? error) = await sharing.RedeemAsync(caller, request.Code, context.RequestAborted);
                return opened is null ? SimulationApi.ToError(error!) : Results.Ok(opened);
            }));
        invites.MapPost("/{inviteId:guid}/accept", (Guid inviteId, HttpContext context, PlantDirectory directory) =>
            WithAccount(context, directory, async (sharing, caller) =>
                ToResult(await sharing.AcceptAsync(caller, inviteId, context.RequestAborted))));
        invites.MapPost("/{inviteId:guid}/decline", (Guid inviteId, HttpContext context, PlantDirectory directory) =>
            WithAccount(context, directory, async (sharing, caller) =>
                await sharing.DeclineAsync(caller.AccountId!.Value, inviteId, context.RequestAborted)
                    ? Results.NoContent()
                    : SimulationApi.ToError(ApiErrorCodes.InviteNotFound)));
    }

    private static bool TryParseValidity(string? text, out TimeSpan? lifetime)
    {
        lifetime = text switch
        {
            InviteValidities.Day => TimeSpan.FromHours(24),
            InviteValidities.Week => TimeSpan.FromDays(7),
            _ => null,
        };
        return lifetime is not null || text == InviteValidities.UntilRevoked;
    }

    private static IResult ToResult(string? error) => error is null ? Results.NoContent() : SimulationApi.ToError(error);

    private static IResult ToResult((JoinedPlant? Plant, string? Error) result) =>
        result.Plant is { } plant ? Results.Ok(plant) : SimulationApi.ToError(result.Error!);

    /// <summary>Uma planta de visitante não se compartilha, nem por quem a criou.</summary>
    private static async Task<IResult> WithSharing(
        Guid id, HttpContext context, PlantDirectory directory, Func<PlantSharing, Caller, Task<IResult>> action)
    {
        var caller = Caller.Of(context);
        return directory.Sharing(caller, id, out string error) is { } sharing ? await action(sharing, caller) : SimulationApi.ToError(error);
    }

    private static async Task<IResult> WithAccount(HttpContext context, PlantDirectory directory, Func<PlantSharing, Caller, Task<IResult>> action)
    {
        var caller = Caller.Of(context);
        return directory.Sharing(caller) is { } sharing ? await action(sharing, caller) : SimulationApi.ToError(ApiErrorCodes.NotSignedIn);
    }
}
