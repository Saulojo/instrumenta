using System.Diagnostics;
using System.Net;
using System.Net.Http.Json;
using System.Reflection;
using System.Text;
using System.Text.Json.Serialization;
using Instrumenta.Contracts;
using Instrumenta.Modbus.Tests;
using Instrumenta.Server;
using Instrumenta.Server.Tests;
using Instrumenta.Sessions;
using Microsoft.Extensions.DependencyInjection;

namespace Instrumenta.Accounts.Tests;

/// <summary>
/// Critérios 3 a 6 da Etapa 11, com duas contas na mesma planta: autor e conflito das escritas, um mestre por vez, log
/// de todas as ações com CSV e presença.
/// </summary>
public sealed class CollaborationTests(PostgresServer postgres, ITestOutputHelper output)
{
    private static CancellationToken Cancel => TestContext.Current.CancellationToken;

    /// <summary>Uma planta da Ana aberta também pela Bia, as duas com a página conectada.</summary>
    private async Task<Shared> ShareAsync()
    {
        var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient ana = await factory.SignedInAsync("ana@exemplo.org", name: "Ana");
        HttpClient bia = await factory.SignedInAsync("bia@exemplo.org", name: "=Bia, a \"dupla\""); // um nome difícil para o CSV
        HttpResponseMessage created = await ana.PostAsJsonAsync("/api/plants", new PlantCreateRequest("caldeira", Name: "Bancada 3"), Cancel);
        PlantSummary plant = (await created.Content.ReadFromJsonAsync<PlantSummary>(Cancel))!;
        HttpResponseMessage code = await ana.PostAsJsonAsync($"/api/plants/{plant.Id}/codes", new CreateCodeRequest(true, InviteValidities.Day), Cancel);
        await bia.PostAsJsonAsync("/api/invites/redeem", new RedeemCodeRequest((await code.Content.ReadFromJsonAsync<PlantInviteInfo>(Cancel))!.Code), Cancel);
        Assert.True(factory.Services.GetRequiredService<InstanceManager>().TryGet(plant.Id, out PlantInstance? instance));
        return new Shared(factory, ana, bia, plant, instance);
    }

    private sealed record Shared(AccountsFactory Factory, HttpClient Ana, HttpClient Bia, PlantSummary Plant, PlantInstance Instance) : IAsyncDisposable
    {
        public string Url => $"/api/plants/{Plant.Id}";

        public async Task<PlantSocketClient> PageAsync(HttpClient browser)
        {
            PlantSocketClient page = await Factory.SocketAsync(browser, Plant.Id);
            await page.HelloAsync();
            return page;
        }

        public Task<RawModbusClient> MasterAsync(string address) =>
            RawModbusClient.ConnectAsync(new IPEndPoint(IPAddress.Loopback, Plant.ModbusPort), IPAddress.Parse(address));

        public ValueTask DisposeAsync() => Factory.DisposeAsync();
    }

    /// <summary>Critério 3.</summary>
    [Fact]
    public async Task TwoMasters_AreNamedOnEachWrite_AndTheConflictReachesBothPages()
    {
        await using Shared shared = await ShareAsync();
        await using PlantSocketClient ana = await shared.PageAsync(shared.Ana);
        await using PlantSocketClient bia = await shared.PageAsync(shared.Bia);
        Assert.Empty((await ana.NextAsync<ConflictsMessage>()).Conflicts);
        shared.Instance.Modbus.Pairing.Authorize(IPAddress.Parse("127.0.0.1"));
        shared.Instance.Modbus.Pairing.Authorize(IPAddress.Parse("127.0.0.2"));
        using RawModbusClient one = await shared.MasterAsync("127.0.0.1");
        using RawModbusClient two = await shared.MasterAsync("127.0.0.2");

        // Malhas divididas: cada um na sua válvula, e os dois com heartbeat. Nenhum aviso.
        for (int n = 0; n < 5; n++)
        {
            await one.RequestAsync(1, 0x06, 0x00, 0x00, 0x10, 0x00); // FV-101
            await two.RequestAsync(1, 0x06, 0x00, 0x01, 0x20, 0x00); // FV-102
            await one.RequestAsync(1, 0x06, 0x00, 0x0A, 0x00, (byte)n);
            await two.RequestAsync(1, 0x06, 0x00, 0x0A, 0x00, (byte)n);
        }

        await ana.SendAsync(new SubscribeMonitorCommand(true));
        MonitorLayoutMessage layout = await ana.NextAsync<MonitorLayoutMessage>();
        MonitorMessage monitor = await ana.NextAsync<MonitorMessage>(m => m.Writes?.Count >= 3);
        string AuthorOf(MonitorMessage message, string signal) =>
            message.Writes!.Single(w => layout.Points[w.Point] is var p && p.Signal == signal && p.Area == ModbusAreas.HoldingRegister).Author;
        Assert.Equal(("127.0.0.1", "127.0.0.2"), (AuthorOf(monitor, "FV-101_command"), AuthorOf(monitor, "FV-102_command")));
        Assert.Empty(shared.Instance.Conflicts());

        // Os dois na mesma válvula.
        var watch = Stopwatch.StartNew();
        await two.RequestAsync(1, 0x06, 0x00, 0x00, 0x30, 0x00);
        foreach (PlantSocketClient page in new[] { ana, bia })
        {
            WriteConflictInfo conflict = Assert.Single((await page.NextAsync<ConflictsMessage>(m => m.Conflicts.Count > 0)).Conflicts);
            Assert.Equal(
                (ModbusAreas.HoldingRegister, 0, 40001, "FV-101_command"),
                (conflict.Area, conflict.Address, conflict.ClassicAddress, conflict.Signal));
            Assert.Equal(["127.0.0.1", "127.0.0.2"], conflict.Writers);
        }

        output.WriteLine($"aviso nas duas páginas em {watch.ElapsedMilliseconds} ms");
        await ana.NextAsync<MonitorMessage>(m => m.Writes is not null && AuthorOf(m, "FV-101_command") == "127.0.0.2"); // vale a última escrita
        Assert.Contains(shared.Instance.Events.All(), e => e.Kind == PlantEventKinds.WriteConflict);
        shared.Factory.Clock.Advance(TimeSpan.FromSeconds(6));
        Assert.Empty((await ana.NextAsync<ConflictsMessage>()).Conflicts); // e o aviso some sozinho
    }

    /// <summary>No float32, uma válvula ocupa dois registradores e o conflito é um só.</summary>
    [Fact]
    public async Task InFloat32_AValveIsOneConflict()
    {
        await using Shared shared = await ShareAsync();
        shared.Instance.UpdateSettings(new PlantSettingsUpdate(Format: IO.AnalogFormat.Float32));
        shared.Instance.Modbus.Pairing.Authorize(IPAddress.Loopback);
        using RawModbusClient one = await shared.MasterAsync("127.0.0.1");
        using RawModbusClient two = await shared.MasterAsync("127.0.0.1");
        byte[] write = [0x10, 0x00, 0x02, 0x00, 0x02, 0x04, 0x42, 0x48, 0x00, 0x00]; // FV-102, registradores 2 e 3
        await one.RequestAsync(1, write);
        await two.RequestAsync(1, write);
        (IO.IoMapEntry point, Modbus.WriteConflict conflict) = Assert.Single(shared.Instance.Conflicts());
        Assert.Equal(("FV-102_command", 2), (point.Signal, point.Length));
        Assert.Equal([$"127.0.0.1:{one.LocalEndPoint.Port}", $"127.0.0.1:{two.LocalEndPoint.Port}"], conflict.Writers); // mesmo IP
        Assert.Single(shared.Instance.Events.All(), e => e.Kind == PlantEventKinds.WriteConflict && e.Count == 1);
    }

    /// <summary>Critério 4: o segundo mestre não comanda sem ser aceito; aceito, o primeiro cai.</summary>
    [Fact]
    public async Task WithOneMasterAtATime_TheSecondWaits_AndReplacesTheFirst()
    {
        await using Shared shared = await ShareAsync();
        await using PlantSocketClient ana = await shared.PageAsync(shared.Ana);
        await using PlantSocketClient bia = await shared.PageAsync(shared.Bia);
        await ana.SendAsync(new UpdateSettingsCommand(MasterPolicy: MasterPolicies.Single));
        await bia.NextAsync<SettingsMessage>(m => m.Settings.MasterPolicy == MasterPolicies.Single);
        shared.Instance.Modbus.Pairing.Authorize(IPAddress.Parse("127.0.0.1"));
        using RawModbusClient one = await shared.MasterAsync("127.0.0.1");
        await one.RequestAsync(1, 0x06, 0x00, 0x00, 0x10, 0x00);

        using RawModbusClient two = await shared.MasterAsync("127.0.0.2");
        await two.SendAsync(two.Frame(1, 0x06, 0x00, 0x00, 0x30, 0x00));
        Assert.Null(await two.ReceiveAsync(TimeSpan.FromMilliseconds(300)));
        Assert.Equal("127.0.0.1", shared.Instance.Modbus.Device.Writes.Get(IO.ModbusArea.HoldingRegister, 0)?.Author);
        Assert.Equal(6, (await one.RequestAsync(1, 0x04, 0x00, 0x00, 0x00, 0x02)).Length); // o primeiro continua

        PairingRequestResponse request = Assert.Single((await bia.NextAsync<ModbusStatusMessage>(m => m.PendingRequests.Count == 1)).PendingRequests);
        await bia.SendAsync(new AcceptPairingCommand(request.Id));
        Assert.True(await one.WasClosedByServerAsync());

        // O primeiro cai antes de o segundo ser autorizado; até lá, o que o segundo manda é descartado sem resposta.
        for (int n = 0; n < 500 && !shared.Instance.Modbus.Connections.Any(c => c.Authorized && c.Remote.Address.ToString() == "127.0.0.2"); n++)
        {
            await Task.Delay(10, Cancel);
        }

        await two.RequestAsync(1, 0x06, 0x00, 0x00, 0x30, 0x00);
        Assert.Equal("127.0.0.2", shared.Instance.Modbus.Device.Writes.Get(IO.ModbusArea.HoldingRegister, 0)?.Author);
        Assert.Equal(["127.0.0.2"], shared.Instance.Modbus.Pairing.Authorized.Select(a => a.ToString()));

        // Sem resposta em 60 s, é recusado.
        using RawModbusClient three = await shared.MasterAsync("127.0.0.3");
        await bia.NextAsync<ModbusStatusMessage>(m => m.PendingRequests.Any(p => p.Address == "127.0.0.3"));
        shared.Factory.Clock.Advance(TimeSpan.FromSeconds(61));
        Assert.True(await three.WasClosedByServerAsync());
    }

    /// <summary>
    /// D86, na planta inteira: um IP não aceito abre conexões sem parar, e o mestre autorizado conecta e comanda. Na página
    /// aparece um pedido só, e no log, uma linha agrupada.
    /// </summary>
    [Fact]
    public async Task AFloodFromAnUnknownAddress_DoesNotKeepTheMasterOut()
    {
        await using Shared shared = await ShareAsync();
        await using PlantSocketClient ana = await shared.PageAsync(shared.Ana);
        shared.Instance.Modbus.Pairing.Authorize(IPAddress.Parse("127.0.0.1"));
        var flood = new List<RawModbusClient>();
        for (int n = 0; n < 30; n++)
        {
            flood.Add(await shared.MasterAsync("127.0.0.9"));
        }

        using RawModbusClient master = await shared.MasterAsync("127.0.0.1");
        await master.RequestAsync(1, 0x06, 0x00, 0x00, 0x10, 0x00);
        Assert.Equal("127.0.0.1", shared.Instance.Modbus.Device.Writes.Get(IO.ModbusArea.HoldingRegister, 0)?.Author);
        ModbusStatusMessage status = await ana.NextAsync<ModbusStatusMessage>(m => m.PendingRequests.Count > 0);
        Assert.Equal("127.0.0.9", Assert.Single(status.PendingRequests).Address);
        PlantEvent limit = Assert.Single(shared.Instance.Events.All(), e => e.Kind == PlantEventKinds.ConnectionLimit);
        Assert.Equal(28, limit.Count);
        flood.ForEach(c => c.Dispose());
    }

    /// <summary>
    /// Critério 5: todo comando da página e toda ação da API viram uma linha com o autor. Um comando novo no protocolo faz
    /// este teste falhar até alguém dizer como ele aparece no log.
    /// </summary>
    [Fact]
    public async Task EveryAction_IsLoggedWithItsAuthor_AndExported()
    {
        await using Shared shared = await ShareAsync();
        await using PlantSocketClient page = await shared.PageAsync(shared.Bia);
        PlantInstance plant = shared.Instance;
        const string bia = "=Bia, a \"dupla\"";

        async Task<Guid> PendingAsync(string address)
        {
            RawModbusClient master = await shared.MasterAsync(address);
            return (await page.NextAsync<ModbusStatusMessage>(m => m.PendingRequests.Any(p => p.Address == address)))
                .PendingRequests.Single(p => p.Address == address).Id;
        }

        (ClientMessage Command, string Kind)[] steps =
        [
            (new SetDisturbanceCommand("FV-103_command", 0.7), PlantEventKinds.DisturbanceChanged),
            (new ForceInputCommand(ModbusAreas.InputRegister, "LT-101", 0.1), PlantEventKinds.InputForced),
            (new ReleaseInputCommand(ModbusAreas.InputRegister, "LT-101"), PlantEventKinds.InputReleased),
            (new UpdateSettingsCommand(UnitId: 9), PlantEventKinds.SettingChanged),
            (new PauseCommand(), PlantEventKinds.Paused),
            (new ResumeCommand(), PlantEventKinds.Resumed),
            (new RestartCommand(), PlantEventKinds.Restarted),
            (new AcceptPairingCommand(await PendingAsync("127.0.0.4")), PlantEventKinds.PairingAccepted),
            (new RevokeMasterCommand("127.0.0.4"), PlantEventKinds.MasterRevoked),
            (new RefusePairingCommand(await PendingAsync("127.0.0.5")), PlantEventKinds.PairingRefused),
        ];
        Type[] silent = [typeof(HelloMessage), typeof(SubscribeMonitorCommand)]; // não mudam a planta
        Assert.Equal(
            typeof(ClientMessage).GetCustomAttributes<JsonDerivedTypeAttribute>().Select(a => a.DerivedType.Name).Except(silent.Select(t => t.Name)).Order(),
            steps.Select(s => s.Command.GetType().Name).Order());
        foreach ((ClientMessage command, string kind) in steps)
        {
            await page.SendAsync(command);
            await WaitForAsync(plant, kind, bia);
        }

        // Pela API: mestre autorizado, nome, convites e pessoas.
        await shared.Bia.PostAsJsonAsync(shared.Url + "/modbus/masters", new MasterAuthorizeRequest("10.0.0.9"), Cancel);
        await shared.Bia.PutAsJsonAsync(shared.Url, new PlantNameRequest("Nossa"), Cancel);
        HttpResponseMessage code = await shared.Bia.PostAsJsonAsync(shared.Url + "/codes", new CreateCodeRequest(false, InviteValidities.Day), Cancel);
        await shared.Bia.PostAsJsonAsync(shared.Url + "/email-invites", new EmailRequest("caio@exemplo.org"), Cancel);
        Guid invite = (await code.Content.ReadFromJsonAsync<PlantInviteInfo>(Cancel))!.Id;
        await shared.Bia.DeleteAsync($"{shared.Url}/invites/{invite}", Cancel);
        foreach (string kind in new[]
        {
            PlantEventKinds.MasterAuthorized, PlantEventKinds.PlantRenamed, PlantEventKinds.InviteCreated, PlantEventKinds.InviteRevoked,
            PlantEventKinds.PersonJoined,
        })
        {
            await WaitForAsync(plant, kind, bia);
        }

        await shared.Bia.DeleteAsync($"{shared.Url}/people/{(await AccountsFactory.SessionAsync(shared.Bia))!.Id}", Cancel);
        await WaitForAsync(plant, PlantEventKinds.PersonLeft, bia);
        Assert.DoesNotContain(plant.Events.All(), e => e.Arguments.Any(a => a.Value.Contains("caio@", StringComparison.Ordinal))); // nem o e-mail convidado

        // O CSV tem as mesmas linhas, com o autor, e o nome não vira fórmula numa planilha.
        HttpResponseMessage download = await shared.Ana.GetAsync(shared.Url + "/log.csv", Cancel);
        Assert.Equal("text/csv", download.Content.Headers.ContentType?.MediaType);
        byte[] bytes = await download.Content.ReadAsByteArrayAsync(Cancel);
        Assert.Equal(Encoding.UTF8.GetPreamble(), bytes[..3]);
        string[] lines = Encoding.UTF8.GetString(bytes[3..]).TrimEnd('\n').Split('\n');
        IReadOnlyList<PlantEvent> events = plant.Events.All();
        Assert.Equal(LogApi.CsvHeader, lines[0]);
        Assert.Equal(events.Select(e => e.Kind), lines[1..].Select(l => l.Split(',')[3]));
        string paused = Assert.Single(lines, l => l.Contains(",paused,", StringComparison.Ordinal));
        Assert.Contains(",paused,\"'=Bia, a \"\"dupla\"\"\",step=", paused, StringComparison.Ordinal);
        Assert.Equal(HttpStatusCode.NotFound, (await shared.Bia.GetAsync(shared.Url + "/log.csv", Cancel)).StatusCode);
    }

    [Fact]
    public async Task RemovingSomeone_AndStartingOver_AreLogged()
    {
        await using Shared shared = await ShareAsync();
        Guid bia = (await AccountsFactory.SessionAsync(shared.Bia))!.Id;
        await shared.Ana.DeleteAsync($"{shared.Url}/people/{bia}", Cancel);
        PlantEvent removed = Assert.Single(shared.Instance.Events.All(), e => e.Kind == PlantEventKinds.PersonRemoved);
        Assert.Equal([new("person", "=Bia, a \"dupla\""), new("author", "Ana")], removed.Arguments);
        await shared.Ana.PostAsJsonAsync(shared.Url + "/open", new PlantOpenRequest(FromStart: true), Cancel);
        Assert.True(shared.Factory.Services.GetRequiredService<InstanceManager>().TryGet(shared.Plant.Id, out PlantInstance? again));
        PlantEvent first = Assert.Single(again.Events.All());
        Assert.Equal((PlantEventKinds.StartedOver, new PlantEventArgument("author", "Ana")), (first.Kind, first.Arguments[0]));
    }

    /// <summary>Critério 6, no servidor: quem entra e quem sai aparece para os outros em bem menos de 2 s.</summary>
    [Fact]
    public async Task Presence_FollowsWhoIsThere()
    {
        await using Shared shared = await ShareAsync();
        await using PlantSocketClient ana = await shared.PageAsync(shared.Ana);
        Assert.Equal([new PresentPersonInfo((await AccountsFactory.SessionAsync(shared.Ana))!.Id, "Ana", true, false)], (await ana.NextAsync<PresenceMessage>()).People);

        var watch = Stopwatch.StartNew();
        PlantSocketClient bia = await shared.PageAsync(shared.Bia);
        PresenceMessage joined = await ana.NextAsync<PresenceMessage>();
        TimeSpan entering = watch.Elapsed;
        Assert.Equal([true, false], joined.People.Select(p => p.You));
        Assert.Equal([false, true], (await bia.NextAsync<PresenceMessage>()).People.Select(p => p.You));

        await using (await shared.PageAsync(shared.Bia))
        {
            await ana.NextStateAsync(); // uma segunda aba não muda quem está
        }

        watch.Restart();
        await bia.DisposeAsync();
        PresenceMessage left = await ana.NextAsync<PresenceMessage>();
        TimeSpan leaving = watch.Elapsed;
        Assert.Equal(["Ana"], left.People.Select(p => p.Name));
        output.WriteLine($"entrar: {entering.TotalMilliseconds:F0} ms; sair: {leaving.TotalMilliseconds:F0} ms");
        Assert.True(entering < TimeSpan.FromSeconds(2) && leaving < TimeSpan.FromSeconds(2));
    }

    private static async Task WaitForAsync(PlantInstance plant, string kind, string author)
    {
        for (int n = 0; n < 500; n++)
        {
            if (plant.Events.All().Any(e => e.Kind == kind && e.Arguments.Contains(new PlantEventArgument("author", author))))
            {
                return;
            }

            await Task.Delay(10, Cancel);
        }

        Assert.Fail($"'{kind}' não apareceu no log com o autor.");
    }
}
