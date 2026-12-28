using System.Collections.Concurrent;
using System.Globalization;
using System.Net.Http.Json;
using System.Text.RegularExpressions;
using Instrumenta.Accounts.Data;
using Instrumenta.Accounts.Mail;
using Instrumenta.Contracts;
using Instrumenta.Server.Tests;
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

    /// <summary>Portas Modbus por servidor de teste: mais que as plantas que um teste abre ao mesmo tempo.</summary>
    private const int PortsPerFactory = 20;

    /// <summary>Primeira porta do próximo servidor. Fora das faixas dos outros projetos de teste.</summary>
    private static int s_nextPort = 17000 - PortsPerFactory;

    private readonly Dictionary<string, string> _settings;
    private readonly HttpMessageHandler? _providers;
    private readonly ConcurrentDictionary<HttpClient, string> _cookies = new();
    private bool _keepData;

    public AccountsFactory(string connectionString, HttpMessageHandler? providers = null, params (string Key, string Value)[] settings)
    {
        ConnectionString = connectionString;
        _providers = providers;

        // Uma faixa por servidor: os testes rodam ao mesmo tempo, e um não pode tomar a porta que o outro acabou de liberar.
        int firstPort = Interlocked.Add(ref s_nextPort, PortsPerFactory);
        _settings = new Dictionary<string, string>(StringComparer.Ordinal)
        {
            ["Accounts:ConnectionString"] = connectionString,
            ["Accounts:PublicUrl"] = PublicUrl,
            ["Simulation:Modbus:BindAddress"] = "127.0.0.1",
            ["Simulation:Modbus:PortRangeStart"] = firstPort.ToString(CultureInfo.InvariantCulture),
            ["Simulation:Modbus:PortRangeEnd"] = (firstPort + PortsPerFactory - 1).ToString(CultureInfo.InvariantCulture),
        };
        foreach ((string key, string value) in settings)
        {
            _settings[key] = value;
        }
    }

    public string ConnectionString { get; }

    public string DataDirectory { get; init; } = Path.Combine(Path.GetTempPath(), "instrumenta-accounts-" + Guid.NewGuid().ToString("N"));

    public string RecordingDirectory => Path.Combine(DataDirectory, "recordings");

    /// <summary>Configuração para compactar cada ensaio assim que ele termina, em vez de esperar 2 minutos ao subir (D99).</summary>
    public static (string Key, string Value)[] Compacting(bool compact) => compact
        ? [("Simulation:Instances:RecordingCompaction:StartDelay", "00:00:00"), ("Simulation:Instances:RecordingCompaction:MaxCpuFraction", "1")]
        : [];

    /// <summary>Espera os ensaios terminados de uma planta, ou de todas, serem compactados.</summary>
    public async Task WaitForCompactionAsync(Guid? plant = null, int running = 0)
    {
        string prefix = plant?.ToString("N") ?? "";
        for (int n = 0; n < 1000; n++)
        {
            string[] files = Directory.GetFiles(RecordingDirectory, prefix + "*");
            if (files.Length > 0 && files.Count(f => !f.EndsWith(".csv.gz", StringComparison.Ordinal)) == running)
            {
                return;
            }

            await Task.Delay(10, Cancel);
        }

        throw new TimeoutException("Os ensaios não foram compactados: " + string.Join(", ", Directory.GetFiles(RecordingDirectory).Select(Path.GetFileName)));
    }

    /// <summary>
    /// Confere que não resta arquivo de ensaio de uma planta, ou de nenhuma. Espera um pouco: a compactação que a exclusão
    /// interrompe ainda apaga o temporário dela, instantes depois da resposta.
    /// </summary>
    public async Task AssertNoTrialsAsync(Guid? plant = null, Guid? except = null)
    {
        string[] left = [];
        for (int n = 0; n < 500; n++)
        {
            left = [.. Directory.GetFiles(RecordingDirectory, (plant?.ToString("N") ?? "") + "*")
                .Where(f => except is not { } kept || !f.Contains(kept.ToString("N"), StringComparison.Ordinal))];
            if (left.Length == 0)
            {
                return;
            }

            await Task.Delay(10, Cancel);
        }

        Assert.Empty(left);
    }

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
        await LogInAsync(browser, email, password);
        return browser;
    }

    /// <summary>Entra e guarda o cookie, que o cliente de WebSocket não compartilha com o HTTP.</summary>
    public async Task LogInAsync(HttpClient browser, string email, string password = "uma senha boa")
    {
        HttpResponseMessage login = await browser.PostAsJsonAsync("/api/account/login", new LoginRequest(email, password), Cancel);
        login.EnsureSuccessStatusCode();
        _cookies[browser] = login.Headers.GetValues("Set-Cookie").Single().Split(';')[0];
    }

    /// <summary>Abre o WebSocket de uma planta com a sessão de um navegador.</summary>
    public Task<PlantSocketClient> SocketAsync(HttpClient browser, Guid plantId) =>
        PlantSocketClient.ConnectAsync(this, plantId, _cookies.GetValueOrDefault(browser, "sem=sessao"));

    /// <summary>Abre outro WebSocket do servidor com a sessão de um navegador.</summary>
    public Task<System.Net.WebSockets.WebSocket> WebSocketAsync(HttpClient browser, string path)
    {
        Microsoft.AspNetCore.TestHost.WebSocketClient client = Server.CreateWebSocketClient();
        client.ConfigureRequest = request => request.Headers.Cookie = _cookies[browser];
        return client.ConnectAsync(new Uri(Server.BaseAddress, path.TrimStart('/')), Cancel);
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

        builder.UseSetting("Accounts:KeysDirectory", Path.Combine(DataDirectory, "keys"));
        builder.UseSetting("Accounts:Mail:PickupDirectory", Path.Combine(DataDirectory, "mail"));
        builder.UseSetting("Simulation:Instances:RecordingDirectory", RecordingDirectory);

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

    /// <summary>Para o servidor e deixa os arquivos, para outro continuar com o mesmo banco e as mesmas pastas.</summary>
    public async Task StopAsync()
    {
        _keepData = true;
        await DisposeAsync();
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        if (disposing && !_keepData && Directory.Exists(DataDirectory))
        {
            Directory.Delete(DataDirectory, recursive: true);
        }
    }

    [GeneratedRegex(@"https://instrumenta\.test/account/[a-z-]+#id=(?<id>[0-9a-f-]{36})&code=(?<code>[\w-]+)")]
    private static partial Regex Link();
}
