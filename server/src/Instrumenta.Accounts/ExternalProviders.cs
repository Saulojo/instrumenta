using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.OAuth;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.DependencyInjection;

namespace Instrumenta.Accounts;

/// <summary>
/// Login social por OAuth 2.0 com PKCE (D13), com o handler genérico do ASP.NET Core. Cada provedor entrega quatro
/// dados: identificador, nome, e-mail e se o provedor garante que o e-mail é da pessoa.
/// </summary>
/// <remarks>
/// Fontes: Google, "Using OAuth 2.0 for Web Server Applications" e "OpenID Connect"; Microsoft identity platform,
/// "OAuth 2.0 authorization code flow" e Microsoft Graph <c>GET /me</c>; GitHub, "Authorizing OAuth apps" e
/// <c>GET /user/emails</c>.
/// </remarks>
public static class ExternalProviders
{
    public const string Google = "google";
    public const string Microsoft = "microsoft";
    public const string GitHub = "github";

    /// <summary>Claim presente só quando o provedor garante o e-mail.</summary>
    internal const string VerifiedEmailClaim = "instrumenta:verified-email";

    /// <summary>Página que recebe a pessoa quando o provedor devolve um erro ou ela desiste.</summary>
    public const string FailurePath = "/sign-in?error=external-login-failed";

    /// <summary>Provedores com identificador e segredo configurados, na ordem da tela.</summary>
    public static IReadOnlyList<string> Enabled(AccountsOptions options)
    {
        ArgumentNullException.ThrowIfNull(options);
        List<string> enabled = [];
        if (options.Google.Enabled)
        {
            enabled.Add(Google);
        }

        if (options.Microsoft.Enabled)
        {
            enabled.Add(Microsoft);
        }

        if (options.GitHub.Enabled)
        {
            enabled.Add(GitHub);
        }

        return enabled;
    }

    internal static void Add(AuthenticationBuilder builder, AccountsOptions options)
    {
        if (options.Google.Enabled)
        {
            Add(builder, Google, options.Google, o =>
            {
                o.AuthorizationEndpoint = "https://accounts.google.com/o/oauth2/v2/auth";
                o.TokenEndpoint = "https://oauth2.googleapis.com/token";
                o.UserInformationEndpoint = "https://openidconnect.googleapis.com/v1/userinfo";
                Scopes(o, "openid", "email", "profile");
            }, ReadGoogle);
        }

        if (options.Microsoft.Enabled)
        {
            Add(builder, Microsoft, options.Microsoft, o =>
            {
                o.AuthorizationEndpoint = "https://login.microsoftonline.com/common/oauth2/v2.0/authorize";
                o.TokenEndpoint = "https://login.microsoftonline.com/common/oauth2/v2.0/token";
                o.UserInformationEndpoint = "https://graph.microsoft.com/v1.0/me";
                Scopes(o, "https://graph.microsoft.com/user.read");
            }, ReadMicrosoft);
        }

        if (options.GitHub.Enabled)
        {
            Add(builder, GitHub, options.GitHub, o =>
            {
                o.AuthorizationEndpoint = "https://github.com/login/oauth/authorize";
                o.TokenEndpoint = "https://github.com/login/oauth/access_token";
                o.UserInformationEndpoint = "https://api.github.com/user";
                Scopes(o, "user:email");
            }, ReadGitHubAsync);
        }
    }

    private sealed record ExternalUser(string? Id, string? Name, string? Email, bool EmailVerified);

    private static void Add(
        AuthenticationBuilder builder,
        string provider,
        ExternalLoginOptions login,
        Action<OAuthOptions> endpoints,
        Func<OAuthCreatingTicketContext, JsonElement, Task<ExternalUser>> read) =>
        builder.AddOAuth(provider, provider, o =>
        {
            o.ClientId = login.ClientId;
            o.ClientSecret = login.ClientSecret;
            o.CallbackPath = $"/api/account/external/{provider}/callback";
            o.SignInScheme = IdentityConstants.ExternalScheme;
            o.UsePkce = true;
            endpoints(o);

            // A volta do provedor é uma navegação GET, em que o Lax basta; o padrão (None) exige HTTPS e falharia no
            // desenvolvimento.
            o.CorrelationCookie.SameSite = SameSiteMode.Lax;
            o.Events.OnCreatingTicket = async context =>
            {
                JsonElement json = await GetAsync(context, context.Options.UserInformationEndpoint);
                ExternalUser user = await read(context, json);
                AddClaim(context, ClaimTypes.NameIdentifier, user.Id);
                AddClaim(context, ClaimTypes.Name, user.Name);
                AddClaim(context, ClaimTypes.Email, user.Email);
                AddClaim(context, VerifiedEmailClaim, user.EmailVerified ? "true" : null);
            };
            o.Events.OnRemoteFailure = context =>
            {
                context.Response.Redirect(FailurePath);
                context.HandleResponse();
                return Task.CompletedTask;
            };
        });

    private static void Scopes(OAuthOptions options, params string[] scopes)
    {
        options.Scope.Clear();
        foreach (string scope in scopes)
        {
            options.Scope.Add(scope);
        }
    }

    private static Task<ExternalUser> ReadGoogle(OAuthCreatingTicketContext context, JsonElement json) => Task.FromResult(new ExternalUser(
        Text(json, "sub"),
        Text(json, "name"),
        Text(json, "email"),
        json.TryGetProperty("email_verified", out JsonElement verified) && verified.ValueKind == JsonValueKind.True));

    /// <summary>
    /// O e-mail do Microsoft Graph é preenchido pelo administrador de cada organização e não prova que a pessoa é dona
    /// do endereço; por isso, nunca vale como verificado e a conta nova passa pelo e-mail de confirmação.
    /// </summary>
    private static Task<ExternalUser> ReadMicrosoft(OAuthCreatingTicketContext context, JsonElement json) => Task.FromResult(new ExternalUser(
        Text(json, "id"),
        Text(json, "displayName"),
        Text(json, "mail") ?? Text(json, "userPrincipalName"),
        EmailVerified: false));

    /// <summary>O e-mail do perfil do GitHub é opcional; o principal e verificado vem de <c>/user/emails</c>.</summary>
    private static async Task<ExternalUser> ReadGitHubAsync(OAuthCreatingTicketContext context, JsonElement json)
    {
        JsonElement emails = await GetAsync(context, "https://api.github.com/user/emails");
        string? email = emails.EnumerateArray()
            .Where(e => e.GetProperty("primary").GetBoolean() && e.GetProperty("verified").GetBoolean())
            .Select(e => Text(e, "email"))
            .FirstOrDefault();
        return new ExternalUser(json.GetProperty("id").GetRawText(), Text(json, "name") ?? Text(json, "login"), email, email is not null);
    }

    private static async Task<JsonElement> GetAsync(OAuthCreatingTicketContext context, string url)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, url);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", context.AccessToken);
        request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
        request.Headers.UserAgent.Add(new ProductInfoHeaderValue("Instrumenta", "1")); // o GitHub recusa pedidos sem User-Agent
        using HttpResponseMessage response = await context.Backchannel.SendAsync(request, context.HttpContext.RequestAborted);
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<JsonElement>(context.HttpContext.RequestAborted);
    }

    private static string? Text(JsonElement json, string property) =>
        json.TryGetProperty(property, out JsonElement value) && value.ValueKind == JsonValueKind.String && value.GetString() is { Length: > 0 } text
            ? text
            : null;

    private static void AddClaim(OAuthCreatingTicketContext context, string type, string? value)
    {
        if (value is not null)
        {
            context.Identity!.AddClaim(new Claim(type, value, ClaimValueTypes.String, context.Options.ClaimsIssuer));
        }
    }
}
