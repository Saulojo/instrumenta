using System.Net;
using System.Net.Http.Json;
using System.Net.Sockets;
using Instrumenta.Accounts.Data;
using Instrumenta.Contracts;
using Instrumenta.Server;
using Instrumenta.Server.Tests;
using Instrumenta.Sessions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;

namespace Instrumenta.Accounts.Tests;

/// <summary>
/// Critérios 3, 4 e 6 da Etapa 10, pela API e com o banco: a planta salva hiberna e retoma o mesmo estado, volta à
/// mesma porta se estiver livre, é só do dono e some com a conta.
/// </summary>
public sealed class SavedPlantTests(PostgresServer postgres)
{
    private const string Email = "ana@exemplo.org";

    private static CancellationToken Cancel => TestContext.Current.CancellationToken;

    private static async Task<PlantSummary> CreateAsync(HttpClient browser, string name = "Bancada 3", bool record = false)
    {
        HttpResponseMessage response = await browser.PostAsJsonAsync("/api/plants", new PlantCreateRequest("caldeira", Record: record, Name: name), Cancel);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<PlantSummary>(Cancel))!;
    }

    private static async Task<PlantSummary> OpenAsync(HttpClient browser, Guid id, bool fromStart = false)
    {
        HttpResponseMessage response = await browser.PostAsJsonAsync($"/api/plants/{id}/open", new PlantOpenRequest(fromStart), Cancel);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<PlantSummary>(Cancel))!;
    }

    private static async Task<PlantSummary[]> ListAsync(HttpClient browser) => (await browser.GetFromJsonAsync<PlantSummary[]>("/api/plants", Cancel))!;

    private static async Task HibernateAsync(HttpClient browser, Guid id) =>
        Assert.Equal(HttpStatusCode.NoContent, (await browser.PostAsync($"/api/plants/{id}/hibernate", null, Cancel)).StatusCode);

    private static PlantInstance Instance(AccountsFactory factory, Guid id)
    {
        Assert.True(factory.Services.GetRequiredService<InstanceManager>().TryGet(id, out PlantInstance? plant));
        return plant;
    }

    private static async Task<SavedPlant> RowAsync(AccountsFactory factory, Guid id)
    {
        using IServiceScope scope = factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<AccountsDbContext>().Plants.AsNoTracking().SingleAsync(p => p.Id == id, Cancel);
    }

    private static async Task RunAsync(PlantInstance plant, long steps)
    {
        long target = plant.GetState().StepCount + steps;
        while (plant.GetState().StepCount < target)
        {
            await Task.Delay(10, Cancel);
        }
    }

    /// <summary>
    /// Cinco minutos sem ninguém: a planta sai da memória e, ao reabrir, volta com o mesmo hash que foi gravado, na
    /// mesma porta. Pausada, para o hash não andar entre abrir e conferir.
    /// </summary>
    [Fact]
    public async Task AfterFiveMinutesAlone_ThePlantHibernates_AndComesBackTheSame()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient browser = await factory.SignedInAsync(Email);
        PlantSummary created = await CreateAsync(browser);
        PlantInstance plant = Instance(factory, created.Id);
        Assert.True(plant.SetDisturbance("FV-103_command", 0.8));
        plant.UpdateSettings(new PlantSettingsUpdate(UnitId: 7));
        await RunAsync(plant, 60);
        plant.Pause();
        PlantState before = plant.GetState();
        PlantSavedState running = plant.CaptureState()!;

        InstanceManager manager = factory.Services.GetRequiredService<InstanceManager>();
        factory.Clock.Advance(TimeSpan.FromMinutes(4));
        manager.ExpireIdle();
        Assert.Equal(PlantStatuses.Paused, Assert.Single(await ListAsync(browser)).Status);
        factory.Clock.Advance(TimeSpan.FromMinutes(2));
        manager.ExpireIdle();
        PlantSummary hibernated = Assert.Single(await ListAsync(browser));
        Assert.Equal((PlantStatuses.Hibernated, created.ModbusPort, "Bancada 3"), (hibernated.Status, hibernated.ModbusPort, hibernated.Name));
        Assert.Equal(0, manager.Count);

        await factory.Services.GetRequiredService<SavedPlants>().CheckpointAsync(Cancel);
        SavedPlant row = await RowAsync(factory, created.Id);
        Assert.Equal(running.StateHash, row.StateHash);
        Assert.Equal(running.ToJson(), row.State);

        PlantSummary opened = await OpenAsync(browser, created.Id);
        PlantInstance again = Instance(factory, created.Id);
        Assert.NotSame(plant, again);
        Assert.Equal(row.StateHash, again.CaptureState()!.StateHash);
        Assert.Equal(before.StepCount, again.GetState().StepCount);
        Assert.Equal(before.Outputs, again.GetState().Outputs);
        Assert.Equal(7, again.Settings.UnitId);
        Assert.Equal(created.ModbusPort, opened.ModbusPort);
        Assert.Null(again.PreviousPort);
    }

    /// <summary>O servidor para (atualização da VM) e outro sobe com o mesmo banco: a planta e a sessão continuam.</summary>
    [Fact]
    public async Task StoppingTheServer_SavesThePlants()
    {
        string connection = postgres.NewDatabase();
        var first = new AccountsFactory(connection);
        HttpClient browser = await first.SignedInAsync(Email);
        PlantSummary created = await CreateAsync(browser, record: true);
        PlantInstance plant = Instance(first, created.Id);
        await RunAsync(plant, 40);
        plant.Pause();
        await first.StopAsync();
        string hash = plant.FinalState!.StateHash;

        await using var second = new AccountsFactory(connection) { DataDirectory = first.DataDirectory };
        HttpClient again = await second.BrowserAsync();
        await second.LogInAsync(again, Email);
        Assert.Equal(hash, (await RowAsync(second, created.Id)).StateHash);
        await using PlantSocketClient socket = await second.SocketAsync(again, created.Id); // conectar já retoma
        WelcomeMessage welcome = await socket.HelloAsync();
        Assert.True(welcome.Plant.Saved);
        Assert.Null(welcome.RemainingSeconds);
        Assert.Equal(hash, Instance(second, created.Id).CaptureState()!.StateHash);
        TrialSummary[] trials = (await again.GetFromJsonAsync<TrialSummary[]>($"/api/plants/{created.Id}/trials", Cancel))!;
        Assert.Equal(2, trials.Length);
        Assert.True(trials[0].StartSeconds >= 0.4);
    }

    /// <summary>Contra uma queda: com a planta rodando, o banco já tem uma cópia recente e retomável.</summary>
    [Fact]
    public async Task ARunningPlant_IsCopiedPeriodically()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase(), null, ("Plants:CheckpointInterval", "00:00:00.2"));
        HttpClient browser = await factory.SignedInAsync(Email);
        PlantSummary created = await CreateAsync(browser);
        string? first = (await RowAsync(factory, created.Id)).StateHash;
        string? later = first;
        for (int n = 0; n < 200 && (later is null || later == first); n++)
        {
            await Task.Delay(50, Cancel);
            later = (await RowAsync(factory, created.Id)).StateHash;
        }

        Assert.NotNull(later);
        Assert.NotEqual(first, later);
        PlantSavedState copy = PlantSavedState.FromJson((await RowAsync(factory, created.Id)).State!);
        Assert.Equal("caldeira", copy.ScenarioId);
    }

    /// <summary>Critério 4: com a porta ocupada, a planta volta em outra e a página é avisada.</summary>
    [Fact]
    public async Task ATakenPort_IsReplaced_AndTheOwnerIsTold()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient browser = await factory.SignedInAsync(Email);
        PlantSummary created = await CreateAsync(browser);
        await HibernateAsync(browser, created.Id);

        using var intruder = new TcpListener(IPAddress.Loopback, created.ModbusPort);
        intruder.Start();
        await using PlantSocketClient socket = await factory.SocketAsync(browser, created.Id);
        WelcomeMessage welcome = await socket.HelloAsync();
        Assert.NotEqual(created.ModbusPort, welcome.Plant.ModbusPort);
        Assert.Equal(created.ModbusPort, welcome.PreviousPort);
    }

    [Fact]
    public async Task OnlyTheOwner_SeesAndUsesASavedPlant()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient ana = await factory.SignedInAsync(Email);
        HttpClient bia = await factory.SignedInAsync("bia@exemplo.org");
        HttpClient visitor = await factory.BrowserAsync();
        PlantSummary running = await CreateAsync(ana);
        PlantSummary hibernated = await CreateAsync(ana, "Outra");
        await HibernateAsync(ana, hibernated.Id);

        foreach (HttpClient other in new[] { bia, visitor })
        {
            Assert.Empty(await ListAsync(other));
            foreach (Guid id in new[] { running.Id, hibernated.Id })
            {
                string url = $"/api/plants/{id}";
                HttpStatusCode expected = other == bia ? HttpStatusCode.NotFound : HttpStatusCode.Unauthorized;
                Assert.Equal(HttpStatusCode.NotFound, (await other.GetAsync(url, Cancel)).StatusCode);
                Assert.Equal(HttpStatusCode.NotFound, (await other.DeleteAsync(url, Cancel)).StatusCode);
                Assert.Equal(HttpStatusCode.NotFound, (await other.PostAsJsonAsync(url + "/open", new PlantOpenRequest(true), Cancel)).StatusCode);
                Assert.Equal(expected, (await other.PostAsync(url + "/hibernate", null, Cancel)).StatusCode);
                Assert.Equal(expected, (await other.PutAsJsonAsync(url, new PlantNameRequest("x"), Cancel)).StatusCode);
                Assert.Equal(expected, (await other.PostAsJsonAsync(url + "/duplicate", new PlantNameRequest("x"), Cancel)).StatusCode);
                Assert.Equal(expected, (await other.GetAsync(url + "/trials", Cancel)).StatusCode);
                Assert.Equal(expected, (await other.GetAsync($"{url}/trials/{Guid.NewGuid()}", Cancel)).StatusCode);

                await using PlantSocketClient socket = await factory.SocketAsync(other, id);
                await socket.SendAsync(new HelloMessage(PlantSocketProtocol.Version));
                Assert.Equal(new SocketErrorMessage(SocketErrorCodes.PlantNotFound, Fatal: true), await socket.ReceiveAsync());
            }
        }

        Assert.Equal(2, (await ListAsync(ana)).Length);
        Assert.Equal(PlantStatuses.Hibernated, (await ListAsync(ana)).Single(p => p.Id == hibernated.Id).Status);
    }

    [Fact]
    public async Task Rename_Duplicate_AndDelete()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient browser = await factory.SignedInAsync(Email);
        PlantSummary created = await CreateAsync(browser, record: true);
        PlantInstance plant = Instance(factory, created.Id);
        await RunAsync(plant, 40);
        plant.Pause();
        string url = $"/api/plants/{created.Id}";

        Assert.Equal(HttpStatusCode.NoContent, (await browser.PutAsJsonAsync(url, new PlantNameRequest(" Ensaio PID "), Cancel)).StatusCode);
        Assert.Equal("Ensaio PID", Assert.Single(await ListAsync(browser)).Name);
        foreach (string? bad in new[] { null, " ", new string('x', 81), "a\nb" })
        {
            Assert.Equal(ApiErrorCodes.InvalidPlantName, await AccountsFactory.ErrorAsync(await browser.PutAsJsonAsync(url, new PlantNameRequest(bad), Cancel)));
        }

        // A cópia nasce hibernada, com o estado do momento; mexer nela não muda a original.
        HttpResponseMessage duplicated = await browser.PostAsJsonAsync(url + "/duplicate", new PlantNameRequest("Cópia"), Cancel);
        PlantSummary copy = (await duplicated.Content.ReadFromJsonAsync<PlantSummary>(Cancel))!;
        Assert.Equal((PlantStatuses.Hibernated, "Cópia"), (copy.Status, copy.Name));
        await OpenAsync(browser, copy.Id);
        PlantInstance copied = Instance(factory, copy.Id);
        Assert.Equal(plant.CaptureState()!.StateHash, copied.CaptureState()!.StateHash);
        copied.Resume();
        await RunAsync(copied, 5);
        Assert.NotEqual(plant.CaptureState()!.StateHash, copied.CaptureState()!.StateHash);

        await browser.GetAsync(url + "/trials", Cancel);
        Assert.NotEmpty(Directory.GetFiles(factory.RecordingDirectory, $"{created.Id:N}*"));
        Assert.Equal(HttpStatusCode.NoContent, (await browser.DeleteAsync(url, Cancel)).StatusCode);
        Assert.Equal(copy.Id, Assert.Single(await ListAsync(browser)).Id);
        Assert.Empty(Directory.GetFiles(factory.RecordingDirectory, $"{created.Id:N}*"));
        Assert.Empty(await AccountApiTests.FindAsync(factory.ConnectionString, created.Id.ToString(), created.Id.ToString("N")));
        Assert.Equal(HttpStatusCode.NotFound, (await browser.PostAsJsonAsync(url + "/open", new PlantOpenRequest(), Cancel)).StatusCode);
    }

    [Fact]
    public async Task EachAccount_HasLimits()
    {
        await using var factory = new AccountsFactory(
            postgres.NewDatabase(), null, ("Plants:RunningPlantsPerAccount", "2"), ("Plants:SavedPlantsPerAccount", "3"));
        HttpClient browser = await factory.SignedInAsync(Email);
        PlantSummary first = await CreateAsync(browser);
        using IDisposable page = Instance(factory, first.Id).AttachClient();
        PlantSummary second = await CreateAsync(browser);
        IDisposable master = Instance(factory, second.Id).AttachMaster();
        HttpResponseMessage third = await browser.PostAsJsonAsync("/api/plants", new PlantCreateRequest("caldeira"), Cancel);
        Assert.Equal(HttpStatusCode.Conflict, third.StatusCode);
        Assert.Equal(ApiErrorCodes.AccountRunningLimit, await AccountsFactory.ErrorAsync(third));
        Assert.Equal(2, (await ListAsync(browser)).Length); // a recusada não deixa uma planta salva para trás

        // Sem ninguém numa delas, ela hiberna para dar lugar à nova, e depois volta no lugar da nova.
        master.Dispose();
        PlantSummary last = await CreateAsync(browser);
        PlantSummary[] plants = await ListAsync(browser);
        Assert.Equal(PlantStatuses.Running, plants.Single(p => p.Id == first.Id).Status);
        Assert.Equal(PlantStatuses.Hibernated, plants.Single(p => p.Id == second.Id).Status);
        await OpenAsync(browser, second.Id);
        Assert.Equal(PlantStatuses.Hibernated, (await ListAsync(browser)).Single(p => p.Id == last.Id).Status);
        HttpResponseMessage fourth = await browser.PostAsJsonAsync($"/api/plants/{first.Id}/duplicate", new PlantNameRequest("x"), Cancel);
        Assert.Equal(ApiErrorCodes.AccountPlantLimit, await AccountsFactory.ErrorAsync(fourth));
    }

    /// <summary>Um estado que não serve mais não é descartado em silêncio: só recomeça quando o dono pede.</summary>
    [Fact]
    public async Task AStateThatNoLongerFits_NeedsAnExplicitRestart()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient browser = await factory.SignedInAsync(Email);
        PlantSummary created = await CreateAsync(browser);
        await RunAsync(Instance(factory, created.Id), 30);
        await HibernateAsync(browser, created.Id);
        string broken = (await RowAsync(factory, created.Id)).State!.Replace("\"stateHash\":\"", "\"stateHash\":\"f", StringComparison.Ordinal);
        using (IServiceScope scope = factory.Services.CreateScope())
        {
            await scope.ServiceProvider.GetRequiredService<AccountsDbContext>().Plants.ExecuteUpdateAsync(s => s.SetProperty(p => p.State, broken), Cancel);
        }

        HttpResponseMessage open = await browser.PostAsJsonAsync($"/api/plants/{created.Id}/open", new PlantOpenRequest(), Cancel);
        Assert.Equal(HttpStatusCode.Conflict, open.StatusCode);
        Assert.Equal(ApiErrorCodes.PlantStateMismatch, await AccountsFactory.ErrorAsync(open));
        await using (PlantSocketClient socket = await factory.SocketAsync(browser, created.Id))
        {
            await socket.SendAsync(new HelloMessage(PlantSocketProtocol.Version));
            Assert.Equal(new SocketErrorMessage(SocketErrorCodes.PlantStateMismatch, Fatal: true), await socket.ReceiveAsync());
        }

        Assert.Equal(broken, (await RowAsync(factory, created.Id)).State);
        await OpenAsync(browser, created.Id, fromStart: true);
        Assert.True(Instance(factory, created.Id).GetState().StepCount < 30);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Trials_AreListedDownloadedAndLimited(bool compact)
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase(), null, [("Plants:TrialsPerPlant", "2"), .. AccountsFactory.Compacting(compact)]);
        HttpClient browser = await factory.SignedInAsync(Email);
        PlantSummary created = await CreateAsync(browser, record: true);
        string url = $"/api/plants/{created.Id}/trials";
        await RunAsync(Instance(factory, created.Id), 30);
        TrialSummary current = Assert.Single((await browser.GetFromJsonAsync<TrialSummary[]>(url, Cancel))!);
        Assert.Null(current.EndedUtc);
        Assert.True(current.DurationSeconds >= 0.3);

        factory.Clock.Advance(TimeSpan.FromSeconds(1));
        await HibernateAsync(browser, created.Id);
        for (int n = 0; n < 2; n++)
        {
            await OpenAsync(browser, created.Id);
            await RunAsync(Instance(factory, created.Id), 20);
            factory.Clock.Advance(TimeSpan.FromSeconds(1));
            await HibernateAsync(browser, created.Id);
        }

        if (compact)
        {
            await factory.WaitForCompactionAsync(created.Id);
        }

        TrialSummary[] kept = (await browser.GetFromJsonAsync<TrialSummary[]>(url, Cancel))!;
        Assert.Equal(2, kept.Length);
        Assert.DoesNotContain(kept, t => t.Id == current.Id);
        Assert.Equal(2, Directory.GetFiles(factory.RecordingDirectory).Length);
        Assert.Equal(HttpStatusCode.NotFound, (await browser.GetAsync($"{url}/{current.Id}", Cancel)).StatusCode);

        HttpResponseMessage download = await browser.GetAsync($"{url}/{kept[0].Id}", Cancel);
        Assert.Equal("text/csv", download.Content.Headers.ContentType?.MediaType);
        Assert.StartsWith("caldeira-", download.Content.Headers.ContentDisposition?.FileName, StringComparison.Ordinal);
        string csv = await download.Content.ReadAsStringAsync(Cancel);
        Assert.Equal(kept[0].SizeBytes, System.Text.Encoding.UTF8.GetByteCount(csv));
        Assert.Equal(kept[0].SizeBytes, download.Content.Headers.ContentLength);
        var copy = new StringWriter { NewLine = "\n" };
        Assert.True(factory.Services.GetRequiredService<InstanceManager>().Catalog.TryGet("caldeira", out ScenarioEntry? scenario));
        Sessions.Recording.Replayer.Replay(new StringReader(csv), scenario.Definition, copy);
        Assert.Equal(csv, copy.ToString()); // o ensaio de uma planta retomada se reproduz sozinho
    }

    /// <summary>Critério 6: excluir a conta tira do servidor as plantas, os estados e os arquivos de ensaio.</summary>
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task DeletingTheAccount_RemovesItsPlants_AndOnlyThem(bool compact)
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase(), null, AccountsFactory.Compacting(compact));
        HttpClient ana = await factory.SignedInAsync(Email, name: "Ana Souza");
        HttpClient bia = await factory.SignedInAsync("bia@exemplo.org");
        Guid account = (await AccountsFactory.SessionAsync(ana))!.Id;
        PlantSummary running = await CreateAsync(ana, "Planta da Ana", record: true);
        PlantSummary hibernated = await CreateAsync(ana, "Outra da Ana", record: true);
        PlantSummary kept = await CreateAsync(bia, "Planta da Bia", record: true);
        await RunAsync(Instance(factory, running.Id), 20);
        await HibernateAsync(ana, hibernated.Id);
        await factory.Services.GetRequiredService<SavedPlants>().CheckpointAsync(Cancel);
        if (compact)
        {
            await factory.WaitForCompactionAsync(hibernated.Id);
        }

        AccountExport export = (await ana.GetFromJsonAsync<AccountExport>("/api/account/export", Cancel))!;
        Assert.Equal(["Planta da Ana", "Outra da Ana"], export.Plants.Select(p => p.Name));
        Assert.All(export.Plants, p => Assert.NotNull(p.State));
        Assert.All(export.Plants, p => Assert.Single(p.Trials));

        HttpResponseMessage deleted = await ana.PostAsJsonAsync("/api/account/delete", new DeleteAccountRequest("uma senha boa"), Cancel);
        Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
        await factory.Services.GetRequiredService<SavedPlants>().CheckpointAsync(Cancel);

        string[] traces = [Email, "Ana Souza", "da Ana", .. new[] { account, running.Id, hibernated.Id }.SelectMany(id => new[] { id.ToString(), id.ToString("N") })];
        Assert.Empty(await AccountApiTests.FindAsync(factory.ConnectionString, traces));
        Assert.All(Directory.GetFiles(factory.RecordingDirectory), f => Assert.Contains(kept.Id.ToString("N"), f, StringComparison.Ordinal));
        Assert.Equal(kept.Id, Assert.Single(factory.Services.GetRequiredService<InstanceManager>().List()).Id);
        Assert.Equal(kept.Id, Assert.Single(await ListAsync(bia)).Id);
        Assert.Empty(await ListAsync(ana));
    }

    /// <summary>Hibernar com o banco fora do ar não perde o estado: ele vai para o banco quando voltar.</summary>
    [Fact]
    public async Task WithTheDatabaseDown_TheFinalStateWaits()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient browser = await factory.SignedInAsync(Email);
        PlantSummary created = await CreateAsync(browser);
        PlantInstance plant = Instance(factory, created.Id);
        await RunAsync(plant, 30);
        string database = new NpgsqlConnectionStringBuilder(factory.ConnectionString).Database!;
        await postgres.ExecuteAsync($"ALTER DATABASE {database} ALLOW_CONNECTIONS false");
        await postgres.ExecuteAsync($"SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '{database}'");

        factory.Services.GetRequiredService<InstanceManager>().End(created.Id, EndReason.Expired);
        HttpResponseMessage list = await browser.GetAsync("/api/plants", Cancel);
        Assert.Equal(HttpStatusCode.ServiceUnavailable, list.StatusCode);
        Assert.Equal(ApiErrorCodes.AccountsUnavailable, await AccountsFactory.ErrorAsync(list));
        await using (PlantSocketClient socket = await factory.SocketAsync(browser, created.Id))
        {
            await socket.SendAsync(new HelloMessage(PlantSocketProtocol.Version));
            Assert.Equal(new SocketErrorMessage(SocketErrorCodes.AccountsUnavailable, Fatal: true), await socket.ReceiveAsync());
        }

        await postgres.ExecuteAsync($"ALTER DATABASE {database} ALLOW_CONNECTIONS true");
        await factory.Services.GetRequiredService<SavedPlants>().CheckpointAsync(Cancel);
        Assert.Equal(plant.FinalState!.StateHash, (await RowAsync(factory, created.Id)).StateHash);
    }

    /// <summary>Abrir e hibernar sem parar nunca volta a um estado antigo.</summary>
    [Fact]
    public async Task OpeningRightAfterHibernating_NeverGoesBack()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient browser = await factory.SignedInAsync(Email);
        PlantSummary created = await CreateAsync(browser);
        InstanceManager manager = factory.Services.GetRequiredService<InstanceManager>();
        for (int n = 0; n < 25; n++)
        {
            PlantInstance plant = Instance(factory, created.Id);
            await RunAsync(plant, 3);
            Task ending = Task.Run(() => manager.End(created.Id), Cancel);
            while (manager.TryGet(created.Id, out _))
            {
                await Task.Yield();
            }

            await OpenAsync(browser, created.Id);
            await ending;
            Assert.True(Instance(factory, created.Id).GetState().StepCount >= plant.GetState().StepCount);
        }
    }

    /// <summary>Quem entra na conta assina as ações com o nome, e não com o IP; a planta de visitante não vira salva.</summary>
    [Fact]
    public async Task ActionsAreSignedWithTheAccountName_AndTheVisitorPlantStaysTemporary()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient browser = await factory.BrowserAsync();
        PlantSummary temporary = await CreateAsync(browser);
        Assert.False(temporary.Saved);
        await factory.SignedInAsync(Email, name: "Ana Souza");
        await factory.LogInAsync(browser, Email);

        PlantSummary saved = await CreateAsync(browser);
        Assert.Equal([false, true], (await ListAsync(browser)).Select(p => p.Saved));
        Assert.Equal(ApiErrorCodes.PlantNotSaved, await AccountsFactory.ErrorAsync(await browser.PostAsync($"/api/plants/{temporary.Id}/hibernate", null, Cancel)));

        await using PlantSocketClient socket = await factory.SocketAsync(browser, saved.Id);
        await socket.HelloAsync();
        await socket.SendAsync(new PauseCommand());
        LogMessage log = await socket.NextAsync<LogMessage>(m => m.Entries.Any(e => e.Kind == PlantEventKinds.Paused));
        Assert.Contains(log.Entries.Single(e => e.Kind == PlantEventKinds.Paused).Arguments, a => a.Value == "Ana Souza");
    }
}
