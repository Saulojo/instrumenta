using System.Net;
using System.Net.Http.Json;
using Instrumenta.Contracts;
using Instrumenta.Sessions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;

namespace Instrumenta.Server.Tests;

/// <summary>Critério 5 da Etapa 10: a planta de visitante é só dele, não é salva e expira.</summary>
public sealed class VisitorTests : IDisposable
{
    private readonly string _recordings = Path.Combine(Path.GetTempPath(), "instrumenta-visitor-" + Guid.NewGuid().ToString("N"));
    private readonly Clock _clock = new();
    private readonly WebApplicationFactory<Program> _factory;

    public VisitorTests() => _factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
    {
        builder.UseSetting("Simulation:Instances:RecordingDirectory", _recordings);
        builder.UseSetting("Plants:VisitorPlantsPerAddress", "3");
        builder.ConfigureTestServices(services => services.AddSingleton<TimeProvider>(_clock));
    });

    private static CancellationToken Cancel => TestContext.Current.CancellationToken;

    public void Dispose()
    {
        _factory.Dispose();
        if (Directory.Exists(_recordings))
        {
            Directory.Delete(_recordings, recursive: true);
        }
    }

    private sealed class Clock : TimeProvider
    {
        private long _offset;

        public override DateTimeOffset GetUtcNow() => base.GetUtcNow() + TimeSpan.FromTicks(Interlocked.Read(ref _offset));

        public void Advance(TimeSpan time) => Interlocked.Add(ref _offset, time.Ticks);
    }

    private static async Task<(PlantSummary Plant, string Cookie)> CreateAsync(HttpClient browser)
    {
        HttpResponseMessage response = await browser.PostAsJsonAsync("/api/plants", new PlantCreateRequest("caldeira", Record: true, Name: "Minha"), Cancel);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        string cookie = Assert.Single(response.Headers.GetValues("Set-Cookie"));
        Assert.Contains("httponly", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("samesite=lax", cookie, StringComparison.OrdinalIgnoreCase);
        return ((await response.Content.ReadFromJsonAsync<PlantSummary>(Cancel))!, cookie.Split(';')[0]);
    }

    private static async Task<string> ErrorAsync(HttpResponseMessage response) => (await response.Content.ReadFromJsonAsync<ApiError>(Cancel))!.Code;

    [Fact]
    public async Task AnotherBrowser_CannotSeeOrUseThePlant()
    {
        using HttpClient owner = _factory.CreateClient();
        using HttpClient stranger = _factory.CreateClient();
        (PlantSummary plant, string cookie) = await CreateAsync(owner);
        (_, string strangerCookie) = await CreateAsync(stranger);

        Assert.Equal(plant.Id, Assert.Single((await owner.GetFromJsonAsync<PlantSummary[]>("/api/plants", Cancel))!).Id);
        Assert.DoesNotContain((await stranger.GetFromJsonAsync<PlantSummary[]>("/api/plants", Cancel))!, p => p.Id == plant.Id);

        string url = $"/api/plants/{plant.Id}";
        foreach ((HttpMethod method, string path) in new[]
        {
            (HttpMethod.Get, ""), (HttpMethod.Delete, ""), (HttpMethod.Get, "/recording"), (HttpMethod.Get, "/io-map"), (HttpMethod.Get, "/io-map.csv"),
            (HttpMethod.Get, "/modbus"), (HttpMethod.Get, "/modbus/writes"), (HttpMethod.Delete, "/modbus/masters/1.1.1.1"),
            (HttpMethod.Post, $"/modbus/pairing/{Guid.NewGuid()}/accept"), (HttpMethod.Post, $"/modbus/pairing/{Guid.NewGuid()}/refuse"),
        })
        {
            using var request = new HttpRequestMessage(method, url + path);
            HttpResponseMessage response = await stranger.SendAsync(request, Cancel);
            Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
            Assert.Equal(ApiErrorCodes.PlantNotFound, await ErrorAsync(response));
        }

        Assert.Equal(HttpStatusCode.NotFound, (await stranger.PutAsJsonAsync(url + "/modbus/unit-id", new UnitIdRequest(9), Cancel)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.PostAsJsonAsync(url + "/modbus/masters", new MasterAuthorizeRequest("1.1.1.1"), Cancel)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.PostAsJsonAsync(url + "/open", new PlantOpenRequest(), Cancel)).StatusCode);

        await using (PlantSocketClient refused = await PlantSocketClient.ConnectAsync(_factory, plant.Id, strangerCookie))
        {
            await refused.SendAsync(new HelloMessage(PlantSocketProtocol.Version));
            Assert.Equal(new SocketErrorMessage(SocketErrorCodes.PlantNotFound, Fatal: true), await refused.ReceiveAsync());
        }

        await using PlantSocketClient socket = await PlantSocketClient.ConnectAsync(_factory, plant.Id, cookie);
        WelcomeMessage welcome = await socket.HelloAsync();
        Assert.False(welcome.Plant.Saved);
        Assert.InRange(welcome.RemainingSeconds!.Value, 3590, 3600);
    }

    [Fact]
    public async Task AVisitorPlant_CannotBeSaved()
    {
        using HttpClient visitor = _factory.CreateClient();
        (PlantSummary plant, _) = await CreateAsync(visitor);
        Assert.Null(plant.Name);
        Assert.False(plant.Saved);

        string url = $"/api/plants/{plant.Id}";
        foreach (HttpResponseMessage response in new[]
        {
            await visitor.PostAsync(url + "/hibernate", null, Cancel),
            await visitor.PutAsJsonAsync(url, new PlantNameRequest("Minha"), Cancel),
            await visitor.PostAsJsonAsync(url + "/duplicate", new PlantNameRequest("Outra"), Cancel),
            await visitor.GetAsync(url + "/trials", Cancel),
        })
        {
            Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
            Assert.Equal(ApiErrorCodes.PlantNotSaved, await ErrorAsync(response));
        }

        // Encerrada, não volta, e a gravação não fica no servidor.
        Assert.Single(Directory.GetFiles(_recordings));
        Assert.Equal(HttpStatusCode.NoContent, (await visitor.DeleteAsync(url, Cancel)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await visitor.PostAsJsonAsync(url + "/open", new PlantOpenRequest(), Cancel)).StatusCode);
        Assert.Empty(Directory.GetFiles(_recordings));
    }

    [Fact]
    public async Task OnePlantPerBrowser_AndALimitPerAddress()
    {
        using HttpClient first = _factory.CreateClient();
        (PlantSummary plant, _) = await CreateAsync(first);
        HttpResponseMessage second = await first.PostAsJsonAsync("/api/plants", new PlantCreateRequest("caldeira"), Cancel);
        Assert.Equal(HttpStatusCode.Conflict, second.StatusCode);
        Assert.Equal(ApiErrorCodes.VisitorPlantLimit, await ErrorAsync(second));

        await CreateAsync(_factory.CreateClient());
        await CreateAsync(_factory.CreateClient());
        HttpResponseMessage fourth = await _factory.CreateClient().PostAsJsonAsync("/api/plants", new PlantCreateRequest("caldeira"), Cancel);
        Assert.Equal(HttpStatusCode.TooManyRequests, fourth.StatusCode);
        Assert.Equal(ApiErrorCodes.VisitorAddressLimit, await ErrorAsync(fourth));

        await first.DeleteAsync($"/api/plants/{plant.Id}", Cancel);
        await CreateAsync(first);
    }

    [Fact]
    public async Task ThePlantEndsAfter60Minutes_EvenWithThePageOpen()
    {
        using HttpClient visitor = _factory.CreateClient();
        (PlantSummary plant, string cookie) = await CreateAsync(visitor);
        InstanceManager manager = _factory.Services.GetRequiredService<InstanceManager>();
        await using PlantSocketClient socket = await PlantSocketClient.ConnectAsync(_factory, plant.Id, cookie);
        await socket.HelloAsync();
        await socket.NextStateAsync();

        _clock.Advance(TimeSpan.FromMinutes(59));
        manager.ExpireIdle();
        Assert.Equal(HttpStatusCode.OK, (await visitor.GetAsync($"/api/plants/{plant.Id}", Cancel)).StatusCode);

        _clock.Advance(TimeSpan.FromMinutes(1));
        manager.ExpireIdle();
        SocketErrorMessage error = await socket.NextAsync<SocketErrorMessage>();
        Assert.Equal(new SocketErrorMessage(SocketErrorCodes.VisitorTimeOver, Fatal: true), error);
        Assert.Equal(HttpStatusCode.NotFound, (await visitor.GetAsync($"/api/plants/{plant.Id}", Cancel)).StatusCode);
    }
}
