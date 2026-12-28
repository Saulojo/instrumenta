using System.Security.Claims;
using System.Text.Json;
using Instrumenta.Accounts;
using Instrumenta.Accounts.Data;
using Instrumenta.Contracts;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Identity;

namespace Instrumenta.Server;

/// <summary>
/// API das contas (Etapa 10): sessão, cadastro, entrada, recuperação de senha, login social, dados e exclusão. As
/// respostas a cadastro, reenvio e senha esquecida são sempre 202, haja conta ou não com o e-mail.
/// </summary>
internal static class AccountApi
{
    private const string AccountKey = "instrumenta.account";
    private const string ReturnUrlKey = "instrumenta.return-url";
    private const string LinkKey = "instrumenta.link";
    private const string AccountPath = "/account";

    private static readonly JsonSerializerOptions ExportJson = new(JsonSerializerDefaults.Web) { WriteIndented = true };

    public static void MapAccountApi(this IEndpointRouteBuilder app, AccountsOptions options)
    {
        if (!options.Enabled)
        {
            app.MapGet("/api/account/session", () => new SessionResponse(AccountsStatuses.Disabled, EmailEnabled: false, [], Account: null));
            return;
        }

        app.MapGet("/api/account/session", GetSession);

        RouteGroupBuilder api = app.MapGroup("/api/account").AddEndpointFilter(RequireDatabase);
        api.MapPost("/login", Login).RequireRateLimiting(AccountLimits.Attempts);
        api.MapPost("/logout", Logout);
        api.MapPost("/confirm-email", ConfirmEmail).RequireRateLimiting(AccountLimits.Attempts);
        api.MapPost("/reset-password", ResetPassword).RequireRateLimiting(AccountLimits.Attempts);

        RouteGroupBuilder mail = api.MapGroup("").AddEndpointFilter(RequireMail);
        mail.MapPost("/register", Register).RequireRateLimiting(AccountLimits.Mail);
        mail.MapPost("/resend-confirmation", ResendConfirmation).RequireRateLimiting(AccountLimits.Mail);
        mail.MapPost("/forgot-password", ForgotPassword).RequireRateLimiting(AccountLimits.Mail);

        // Formulários do navegador (e não links), para a conferência de origem valer também aqui.
        api.MapPost("/external/{provider}", StartExternal).RequireRateLimiting(AccountLimits.Attempts);
        api.MapGet("/external/finish", FinishExternal);

        RouteGroupBuilder own = api.MapGroup("").AddEndpointFilter(RequireAccount);
        own.MapGet("/", GetDetails);
        own.MapPut("/", Update);
        own.MapPost("/change-password", ChangePassword).RequireRateLimiting(AccountLimits.Attempts);
        own.MapDelete("/logins/{provider}", Unlink);
        own.MapGet("/export", Export);
        own.MapPost("/delete", Delete).RequireRateLimiting(AccountLimits.Attempts);
    }

    private static async Task<SessionResponse> GetSession(
        HttpContext context, AccountsOptions options, AccountsDatabase database, AccountService accounts)
    {
        IReadOnlyList<string> providers = ExternalProviders.Enabled(options);
        try
        {
            if (database.IsReady)
            {
                Account? account = await accounts.GetAsync(context.User);
                if (account is null)
                {
                    // Sem conta, nada consultou o banco ainda.
                    await database.PingAsync(context.RequestAborted);
                }

                return new SessionResponse(
                    AccountsStatuses.Enabled,
                    options.Mail.Enabled,
                    providers,
                    account is null ? null : new AccountSummary(account.Id, account.Email!, account.DisplayName));
            }
        }
        catch (Exception ex) when (AccountsServices.IsDatabaseUnavailable(ex))
        {
            // Responde como indisponível, abaixo.
        }

        return new SessionResponse(AccountsStatuses.Unavailable, options.Mail.Enabled, providers, Account: null);
    }

    private static async Task<IResult> Register(RegisterRequest request, HttpContext context, AccountsOptions options, AccountService accounts)
    {
        AccountResult result = await accounts.RegisterAsync(request.Email, request.DisplayName, request.Password, SiteUrl(context, options));
        return result == AccountResult.Ok ? Results.Accepted() : ToError(result);
    }

    private static async Task<IResult> ResendConfirmation(EmailRequest request, HttpContext context, AccountsOptions options, AccountService accounts)
    {
        await accounts.ResendConfirmationAsync(request.Email, SiteUrl(context, options));
        return Results.Accepted();
    }

    private static async Task<IResult> ForgotPassword(EmailRequest request, HttpContext context, AccountsOptions options, AccountService accounts)
    {
        await accounts.ForgotPasswordAsync(request.Email, SiteUrl(context, options));
        return Results.Accepted();
    }

    private static async Task<IResult> ConfirmEmail(ConfirmEmailRequest request, AccountService accounts) =>
        ToResult(await accounts.ConfirmEmailAsync(request.AccountId, request.Code));

    private static async Task<IResult> ResetPassword(ResetPasswordRequest request, AccountService accounts) =>
        ToResult(await accounts.ResetPasswordAsync(request.AccountId, request.Code, request.NewPassword));

    private static async Task<IResult> Login(LoginRequest request, HttpContext context, AccountService accounts) =>
        ToResult(await accounts.LoginAsync(request.Email, request.Password, request.Remember, AccountLimits.ClientKey(context)));

    private static async Task<IResult> Logout(AccountService accounts)
    {
        await accounts.LogoutAsync();
        return Results.NoContent();
    }

    /// <summary>Leva o navegador ao provedor. Com <c>link</c>, a volta liga o provedor à conta da sessão.</summary>
    private static async Task<IResult> StartExternal(
        string provider, string? returnUrl, bool? link, HttpContext context, AccountsOptions options, AccountService accounts, SignInManager<Account> signIn)
    {
        if (!ExternalProviders.Enabled(options).Contains(provider))
        {
            return Results.NotFound();
        }

        Account? account = null;
        if (link == true && (account = await accounts.GetAsync(context.User)) is null)
        {
            return ToError(StatusCodes.Status401Unauthorized, ApiErrorCodes.NotSignedIn);
        }

        AuthenticationProperties properties = signIn.ConfigureExternalAuthenticationProperties(
            provider, "/api/account/external/finish", account?.Id.ToString());
        properties.Items[ReturnUrlKey] = LocalPath(returnUrl);
        if (account is not null)
        {
            properties.Items[LinkKey] = "true";
        }

        return Results.Challenge(properties, [provider]);
    }

    private static async Task<IResult> FinishExternal(HttpContext context, AccountsOptions options, AccountService accounts, SignInManager<Account> signIn)
    {
        AuthenticateResult external = await context.AuthenticateAsync(IdentityConstants.ExternalScheme);
        bool link = external.Properties?.Items.ContainsKey(LinkKey) == true;
        Account? account = link ? await accounts.GetAsync(context.User) : null;

        // Com a conta, confere também que a volta é do pedido que ela fez.
        ExternalLoginInfo? info = link && account is null ? null : await signIn.GetExternalLoginInfoAsync(account?.Id.ToString());
        await context.SignOutAsync(IdentityConstants.ExternalScheme);
        if (info is null)
        {
            return Results.LocalRedirect(ExternalProviders.FailurePath);
        }

        AccountResult result = account is null
            ? await accounts.ExternalLoginAsync(info, SiteUrl(context, options))
            : await accounts.LinkAsync(account, info);
        if (result == AccountResult.Ok)
        {
            string? returnUrl = null;
            external.Properties?.Items.TryGetValue(ReturnUrlKey, out returnUrl);
            return Results.LocalRedirect(LocalPath(returnUrl));
        }

        string page = account is null ? AccountService.SignInPath : AccountPath;
        return Results.LocalRedirect($"{page}?error={ToCode(result)}");
    }

    private static async Task<IResult> GetDetails(HttpContext context, AccountService accounts) =>
        Results.Ok(await ToDetailsAsync(Current(context), accounts));

    private static async Task<IResult> Update(UpdateAccountRequest request, HttpContext context, AccountService accounts)
    {
        Account account = Current(context);
        AccountResult result = await accounts.UpdateDisplayNameAsync(account, request.DisplayName);
        return result == AccountResult.Ok ? Results.Ok(await ToDetailsAsync(account, accounts)) : ToError(result);
    }

    private static async Task<IResult> ChangePassword(ChangePasswordRequest request, HttpContext context, AccountService accounts) =>
        ToResult(await accounts.ChangePasswordAsync(Current(context), request.CurrentPassword, request.NewPassword));

    private static async Task<IResult> Unlink(string provider, HttpContext context, AccountService accounts) =>
        ToResult(await accounts.UnlinkAsync(Current(context), provider));

    private static async Task<IResult> Export(HttpContext context, AccountService accounts, SavedPlants plants, PlantSharing sharing, ClassDirectory classes, TimeProvider time)
    {
        Account account = Current(context);
        var (shared, sent, received) = await sharing.ExportAsync(account.Id, context.RequestAborted);
        var (joined, activityPlants) = await classes.ExportAsync(account.Id, context.RequestAborted);
        var export = new AccountExport(
            time.GetUtcNow(),
            await ToDetailsAsync(account, accounts),
            await plants.ExportAsync(account.Id, context.RequestAborted),
            shared,
            sent,
            received,
            joined,
            activityPlants);
        return Results.File(JsonSerializer.SerializeToUtf8Bytes(export, ExportJson), "application/json", "instrumenta-conta.json");
    }

    private static async Task<IResult> Delete(DeleteAccountRequest request, HttpContext context, AccountService accounts, SavedPlants plants)
    {
        Account account = Current(context);
        AccountResult result = await accounts.ConfirmDeletionAsync(account, request.Confirmation);
        if (result == AccountResult.Ok)
        {
            await plants.DeleteAccountAsync(account.Id, () => accounts.DeleteAsync(account));
        }

        return ToResult(result);
    }

    private static async Task<AccountDetails> ToDetailsAsync(Account account, AccountService accounts) => new(
        account.Id,
        account.Email!,
        account.DisplayName,
        account.CreatedUtc,
        account.PasswordHash is not null,
        await accounts.GetLoginsAsync(account));

    private static async ValueTask<object?> RequireDatabase(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        if (context.HttpContext.RequestServices.GetRequiredService<AccountsDatabase>().IsReady)
        {
            try
            {
                return await next(context);
            }
            catch (Exception ex) when (AccountsServices.IsDatabaseUnavailable(ex))
            {
                // Responde como indisponível, abaixo.
            }
        }

        return ToError(StatusCodes.Status503ServiceUnavailable, ApiErrorCodes.AccountsUnavailable);
    }

    private static async ValueTask<object?> RequireMail(EndpointFilterInvocationContext context, EndpointFilterDelegate next) =>
        context.HttpContext.RequestServices.GetRequiredService<AccountsOptions>().Mail.Enabled
            ? await next(context)
            : ToError(StatusCodes.Status503ServiceUnavailable, ApiErrorCodes.EmailUnavailable);

    /// <summary>Lê a conta do banco a cada pedido: uma conta excluída deixa de valer na hora, mesmo com o cookie.</summary>
    private static async ValueTask<object?> RequireAccount(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        HttpContext http = context.HttpContext;
        if (await http.RequestServices.GetRequiredService<AccountService>().GetAsync(http.User) is not { } account)
        {
            return ToError(StatusCodes.Status401Unauthorized, ApiErrorCodes.NotSignedIn);
        }

        http.Items[AccountKey] = account;
        return await next(context);
    }

    private static Account Current(HttpContext context) => (Account)context.Items[AccountKey]!;

    /// <summary>Endereço do site para os links dos e-mails.</summary>
    internal static string SiteUrl(HttpContext context, AccountsOptions options) =>
        string.IsNullOrWhiteSpace(options.PublicUrl)
            ? $"{context.Request.Scheme}://{context.Request.Host}"
            : options.PublicUrl.TrimEnd('/');

    /// <summary>Só caminhos deste site; qualquer outra coisa vira a página inicial.</summary>
    internal static string LocalPath(string? url) =>
        url is ['/', ..] && url is not ['/', '/' or '\\', ..] && !url.Any(char.IsControl) ? url : "/";

    private static IResult ToResult(AccountResult result) => result == AccountResult.Ok ? Results.NoContent() : ToError(result);

    private static IResult ToError(AccountResult result) => ToError(
        result switch
        {
            AccountResult.InvalidCredentials => StatusCodes.Status401Unauthorized,
            AccountResult.EmailNotConfirmed => StatusCodes.Status403Forbidden,
            AccountResult.TooManyAttempts => StatusCodes.Status429TooManyRequests,
            AccountResult.LastLogin => StatusCodes.Status409Conflict,
            _ => StatusCodes.Status400BadRequest,
        },
        ToCode(result));

    private static IResult ToError(int status, string code) => Results.Json(new ApiError(code), statusCode: status);

    private static string ToCode(AccountResult result) => result switch
    {
        AccountResult.InvalidEmail => ApiErrorCodes.InvalidEmail,
        AccountResult.InvalidDisplayName => ApiErrorCodes.InvalidDisplayName,
        AccountResult.WeakPassword => ApiErrorCodes.WeakPassword,
        AccountResult.InvalidCode => ApiErrorCodes.InvalidCode,
        AccountResult.InvalidCredentials => ApiErrorCodes.InvalidCredentials,
        AccountResult.EmailNotConfirmed => ApiErrorCodes.EmailNotConfirmed,
        AccountResult.TooManyAttempts => ApiErrorCodes.TooManyAttempts,
        AccountResult.WrongPassword => ApiErrorCodes.WrongPassword,
        AccountResult.WrongConfirmation => ApiErrorCodes.WrongConfirmation,
        AccountResult.ExternalEmailMissing => ApiErrorCodes.ExternalEmailMissing,
        AccountResult.ExternalEmailInUse => ApiErrorCodes.ExternalEmailInUse,
        AccountResult.ExternalLoginInUse => ApiErrorCodes.ExternalLoginInUse,
        AccountResult.LastLogin => ApiErrorCodes.LastLogin,
        _ => ApiErrorCodes.InvalidRequest,
    };
}
