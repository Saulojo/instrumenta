using System.Collections.Concurrent;
using System.Net.Http.Json;
using System.Text.RegularExpressions;
using Instrumenta.Accounts.Data;
using Instrumenta.Accounts.Mail;
using Instrumenta.Contracts;
using Microsoft.AspNetCore.Authentication.OAuth;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;

namespace Instrumenta.Accounts.Tests;

/// <summary>Relógio que os testes adiantam.</summary>
internal sealed class TestClock : TimeProvider
{
    private long _offsetTicks;

    public override DateTimeOffset GetUtcNow() => base.GetUtcNow() + TimeSpan.FromTicks(Interlocked.Read(ref _offsetTicks));

    public void Advance(TimeSpan time) => Interlocked.Add(ref _offsetTicks, time.Ticks);
}

/// <summary>Guarda os e-mails em vez de enviar.</summary>
internal sealed class CapturedMails : IMailTransport
{
    private readonly ConcurrentQueue<AccountMail> _mails = new();

    public IReadOnlyList<AccountMail> All => [.. _mails];

    public Task SendAsync(AccountMail mail, CancellationToken cancellationToken)
    {
        _mails.Enqueue(mail);
        return Task.CompletedTask;
    }

    /// <summary>Espera a mensagem de número <paramref name="count"/> (a partir de 1) desse tipo para esse endereço.</summary>
    public async Task<AccountMail> WaitAsync(AccountMailKind kind, string to, int count = 1)
    {
        for (int n = 0; n < 500; n++)
        {
            AccountMail[] found = [.. _mails.Where(m => m.Kind == kind && m.To == to)];
            if (found.Length >= count)
            {
                return found[count - 1];
            }

            await Task.Delay(10, TestContext.Current.CancellationToken);
        }

        throw new TimeoutException($"Nenhum e-mail {kind} (nº {count}) para {to}.");
    }
}

/// <summary>Servidor de teste com contas, num banco novo.</summary>
internal sealed partial class AccountsFactory : WebApplicationFactory<Program>
{
    public const string PublicUrl = "https://instrumenta.test";

    private readonly Dictionary<string, string> _settings;
    private readonly HttpMessageHandler? _providers;

    public AccountsFactory(string connectionString, HttpMessageHandler? providers = null, params (string Key, string Value)[] settings)
    {
        ConnectionString = connectionString;
        _providers = providers;
        _settings = new Dictionary<string, string>(StringComparer.Ordinal)
        {
            ["Accounts:ConnectionString"] = connectionString,
            ["Accounts:PublicUrl"] = PublicUrl,
            ["Accounts:KeysDirectory"] = Path.Combine(DataDirectory, "keys"),
            ["Accounts:Mail:PickupDirectory"] = Path.Combine(DataDirectory, "mail"),
            ["Simulation:Instances:RecordingDirectory"] = Path.Combine(DataDirectory, "recordings"),
            ["Simulation:Modbus:BindAddress"] = "127.0.0.1",
            ["Simulation:Modbus:PortRangeStart"] = "15600",
            ["Simulation:Modbus:PortRangeEnd"] = "15699",
        };
        foreach ((string key, string value) in settings)
        {
            _settings[key] = value;
        }
    }

    public string ConnectionString { get; }

    public string DataDirectory { get; } = Path.Combine(Path.GetTempPath(), "instrumenta-accounts-" + Guid.NewGuid().ToString("N"));

    public TestClock Clock { get; } = new();

    public CapturedMails Mails { get; } = new();

    /// <summary>Navegador novo (cookies próprios), por HTTPS como em produção, com o banco já pronto.</summary>
    public async Task<HttpClient> BrowserAsync()
    {
        await Services.GetRequiredService<AccountsDatabase>().WaitUntilReadyAsync(TestContext.Current.CancellationToken);
        return CreateClient(new WebApplicationFactoryClientOptions
        {
            BaseAddress = new Uri("https://localhost"),
            AllowAutoRedirect = false,
        });
    }

    /// <summary>Cadastra e confirma uma conta e devolve um navegador que já entrou nela.</summary>
    public async Task<HttpClient> SignedInAsync(string email, string password = "uma senha boa", string name = "Ana")
    {
        HttpClient browser = await BrowserAsync();
        (await browser.PostAsJsonAsync("/api/account/register", new RegisterRequest(email, name, password), Cancel)).EnsureSuccessStatusCode();
        (Guid id, string code) = ReadLink(await Mails.WaitAsync(AccountMailKind.ConfirmEmail, email));
        (await browser.PostAsJsonAsync("/api/account/confirm-email", new ConfirmEmailRequest(id, code), Cancel)).EnsureSuccessStatusCode();
        (await browser.PostAsJsonAsync("/api/account/login", new LoginRequest(email, password), Cancel)).EnsureSuccessStatusCode();
        return browser;
    }

    /// <summary>Conta e código do link de um e-mail.</summary>
    public static (Guid AccountId, string Code) ReadLink(AccountMail mail)
    {
        Match match = Link().Match(mail.Body);
        Assert.True(match.Success, mail.Body);
        return (Guid.Parse(match.Groups["id"].Value), match.Groups["code"].Value);
    }

    public static async Task<AccountSummary?> SessionAsync(HttpClient browser) =>
        (await browser.GetFromJsonAsync<SessionResponse>("/api/account/session", Cancel))!.Account;

    public static async Task<string> ErrorAsync(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<ApiError>(Cancel))!.Code;

    private static CancellationToken Cancel => TestContext.Current.CancellationToken;

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        foreach ((string key, string value) in _settings)
        {
            builder.UseSetting(key, value);
        }

        builder.ConfigureTestServices(services =>
        {
            services.AddSingleton<TimeProvider>(Clock);
            services.AddSingleton<IMailTransport>(Mails);
            if (_providers is not null)
            {
                services.ConfigureAll<OAuthOptions>(o => o.BackchannelHttpHandler = _providers);
            }
        });
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        if (disposing && Directory.Exists(DataDirectory))
        {
            Directory.Delete(DataDirectory, recursive: true);
        }
    }

    [GeneratedRegex(@"https://instrumenta\.test/account/[a-z-]+#id=(?<id>[0-9a-f-]{36})&code=(?<code>[\w-]+)")]
    private static partial Regex Link();
}
