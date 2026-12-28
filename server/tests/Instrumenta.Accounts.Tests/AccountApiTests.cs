using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Instrumenta.Accounts.Data;
using Instrumenta.Accounts.Mail;
using Instrumenta.Contracts;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;

namespace Instrumenta.Accounts.Tests;

/// <summary>Critério 1 da Etapa 10: cadastro, verificação, login, logout e recuperação; e a manutenção da conta.</summary>
public sealed class AccountApiTests(PostgresServer postgres)
{
    private const string Email = "ana@exemplo.org";
    private const string Password = "uma senha boa";

    private static CancellationToken Cancel => TestContext.Current.CancellationToken;

    [Fact]
    public async Task SignUp_Confirm_LogIn_LogOut_AndRecoverThePassword()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient browser = await factory.BrowserAsync();

        HttpResponseMessage registered = await browser.PostAsJsonAsync("/api/account/register", new RegisterRequest(Email, " Ana ", Password), Cancel);
        Assert.Equal(HttpStatusCode.Accepted, registered.StatusCode);

        // Sem confirmar, a senha certa não entra.
        HttpResponseMessage early = await browser.PostAsJsonAsync("/api/account/login", new LoginRequest(Email, Password), Cancel);
        Assert.Equal(HttpStatusCode.Forbidden, early.StatusCode);
        Assert.Equal(ApiErrorCodes.EmailNotConfirmed, await AccountsFactory.ErrorAsync(early));

        (Guid id, string code) = AccountsFactory.ReadLink(await factory.Mails.WaitAsync(AccountMailKind.ConfirmEmail, Email));
        HttpResponseMessage wrong = await browser.PostAsJsonAsync("/api/account/confirm-email", new ConfirmEmailRequest(id, code[..^4] + "AAAA"), Cancel);
        Assert.Equal(ApiErrorCodes.InvalidCode, await AccountsFactory.ErrorAsync(wrong));
        HttpResponseMessage confirmed = await browser.PostAsJsonAsync("/api/account/confirm-email", new ConfirmEmailRequest(id, code), Cancel);
        Assert.Equal(HttpStatusCode.NoContent, confirmed.StatusCode);
        Assert.Null(await AccountsFactory.SessionAsync(browser)); // confirmar não entra: o link pode abrir em outro aparelho

        HttpResponseMessage login = await browser.PostAsJsonAsync("/api/account/login", new LoginRequest("ANA@exemplo.org", Password), Cancel);
        Assert.Equal(HttpStatusCode.NoContent, login.StatusCode);
        string cookie = Assert.Single(login.Headers.GetValues("Set-Cookie"));
        Assert.StartsWith("instrumenta.session=", cookie, StringComparison.Ordinal);
        Assert.Contains("httponly", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("secure", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("samesite=lax", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("expires", cookie, StringComparison.OrdinalIgnoreCase); // some ao fechar o navegador

        Assert.Equal(new AccountSummary(id, Email, "Ana"), await AccountsFactory.SessionAsync(browser));

        Assert.Equal(HttpStatusCode.NoContent, (await browser.PostAsync("/api/account/logout", null, Cancel)).StatusCode);
        Assert.Null(await AccountsFactory.SessionAsync(browser));
        Assert.Equal(HttpStatusCode.Unauthorized, (await browser.GetAsync("/api/account", Cancel)).StatusCode);

        // Recuperação.
        Assert.Equal(HttpStatusCode.Accepted, (await browser.PostAsJsonAsync("/api/account/forgot-password", new EmailRequest(Email), Cancel)).StatusCode);
        (Guid resetId, string resetCode) = AccountsFactory.ReadLink(await factory.Mails.WaitAsync(AccountMailKind.ResetPassword, Email));
        var weak = new ResetPasswordRequest(resetId, resetCode, "curta");
        Assert.Equal(ApiErrorCodes.WeakPassword, await AccountsFactory.ErrorAsync(await browser.PostAsJsonAsync("/api/account/reset-password", weak, Cancel)));
        var reset = new ResetPasswordRequest(resetId, resetCode, "outra senha boa");
        Assert.Equal(HttpStatusCode.NoContent, (await browser.PostAsJsonAsync("/api/account/reset-password", reset, Cancel)).StatusCode);
        Assert.Equal(ApiErrorCodes.InvalidCode, await AccountsFactory.ErrorAsync(await browser.PostAsJsonAsync("/api/account/reset-password", reset, Cancel)));

        Assert.Equal(HttpStatusCode.Unauthorized, (await browser.PostAsJsonAsync("/api/account/login", new LoginRequest(Email, Password), Cancel)).StatusCode);
        HttpResponseMessage remembered = await browser.PostAsJsonAsync("/api/account/login", new LoginRequest(Email, "outra senha boa", Remember: true), Cancel);
        Assert.Equal(HttpStatusCode.NoContent, remembered.StatusCode);
        Assert.Contains("expires", Assert.Single(remembered.Headers.GetValues("Set-Cookie")), StringComparison.OrdinalIgnoreCase);
    }

    [Theory]
    [InlineData("sem-arroba", "Ana", Password, ApiErrorCodes.InvalidEmail)]
    [InlineData("ana@localhost", "Ana", Password, ApiErrorCodes.InvalidEmail)]
    [InlineData("Ana <ana@exemplo.org>", "Ana", Password, ApiErrorCodes.InvalidEmail)]
    [InlineData("ana@exemplo.org, bia@exemplo.org", "Ana", Password, ApiErrorCodes.InvalidEmail)]
    [InlineData(null, "Ana", Password, ApiErrorCodes.InvalidEmail)]
    [InlineData(Email, "  ", Password, ApiErrorCodes.InvalidDisplayName)]
    [InlineData(Email, "Ana\nBcc: x", Password, ApiErrorCodes.InvalidDisplayName)]
    [InlineData(Email, "Ana", "nove9nove", ApiErrorCodes.WeakPassword)]
    [InlineData(Email, "Ana", "aaaaaaaaaaaaaaa", ApiErrorCodes.WeakPassword)]
    [InlineData(Email, "Ana", Email, ApiErrorCodes.WeakPassword)]
    [InlineData(Email, "Ana", null, ApiErrorCodes.WeakPassword)]
    public async Task InvalidSignUps_AreRefusedWithACode(string? email, string? name, string? password, string code)
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient browser = await factory.BrowserAsync();
        HttpResponseMessage response = await browser.PostAsJsonAsync("/api/account/register", new RegisterRequest(email, name, password), Cancel);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(code, await AccountsFactory.ErrorAsync(response));
    }

    /// <summary>As respostas não dizem se um e-mail tem conta; o dono do e-mail é avisado por ele.</summary>
    [Fact]
    public async Task AnswersDoNotReveal_WhoHasAnAccount()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        await factory.SignedInAsync(Email);
        HttpClient stranger = await factory.BrowserAsync();

        HttpResponseMessage again = await stranger.PostAsJsonAsync("/api/account/register", new RegisterRequest(Email, "Intruso", "senha do intruso"), Cancel);
        Assert.Equal(HttpStatusCode.Accepted, again.StatusCode);
        AccountMail warning = await factory.Mails.WaitAsync(AccountMailKind.AlreadyRegistered, Email);
        Assert.DoesNotContain("Intruso", warning.Body, StringComparison.Ordinal);

        foreach (string path in new[] { "forgot-password", "resend-confirmation" })
        {
            Assert.Equal(HttpStatusCode.Accepted, (await stranger.PostAsJsonAsync($"/api/account/{path}", new EmailRequest("ninguem@exemplo.org"), Cancel)).StatusCode);
        }

        HttpResponseMessage unknown = await stranger.PostAsJsonAsync("/api/account/login", new LoginRequest("ninguem@exemplo.org", Password), Cancel);
        HttpResponseMessage known = await stranger.PostAsJsonAsync("/api/account/login", new LoginRequest(Email, "senha do intruso"), Cancel);
        Assert.Equal(HttpStatusCode.Unauthorized, unknown.StatusCode);
        Assert.Equal(unknown.StatusCode, known.StatusCode);
        Assert.Equal(await unknown.Content.ReadAsStringAsync(Cancel), await known.Content.ReadAsStringAsync(Cancel));
        Assert.DoesNotContain(factory.Mails.All, m => m.To == "ninguem@exemplo.org");
    }

    /// <summary>Quem cadastra o e-mail de outra pessoa não fica com a conta quando a dona se cadastra.</summary>
    [Fact]
    public async Task AnUnconfirmedSignUp_IsReplacedByTheNextOne()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient browser = await factory.BrowserAsync();
        await browser.PostAsJsonAsync("/api/account/register", new RegisterRequest(Email, "Intruso", "senha do intruso"), Cancel);
        (Guid id, string oldCode) = AccountsFactory.ReadLink(await factory.Mails.WaitAsync(AccountMailKind.ConfirmEmail, Email));
        await browser.PostAsJsonAsync("/api/account/register", new RegisterRequest(Email, "Ana", Password), Cancel);
        (Guid sameId, string code) = AccountsFactory.ReadLink(await factory.Mails.WaitAsync(AccountMailKind.ConfirmEmail, Email, count: 2));

        Assert.Equal(id, sameId);
        Assert.Equal(HttpStatusCode.BadRequest, (await browser.PostAsJsonAsync("/api/account/confirm-email", new ConfirmEmailRequest(id, oldCode), Cancel)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await browser.PostAsJsonAsync("/api/account/confirm-email", new ConfirmEmailRequest(id, code), Cancel)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await browser.PostAsJsonAsync("/api/account/login", new LoginRequest(Email, "senha do intruso"), Cancel)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await browser.PostAsJsonAsync("/api/account/login", new LoginRequest(Email, Password), Cancel)).StatusCode);
        Assert.Equal("Ana", (await AccountsFactory.SessionAsync(browser))!.DisplayName);
    }

    [Fact]
    public async Task SimultaneousSignUps_CreateOneAccount()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient browser = await factory.BrowserAsync();
        HttpResponseMessage[] responses = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ =>
            browser.PostAsJsonAsync("/api/account/register", new RegisterRequest(Email, "Ana", Password), Cancel)));

        Assert.All(responses, r => Assert.Equal(HttpStatusCode.Accepted, r.StatusCode));
        using IServiceScope scope = factory.Services.CreateScope();
        Assert.Equal(1, await scope.ServiceProvider.GetRequiredService<AccountsDbContext>().Users.CountAsync(Cancel));
    }

    /// <summary>Senhas erradas: a recusa vale igual para e-mails com e sem conta, e passa com o tempo.</summary>
    [Fact]
    public async Task TooManyWrongPasswords_AreRefusedForAWhile()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        await factory.SignedInAsync(Email);
        HttpClient browser = await factory.BrowserAsync();
        foreach (string email in new[] { Email, "ninguem@exemplo.org" })
        {
            for (int n = 0; n < 5; n++)
            {
                Assert.Equal(HttpStatusCode.Unauthorized, (await browser.PostAsJsonAsync("/api/account/login", new LoginRequest(email, "senha errada"), Cancel)).StatusCode);
            }

            HttpResponseMessage blocked = await browser.PostAsJsonAsync("/api/account/login", new LoginRequest(email, Password), Cancel);
            Assert.Equal(HttpStatusCode.TooManyRequests, blocked.StatusCode);
            Assert.Equal(ApiErrorCodes.TooManyAttempts, await AccountsFactory.ErrorAsync(blocked));
        }

        factory.Clock.Advance(TimeSpan.FromMinutes(6));
        Assert.Equal(HttpStatusCode.NoContent, (await browser.PostAsJsonAsync("/api/account/login", new LoginRequest(Email, Password), Cancel)).StatusCode);
    }

    [Fact]
    public async Task RequestsAreLimitedByAddress()
    {
        await using var factory = new AccountsFactory(
            postgres.NewDatabase(), null, ("Accounts:Limits:AttemptsPerMinute", "3"), ("Accounts:Limits:MailRequestsPerHour", "2"));
        HttpClient browser = await factory.BrowserAsync();

        for (int n = 0; n < 3; n++)
        {
            Assert.Equal(HttpStatusCode.Unauthorized, (await browser.PostAsJsonAsync("/api/account/login", new LoginRequest($"a{n}@exemplo.org", "x"), Cancel)).StatusCode);
        }

        HttpResponseMessage limited = await browser.PostAsJsonAsync("/api/account/login", new LoginRequest("b@exemplo.org", "x"), Cancel);
        Assert.Equal(HttpStatusCode.TooManyRequests, limited.StatusCode);
        Assert.Equal(ApiErrorCodes.TooManyAttempts, await AccountsFactory.ErrorAsync(limited));

        for (int n = 0; n < 2; n++)
        {
            Assert.Equal(HttpStatusCode.Accepted, (await browser.PostAsJsonAsync("/api/account/forgot-password", new EmailRequest($"a{n}@exemplo.org"), Cancel)).StatusCode);
        }

        Assert.Equal(HttpStatusCode.TooManyRequests, (await browser.PostAsJsonAsync("/api/account/forgot-password", new EmailRequest("c@exemplo.org"), Cancel)).StatusCode);
    }

    [Fact]
    public async Task ChangingThePassword_KeepsThisSession_AndEndsTheOthers()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient here = await factory.SignedInAsync(Email);
        HttpClient elsewhere = await factory.BrowserAsync();
        await elsewhere.PostAsJsonAsync("/api/account/login", new LoginRequest(Email, Password, Remember: true), Cancel);
        Assert.NotNull(await AccountsFactory.SessionAsync(elsewhere));

        HttpResponseMessage wrong = await here.PostAsJsonAsync("/api/account/change-password", new ChangePasswordRequest("errada", "outra senha boa"), Cancel);
        Assert.Equal(ApiErrorCodes.WrongPassword, await AccountsFactory.ErrorAsync(wrong));
        Assert.Equal(HttpStatusCode.NoContent, (await here.PostAsJsonAsync("/api/account/change-password", new ChangePasswordRequest(Password, "outra senha boa"), Cancel)).StatusCode);

        factory.Clock.Advance(TimeSpan.FromMinutes(2));
        Assert.NotNull(await AccountsFactory.SessionAsync(here));
        Assert.Null(await AccountsFactory.SessionAsync(elsewhere));
    }

    [Fact]
    public async Task TheAccountPage_RenamesAndExports()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient browser = await factory.SignedInAsync(Email);

        AccountDetails renamed = (await (await browser.PutAsJsonAsync("/api/account", new UpdateAccountRequest("Ana Souza"), Cancel)).Content.ReadFromJsonAsync<AccountDetails>(Cancel))!;
        Assert.Equal("Ana Souza", renamed.DisplayName);
        Assert.True(renamed.HasPassword);
        Assert.Empty(renamed.Logins);
        Assert.Equal(ApiErrorCodes.InvalidDisplayName, await AccountsFactory.ErrorAsync(await browser.PutAsJsonAsync("/api/account", new UpdateAccountRequest(new string('a', 61)), Cancel)));

        HttpResponseMessage export = await browser.GetAsync("/api/account/export", Cancel);
        Assert.Equal("instrumenta-conta.json", export.Content.Headers.ContentDisposition?.FileName);
        using JsonDocument json = JsonDocument.Parse(await export.Content.ReadAsStringAsync(Cancel));
        Assert.Equal(Email, json.RootElement.GetProperty("account").GetProperty("email").GetString());
    }

    /// <summary>Critério 6 (dados pessoais): depois da exclusão, o banco não guarda nada da conta.</summary>
    [Fact]
    public async Task DeletingTheAccount_LeavesNothingInTheDatabase()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        await factory.SignedInAsync("bia@exemplo.org", name: "Bia");
        HttpClient browser = await factory.SignedInAsync(Email, name: "Ana Souza");
        Guid id = (await AccountsFactory.SessionAsync(browser))!.Id;
        Assert.NotEmpty(await FindAsync(factory.ConnectionString, Email, "Ana Souza", id.ToString()));

        HttpResponseMessage wrong = await browser.PostAsJsonAsync("/api/account/delete", new DeleteAccountRequest("errada"), Cancel);
        Assert.Equal(ApiErrorCodes.WrongPassword, await AccountsFactory.ErrorAsync(wrong));
        Assert.Equal(HttpStatusCode.NoContent, (await browser.PostAsJsonAsync("/api/account/delete", new DeleteAccountRequest(Password), Cancel)).StatusCode);

        Assert.Empty(await FindAsync(factory.ConnectionString, Email, "Ana Souza", id.ToString()));
        Assert.NotEmpty(await FindAsync(factory.ConnectionString, "bia@exemplo.org"));
        Assert.Null(await AccountsFactory.SessionAsync(browser));
        Assert.Equal(HttpStatusCode.Unauthorized, (await browser.PostAsJsonAsync("/api/account/login", new LoginRequest(Email, Password), Cancel)).StatusCode);
    }

    [Fact]
    public async Task AccountsNeverConfirmed_AreDeletedAfterAWeek()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        await factory.SignedInAsync(Email);
        HttpClient browser = await factory.BrowserAsync();
        await browser.PostAsJsonAsync("/api/account/register", new RegisterRequest("bia@exemplo.org", "Bia", Password), Cancel);
        var cleanup = factory.Services.GetRequiredService<UnconfirmedCleanup>();

        Assert.Equal(0, await cleanup.RunAsync(Cancel));
        factory.Clock.Advance(TimeSpan.FromDays(8));
        Assert.Equal(1, await cleanup.RunAsync(Cancel));
        Assert.Empty(await FindAsync(factory.ConnectionString, "bia@exemplo.org"));
        Assert.NotEmpty(await FindAsync(factory.ConnectionString, Email));
    }

    /// <summary>Outro site não age com a sessão de quem o visita, nem abre o WebSocket de uma planta.</summary>
    [Fact]
    public async Task RequestsFromAnotherSite_AreRefused()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient browser = await factory.SignedInAsync(Email);

        foreach ((string origin, HttpStatusCode expected) in new[]
        {
            ("https://outro.site", HttpStatusCode.Forbidden),
            ("null", HttpStatusCode.Forbidden),
            ("https://localhost:8443", HttpStatusCode.Forbidden),
            ("https://localhost", HttpStatusCode.NoContent),
        })
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, "/api/account/logout");
            request.Headers.Add("Origin", origin);
            Assert.Equal(expected, (await browser.SendAsync(request, Cancel)).StatusCode);
        }

        var sockets = factory.Server.CreateWebSocketClient();
        sockets.ConfigureRequest = r => r.Headers.Origin = "https://outro.site";
        var refused = await Assert.ThrowsAsync<InvalidOperationException>(() =>
            sockets.ConnectAsync(new Uri($"wss://localhost/api/plants/{Guid.NewGuid()}/ws"), Cancel));
        Assert.Contains("403", refused.Message, StringComparison.Ordinal);
    }

    /// <summary>Banco fora do ar: as contas ficam indisponíveis, o resto segue, e a sessão volta com o banco.</summary>
    [Fact]
    public async Task WithTheDatabaseDown_VisitorsStillWork_AndSessionsComeBack()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient browser = await factory.SignedInAsync(Email);
        string database = new NpgsqlConnectionStringBuilder(factory.ConnectionString).Database!;

        await postgres.ExecuteAsync($"ALTER DATABASE {database} ALLOW_CONNECTIONS false");
        await postgres.ExecuteAsync($"SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '{database}'");
        factory.Clock.Advance(TimeSpan.FromMinutes(2)); // força a conferência da sessão no banco

        SessionResponse session = (await browser.GetFromJsonAsync<SessionResponse>("/api/account/session", Cancel))!;
        Assert.Equal(AccountsStatuses.Unavailable, session.Accounts);
        HttpResponseMessage login = await browser.PostAsJsonAsync("/api/account/login", new LoginRequest(Email, Password), Cancel);
        Assert.Equal(HttpStatusCode.ServiceUnavailable, login.StatusCode);
        Assert.Equal(ApiErrorCodes.AccountsUnavailable, await AccountsFactory.ErrorAsync(login));
        Assert.Equal(HttpStatusCode.OK, (await browser.GetAsync("/api/scenarios", Cancel)).StatusCode);

        await postgres.ExecuteAsync($"ALTER DATABASE {database} ALLOW_CONNECTIONS true");
        Assert.Equal(Email, (await AccountsFactory.SessionAsync(browser))!.Email);
    }

    /// <summary>
    /// O PostgreSQL reiniciou (atualização da VM): as conexões guardadas morreram, e nem o primeiro pedido pode falhar.
    /// </summary>
    [Fact]
    public async Task AfterTheDatabaseRestarts_TheFirstRequestAlreadyWorks()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        await factory.SignedInAsync(Email);
        HttpClient other = await factory.BrowserAsync();
        string database = new NpgsqlConnectionStringBuilder(factory.ConnectionString).Database!;

        await postgres.ExecuteAsync($"SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '{database}'");

        HttpResponseMessage login = await other.PostAsJsonAsync("/api/account/login", new LoginRequest(Email, Password), Cancel);
        Assert.Equal(HttpStatusCode.NoContent, login.StatusCode);
    }

    /// <summary>Quem não entrou também precisa saber que as contas estão fora do ar, antes de preencher o formulário.</summary>
    [Fact]
    public async Task WithTheDatabaseDown_AVisitorsSessionSaysSo()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient visitor = await factory.BrowserAsync();
        string database = new NpgsqlConnectionStringBuilder(factory.ConnectionString).Database!;

        await postgres.ExecuteAsync($"ALTER DATABASE {database} ALLOW_CONNECTIONS false");
        await postgres.ExecuteAsync($"SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '{database}'");
        SessionResponse down = (await visitor.GetFromJsonAsync<SessionResponse>("/api/account/session", Cancel))!;
        Assert.Equal(AccountsStatuses.Unavailable, down.Accounts);

        await postgres.ExecuteAsync($"ALTER DATABASE {database} ALLOW_CONNECTIONS true");
        SessionResponse up = (await visitor.GetFromJsonAsync<SessionResponse>("/api/account/session", Cancel))!;
        Assert.Equal(AccountsStatuses.Enabled, up.Accounts);
    }

    /// <summary>As migrações versionadas (RNF09) acompanham o modelo.</summary>
    [Fact]
    public async Task TheMigrations_MatchTheModel()
    {
        await using var factory = new AccountsFactory(postgres.MissingDatabase());
        await factory.BrowserAsync();
        using IServiceScope scope = factory.Services.CreateScope();
        AccountsDbContext database = scope.ServiceProvider.GetRequiredService<AccountsDbContext>();

        Assert.False(database.Database.HasPendingModelChanges());
        Assert.Empty(await database.Database.GetPendingMigrationsAsync(Cancel));
    }

    /// <summary>Procura textos em todas as colunas de todas as tabelas do banco.</summary>
    internal static async Task<List<string>> FindAsync(string connectionString, params string[] texts)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync(Cancel);
        List<string> tables = [];
        await using (var command = new NpgsqlCommand("SELECT tablename FROM pg_tables WHERE schemaname = 'public'", connection))
        await using (NpgsqlDataReader reader = await command.ExecuteReaderAsync(Cancel))
        {
            while (await reader.ReadAsync(Cancel))
            {
                tables.Add(reader.GetString(0));
            }
        }

        List<string> found = [];
        foreach (string table in tables)
        {
            foreach (string text in texts)
            {
                await using var search = new NpgsqlCommand($"SELECT count(*) FROM \"{table}\" t WHERE strpos(lower(t::text), lower($1)) > 0", connection);
                search.Parameters.AddWithValue(text);
                if ((long)(await search.ExecuteScalarAsync(Cancel))! > 0)
                {
                    found.Add($"{table}: {text}");
                }
            }
        }

        return found;
    }
}
