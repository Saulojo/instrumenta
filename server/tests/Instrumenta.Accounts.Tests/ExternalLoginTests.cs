using System.Net;
using System.Net.Http.Json;
using System.Web;
using Instrumenta.Accounts.Mail;
using Instrumenta.Contracts;

namespace Instrumenta.Accounts.Tests;

/// <summary>
/// Login social com os provedores simulados: o servidor faz os pedidos de verdade (código, token, perfil), e um
/// handler responde no lugar do Google, da Microsoft e do GitHub.
/// </summary>
public sealed class ExternalLoginTests(PostgresServer postgres)
{
    private const string Email = "ana@exemplo.org";

    private static readonly (string, string)[] AllProviders =
    [
        ("Accounts:Google:ClientId", "g-id"), ("Accounts:Google:ClientSecret", "g-secret"),
        ("Accounts:Microsoft:ClientId", "m-id"), ("Accounts:Microsoft:ClientSecret", "m-secret"),
        ("Accounts:GitHub:ClientId", "h-id"), ("Accounts:GitHub:ClientSecret", "h-secret"),
    ];

    private static CancellationToken Cancel => TestContext.Current.CancellationToken;

    /// <summary>Respostas dos provedores.</summary>
    private sealed class FakeProviders : HttpMessageHandler
    {
        public string Id { get; set; } = "1001";

        public string Email { get; set; } = ExternalLoginTests.Email;

        public bool Verified { get; set; } = true;

        public List<string> Requests { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            string url = request.RequestUri!.GetLeftPart(UriPartial.Path);
            string body = request.Content is null ? "" : await request.Content.ReadAsStringAsync(cancellationToken);
            Requests.Add($"{url} {body}");
            string verified = Verified ? "true" : "false";
            string? json = url switch
            {
                "https://oauth2.googleapis.com/token"
                    or "https://login.microsoftonline.com/common/oauth2/v2.0/token"
                    or "https://github.com/login/oauth/access_token" => """{"access_token":"token","token_type":"bearer"}""",
                "https://openidconnect.googleapis.com/v1/userinfo" =>
                    $$"""{"sub":"{{Id}}","name":"Ana Souza","email":"{{Email}}","email_verified":{{verified}}}""",
                "https://graph.microsoft.com/v1.0/me" =>
                    $$"""{"id":"{{Id}}","displayName":"Ana Souza","mail":"{{Email}}","userPrincipalName":"ana@tenant.test"}""",
                "https://api.github.com/user" => $$"""{"id":{{Id}},"login":"ana","name":null,"email":null}""",
                "https://api.github.com/user/emails" =>
                    $$"""[{"email":"velho@exemplo.org","primary":false,"verified":true},{"email":"{{Email}}","primary":true,"verified":{{verified}}}]""",
                _ => null,
            };
            return json is null
                ? new HttpResponseMessage(HttpStatusCode.NotFound)
                : new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(json, System.Text.Encoding.UTF8, "application/json") };
        }
    }

    private AccountsFactory Factory(FakeProviders providers) => new(postgres.NewDatabase(), providers, AllProviders);

    /// <summary>Faz o caminho todo do navegador e devolve para onde o site o mandou no fim.</summary>
    private static async Task<string> GoAsync(HttpClient browser, string provider, string query = "?returnUrl=/plants", string callback = "code=abc")
    {
        HttpResponseMessage start = await browser.PostAsync($"/api/account/external/{provider}{query}", null, Cancel);
        Assert.Equal(HttpStatusCode.Redirect, start.StatusCode);
        string state = HttpUtility.ParseQueryString(start.Headers.Location!.Query)["state"]!;

        HttpResponseMessage back = await browser.GetAsync($"/api/account/external/{provider}/callback?{callback}&state={Uri.EscapeDataString(state)}", Cancel);
        Assert.Equal(HttpStatusCode.Redirect, back.StatusCode);
        string location = back.Headers.Location!.OriginalString;
        if (location != "/api/account/external/finish")
        {
            return location;
        }

        HttpResponseMessage finish = await browser.GetAsync(location, Cancel);
        Assert.Equal(HttpStatusCode.Redirect, finish.StatusCode);
        return finish.Headers.Location!.OriginalString;
    }

    [Theory]
    [InlineData("github", "https://github.com/login/oauth/authorize", "h-id", "ana")]
    [InlineData("google", "https://accounts.google.com/o/oauth2/v2/auth", "g-id", "Ana Souza")]
    public async Task AProviderThatVerifiesTheEmail_CreatesAConfirmedAccount(string provider, string authorize, string clientId, string name)
    {
        var providers = new FakeProviders();
        await using AccountsFactory factory = Factory(providers);
        HttpClient browser = await factory.BrowserAsync();

        HttpResponseMessage start = await browser.PostAsync($"/api/account/external/{provider}", null, Cancel);
        Uri location = start.Headers.Location!;
        Assert.Equal(authorize, location.GetLeftPart(UriPartial.Path));
        var query = HttpUtility.ParseQueryString(location.Query);
        Assert.Equal(clientId, query["client_id"]);
        Assert.Equal("S256", query["code_challenge_method"]);
        Assert.Equal($"https://localhost/api/account/external/{provider}/callback", query["redirect_uri"]);

        Assert.Equal("/plants", await GoAsync(browser, provider));
        AccountSummary account = (await AccountsFactory.SessionAsync(browser))!;
        Assert.Equal((Email, name), (account.Email, account.DisplayName));
        Assert.Contains(providers.Requests, r => r.Contains("code_verifier=", StringComparison.Ordinal));

        AccountDetails details = (await browser.GetFromJsonAsync<AccountDetails>("/api/account", Cancel))!;
        Assert.False(details.HasPassword);
        Assert.Equal([provider], details.Logins);

        // Na segunda vez, entra na mesma conta, mesmo com outro e-mail no provedor.
        providers.Email = "novo@exemplo.org";
        HttpClient another = await factory.BrowserAsync();
        await GoAsync(another, provider);
        Assert.Equal(account.Id, (await AccountsFactory.SessionAsync(another))!.Id);

        // O único jeito de entrar não pode ser desligado; a exclusão pede o e-mail.
        HttpResponseMessage unlink = await browser.DeleteAsync($"/api/account/logins/{provider}", Cancel);
        Assert.Equal(ApiErrorCodes.LastLogin, await AccountsFactory.ErrorAsync(unlink));
        HttpResponseMessage wrong = await browser.PostAsJsonAsync("/api/account/delete", new DeleteAccountRequest("sim"), Cancel);
        Assert.Equal(ApiErrorCodes.WrongConfirmation, await AccountsFactory.ErrorAsync(wrong));
        Assert.Equal(HttpStatusCode.NoContent, (await browser.PostAsJsonAsync("/api/account/delete", new DeleteAccountRequest(Email), Cancel)).StatusCode);
        Assert.Empty(await AccountApiTests.FindAsync(factory.ConnectionString, Email, account.Id.ToString()));
    }

    [Fact]
    public async Task AVerifiedEmail_EntersTheExistingAccount()
    {
        await using AccountsFactory factory = Factory(new FakeProviders());
        HttpClient owner = await factory.SignedInAsync(Email);
        HttpClient browser = await factory.BrowserAsync();

        Assert.Equal("/plants", await GoAsync(browser, "google"));
        Assert.Equal(await AccountsFactory.SessionAsync(owner), await AccountsFactory.SessionAsync(browser));
    }

    /// <summary>Um cadastro nunca confirmado, feito por outra pessoa, não deixa a senha dela na conta da dona.</summary>
    [Fact]
    public async Task AVerifiedEmail_TakesOverAnUnconfirmedSignUp()
    {
        await using AccountsFactory factory = Factory(new FakeProviders());
        HttpClient intruder = await factory.BrowserAsync();
        await intruder.PostAsJsonAsync("/api/account/register", new RegisterRequest(Email, "Intruso", "senha do intruso"), Cancel);
        (Guid id, string code) = AccountsFactory.ReadLink(await factory.Mails.WaitAsync(AccountMailKind.ConfirmEmail, Email));

        HttpClient owner = await factory.BrowserAsync();
        Assert.Equal("/plants", await GoAsync(owner, "google"));
        Assert.Equal("Ana Souza", (await AccountsFactory.SessionAsync(owner))!.DisplayName);
        Assert.Equal(HttpStatusCode.BadRequest, (await intruder.PostAsJsonAsync("/api/account/confirm-email", new ConfirmEmailRequest(id, code), Cancel)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await intruder.PostAsJsonAsync("/api/account/login", new LoginRequest(Email, "senha do intruso"), Cancel)).StatusCode);
    }

    /// <summary>A Microsoft não garante o e-mail: a conta nova espera a confirmação, e uma existente não é aberta.</summary>
    [Fact]
    public async Task AnUnverifiedEmail_NeedsConfirmation_AndNeverOpensAnExistingAccount()
    {
        var providers = new FakeProviders();
        await using AccountsFactory factory = Factory(providers);
        HttpClient browser = await factory.BrowserAsync();

        Assert.Equal("/sign-in?error=email-not-confirmed", await GoAsync(browser, "microsoft"));
        Assert.Null(await AccountsFactory.SessionAsync(browser));
        (Guid id, string code) = AccountsFactory.ReadLink(await factory.Mails.WaitAsync(AccountMailKind.ConfirmEmail, Email));
        await browser.PostAsJsonAsync("/api/account/confirm-email", new ConfirmEmailRequest(id, code), Cancel);
        Assert.Equal("/plants", await GoAsync(browser, "microsoft"));
        Assert.Equal(id, (await AccountsFactory.SessionAsync(browser))!.Id);

        providers.Id = "2002"; // outra pessoa, que diz ter o mesmo e-mail
        HttpClient stranger = await factory.BrowserAsync();
        Assert.Equal("/sign-in?error=external-email-in-use", await GoAsync(stranger, "microsoft"));
        Assert.Null(await AccountsFactory.SessionAsync(stranger));

        providers.Verified = false;
        Assert.Equal("/sign-in?error=external-email-missing", await GoAsync(stranger, "github"));
        Assert.Equal("/sign-in?error=external-email-in-use", await GoAsync(stranger, "google"));
        Assert.Null(await AccountsFactory.SessionAsync(stranger));
    }

    [Fact]
    public async Task ALogin_CanBeLinkedAndUnlinked()
    {
        var providers = new FakeProviders { Email = "outro@exemplo.org" };
        await using AccountsFactory factory = Factory(providers);
        HttpClient ana = await factory.SignedInAsync(Email);
        HttpClient bia = await factory.SignedInAsync("bia@exemplo.org");

        Assert.Equal("/account", await GoAsync(ana, "microsoft", "?link=true&returnUrl=/account"));
        Assert.Equal(["microsoft"], (await ana.GetFromJsonAsync<AccountDetails>("/api/account", Cancel))!.Logins);
        Assert.Equal("/account?error=external-login-in-use", await GoAsync(bia, "microsoft", "?link=true"));

        Assert.Equal(HttpStatusCode.NoContent, (await ana.DeleteAsync("/api/account/logins/microsoft", Cancel)).StatusCode);
        Assert.Empty((await ana.GetFromJsonAsync<AccountDetails>("/api/account", Cancel))!.Logins);

        HttpClient visitor = await factory.BrowserAsync();
        Assert.Equal(HttpStatusCode.Unauthorized, (await visitor.PostAsync("/api/account/external/microsoft?link=true", null, Cancel)).StatusCode);
    }

    [Fact]
    public async Task GivingUp_OrAForgedReturn_GoesBackToTheSignInPage()
    {
        await using AccountsFactory factory = Factory(new FakeProviders());
        HttpClient browser = await factory.BrowserAsync();

        Assert.Equal(ExternalProviders.FailurePath, await GoAsync(browser, "github", callback: "error=access_denied"));
        HttpResponseMessage forged = await browser.GetAsync("/api/account/external/github/callback?code=abc&state=forjado", Cancel);
        Assert.Equal(ExternalProviders.FailurePath, forged.Headers.Location!.OriginalString);
        HttpResponseMessage direct = await browser.GetAsync("/api/account/external/finish", Cancel);
        Assert.Equal(ExternalProviders.FailurePath, direct.Headers.Location!.OriginalString);

        // A volta nunca leva a outro site.
        foreach (string url in new[] { "https://outro.site", "//outro.site", "/\\outro.site" })
        {
            Assert.Equal("/", await GoAsync(browser, "github", "?returnUrl=" + Uri.EscapeDataString(url)));
        }
    }

    [Fact]
    public async Task OnlyConfiguredProviders_AreOffered()
    {
        await using var factory = new AccountsFactory(
            postgres.NewDatabase(), null, ("Accounts:GitHub:ClientId", "id"), ("Accounts:GitHub:ClientSecret", "s"), ("Accounts:Google:ClientId", "sem segredo"));
        HttpClient browser = await factory.BrowserAsync();

        Assert.Equal(["github"], (await browser.GetFromJsonAsync<SessionResponse>("/api/account/session", Cancel))!.Providers);
        Assert.Equal(HttpStatusCode.NotFound, (await browser.PostAsync("/api/account/external/google", null, Cancel)).StatusCode);
    }
}
