using System.Diagnostics;
using System.IO.Compression;
using System.Net;
using System.Net.Http.Json;
using System.Net.WebSockets;
using System.Text.Json;
using Instrumenta.Contracts;
using Instrumenta.IO;
using Instrumenta.Server;
using Instrumenta.Server.Tests;
using Instrumenta.Sessions;
using Instrumenta.Sessions.Recording;
using Microsoft.Extensions.DependencyInjection;

namespace Instrumenta.Accounts.Tests;

/// <summary>Etapa 12: o professor observa, injeta falhas, acompanha o painel, encerra, reinicia e exporta (D91 a D93, D97).</summary>
public sealed class ActivityPanelTests(PostgresServer postgres)
{
    private static CancellationToken Cancel => TestContext.Current.CancellationToken;

    private static string Url(ClassDetails school, Guid activity) => $"/api/classes/{school.Id}/activities/{activity}";

    private static InjectionRequest Fault(string signal, string? fault, Guid? plant = null, double? seconds = null, bool announced = false) =>
        new(plant, signal, fault, seconds, announced, null, null);

    private static async Task<InjectionResult> InjectAsync(HttpClient prof, string url, InjectionRequest request)
    {
        HttpResponseMessage response = await prof.PostAsJsonAsync(url + "/injections", request, Cancel);
        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync(Cancel));
        return (await response.Content.ReadFromJsonAsync<InjectionResult>(Cancel))!;
    }

    private static async Task WaitAsync(Func<bool> condition, string what)
    {
        for (var watch = Stopwatch.StartNew(); !condition();)
        {
            Assert.True(watch.Elapsed < TimeSpan.FromSeconds(10), what);
            await Task.Delay(10, Cancel);
        }
    }

    [Fact]
    public async Task TheTeacher_ObservesARunningPlant_WithoutCommandingIt()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient prof = await factory.SignedInAsync("prof@exemplo.org", name: "Prof. Rita");
        HttpClient ana = await factory.SignedInAsync("ana@exemplo.org", name: "Ana");
        HttpClient other = await factory.SignedInAsync("outro@exemplo.org", name: "Outro professor");
        ClassDetails school = await prof.CreateClassAsync();
        await ana.JoinClassAsync(school);
        await other.CreateClassAsync("Turma dele");
        Guid activity = await prof.CreateActivityAsync(school.Id);
        PlantSummary plant = await ana.OpenAsync(school.Id, activity);
        string url = $"/api/plants/{plant.Id}";

        await using PlantSocketClient student = await factory.SocketAsync(ana, plant.Id);
        Assert.False((await student.HelloAsync()).Observer);
        await using PlantSocketClient page = await factory.SocketAsync(prof, plant.Id);
        WelcomeMessage welcome = await page.HelloAsync();
        Assert.Equal((true, false), (welcome.Observer, welcome.Plant.Mine));
        PresenceMessage presence = await student.NextAsync<PresenceMessage>(m => m.People.Count == 2);
        Assert.Equal([("Ana", false), ("Prof. Rita", true)], presence.People.Select(p => (p.Name!, p.Observing)).Order());
        Assert.Equal(1, factory.Running(plant.Id).ClientCount); // quem observa não mantém a planta acordada

        // Todos os comandos do protocolo, menos ligar o monitor, são recusados.
        ClientMessage[] commands =
        [
            new SetDisturbanceCommand("FV-103_command", 0.1), new RestartCommand(), new AcceptPairingCommand(Guid.NewGuid()),
            new RefusePairingCommand(Guid.NewGuid()), new RevokeMasterCommand("10.0.0.1"), new UpdateSettingsCommand(UnitId: 9),
            new ForceInputCommand(ModbusAreas.InputRegister, "LT-101", 0.1), new ReleaseInputCommand(ModbusAreas.InputRegister, "LT-101"),
            new PauseCommand(), new ResumeCommand(),
        ];
        Assert.Equal(
            typeof(ClientMessage).Assembly.GetTypes().Where(t => t.IsSubclassOf(typeof(ClientMessage))).Except([typeof(HelloMessage), typeof(SubscribeMonitorCommand)]).Select(t => t.Name).Order(),
            commands.Select(c => c.GetType().Name).Order());
        foreach (ClientMessage command in commands)
        {
            await page.SendAsync(command);
            Assert.Equal(new SocketErrorMessage(SocketErrorCodes.Observing, Fatal: false), await page.NextAsync<SocketErrorMessage>());
        }

        await page.SendAsync(new SubscribeMonitorCommand(true));
        await page.NextAsync<MonitorMessage>();
        Assert.Equal(1, factory.Running(plant.Id).Settings.UnitId);

        // Pela API, lê e não muda; outro professor não vê nada.
        foreach (string path in new[] { "", "/modbus", "/modbus/writes", "/io-map", "/io-map.csv", "/recording", "/log.csv", "/trials" })
        {
            Assert.Equal(HttpStatusCode.OK, (await prof.GetAsync(url + path, Cancel)).StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, (await other.GetAsync(url + path, Cancel)).StatusCode);
        }

        Assert.Equal(HttpStatusCode.NotFound, (await prof.PostAsJsonAsync(url + "/modbus/masters", new MasterAuthorizeRequest("10.0.0.9"), Cancel)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await prof.PutAsJsonAsync(url + "/modbus/unit-id", new UnitIdRequest(5), Cancel)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await prof.PostAsync(url + "/hibernate", null, Cancel)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await prof.DeleteAsync(url, Cancel)).StatusCode);

        // Hibernada, não abre para quem só observa; a planta pessoal da aluna nem existe para ele.
        await ana.HibernateAsync(plant.Id);
        await AssertFatalAsync(plant.Id, SocketErrorCodes.PlantAsleep);
        PlantSummary personal = (await (await ana.PostAsJsonAsync("/api/plants", new PlantCreateRequest("caldeira"), Cancel)).Content.ReadFromJsonAsync<PlantSummary>(Cancel))!;
        await AssertFatalAsync(personal.Id, SocketErrorCodes.PlantNotFound);
        Assert.Equal(HttpStatusCode.NotFound, (await prof.GetAsync($"/api/plants/{personal.Id}", Cancel)).StatusCode);

        async Task AssertFatalAsync(Guid id, string code)
        {
            await using PlantSocketClient refused = await factory.SocketAsync(prof, id);
            await refused.SendAsync(new HelloMessage(PlantSocketProtocol.Version));
            Assert.Equal(new SocketErrorMessage(code, Fatal: true), await refused.ReceiveAsync());
        }
    }

    /// <summary>D89: sem aviso, nada do que o aluno recebe diz que há falha; o professor vê.</summary>
    [Fact]
    public async Task AHiddenFault_ReachesTheStudentOnlyAsAReading()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient prof = await factory.SignedInAsync("prof@exemplo.org", name: "Prof. Rita");
        HttpClient ana = await factory.SignedInAsync("ana@exemplo.org", name: "Ana");
        ClassDetails school = await prof.CreateClassAsync();
        await ana.JoinClassAsync(school);
        Guid activity = await prof.CreateActivityAsync(school.Id);
        PlantSummary plant = await ana.OpenAsync(school.Id, activity);
        await using PlantSocketClient student = await factory.SocketAsync(ana, plant.Id);
        WelcomeMessage welcome = await student.HelloAsync();
        int level = welcome.Outputs.ToList().FindIndex(o => o.Name == "LT-101");
        await using PlantSocketClient page = await factory.SocketAsync(prof, plant.Id);
        await page.HelloAsync();

        Assert.Equal(new InjectionResult(1, 0), await InjectAsync(prof, Url(school, activity), Fault("LT-101", InstrumentFaults.OpenSensor, plant.Id)));
        InstrumentFaultInfo seen = Assert.Single((await page.NextAsync<FaultsMessage>(m => m.Faults.Count > 0)).Faults);
        Assert.Equal(("LT-101", InstrumentFaults.OpenSensor, false, "Prof. Rita"), (seen.Signal, seen.Fault, seen.Announced, seen.Author));
        await page.NextAsync<LogMessage>(m => m.Entries.Any(e => e.Kind == LogEventKinds.FaultInjected));

        await student.NextStateAsync(s => Math.Abs(s.Outputs[level] + 0.03f) < 1e-6f);
        for (var watch = Stopwatch.StartNew(); watch.Elapsed < TimeSpan.FromSeconds(1);)
        {
            await student.ReceiveAsync();
            Assert.DoesNotContain("openSensor", student.LastText!, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("fault-", student.LastText!, StringComparison.OrdinalIgnoreCase);
        }

        Assert.DoesNotContain("fault", await ana.GetStringAsync($"/api/plants/{plant.Id}/log.csv", Cancel), StringComparison.Ordinal);
        Assert.Contains("fault-injected", await prof.GetStringAsync($"/api/plants/{plant.Id}/log.csv", Cancel), StringComparison.Ordinal);

        // Com aviso, vira alarme e aparece no log dela.
        await InjectAsync(prof, Url(school, activity), Fault("PT-101", InstrumentFaults.Electronics, announced: true));
        // As duas mensagens podem chegar em qualquer ordem: a falha vale na hora, e o alarme, no passo seguinte.
        AlarmsMessage? alarms = null;
        FaultsMessage? faults = null;
        while (alarms is null || faults is null)
        {
            ServerMessage message = await student.NextAsync<ServerMessage>(m => m is AlarmsMessage { Active.Count: > 0 } or FaultsMessage { Faults.Count: > 0 });
            alarms = message as AlarmsMessage ?? alarms;
            faults = message as FaultsMessage ?? faults;
        }

        Assert.Equal("fault:PT-101", Assert.Single(alarms.Active).Signal);
        Assert.Equal("PT-101", Assert.Single(faults.Faults).Signal);

        // Reiniciar pela tela não tira a falha; só o professor tira.
        await student.SendAsync(new RestartCommand());
        await student.NextStateAsync(s => s.Run == 1);
        Assert.Equal(2, factory.Running(plant.Id).Faults.Count);
        await InjectAsync(prof, Url(school, activity), new InjectionRequest(null, null, null, null, false, null, null));
        await student.NextAsync<AlarmsMessage>(m => m.Active.Count == 0);
        Assert.Empty(factory.Running(plant.Id).Faults);
    }

    /// <summary>D92, pedido do autor: a injeção em todas espera por quem está com a planta fechada ou nunca a abriu.</summary>
    [Fact]
    public async Task InjectingInAll_AlsoReachesHibernatedAndUnopenedPlants_WhenTheyOpen()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient prof = await factory.SignedInAsync("prof@exemplo.org", name: "Prof. Rita");
        HttpClient ana = await factory.SignedInAsync("ana@exemplo.org", name: "Ana");
        HttpClient bia = await factory.SignedInAsync("bia@exemplo.org", name: "Bia");
        HttpClient caio = await factory.SignedInAsync("caio@exemplo.org", name: "Caio");
        ClassDetails school = await prof.CreateClassAsync();
        foreach (HttpClient student in new[] { ana, bia, caio })
        {
            await student.JoinClassAsync(school);
        }

        Guid activity = await prof.CreateActivityAsync(school.Id);
        string url = Url(school, activity);
        Guid running = (await ana.OpenAsync(school.Id, activity)).Id;
        Guid hibernated = (await bia.OpenAsync(school.Id, activity)).Id;
        await bia.HibernateAsync(hibernated);

        Assert.Equal(new InjectionResult(1, 2), await InjectAsync(prof, url, Fault("LT-101", InstrumentFaults.Stuck, seconds: 60)));
        Assert.Equal(new InjectionResult(1, 2), await InjectAsync(prof, url, new InjectionRequest(null, null, null, null, false, "FV-103_command", 0.9)));
        ActivityLiveMessage live = await LiveAsync(factory, prof, url);
        Assert.Equal([0, 2, 2], live.Groups.Select(g => g.Waiting));
        Assert.Equal([PlantStatuses.Running, PlantStatuses.Hibernated, LiveStatuses.NotOpened], live.Groups.Select(g => g.Status));

        await bia.OpenAsync(school.Id, activity);
        Guid opened = (await caio.OpenAsync(school.Id, activity)).Id;
        foreach (Guid id in new[] { running, hibernated, opened })
        {
            PlantInstance plant = factory.Running(id);
            Assert.Equal(TransmitterFault.Stuck, Assert.Single(plant.Faults).Fault);
            Assert.Equal(0.9, plant.GetState().Inputs.Single(i => i.Name == "FV-103_command").Value);
        }

        // Com a duração contada de quando abriu.
        await WaitAsync(() => factory.Running(opened).Io.GetFaults().Count == 1, "falha em vigor");
        Assert.InRange(factory.Running(opened).Io.GetFaults()[0].RemainingSeconds!.Value, 40, 60);

        // Fechar e abrir de novo não repete o que a planta já recebeu, nem desfaz o que o aluno mudou depois.
        Assert.True(factory.Running(hibernated).SetDisturbance("FV-103_command", 0.4, "Bia"));
        await bia.HibernateAsync(hibernated);
        Assert.Equal([0, 0, 0], (await LiveAsync(factory, prof, url)).Groups.Select(g => g.Waiting));
        await bia.OpenAsync(school.Id, activity);
        Assert.Equal(0.4, factory.Running(hibernated).GetState().Inputs.Single(i => i.Name == "FV-103_command").Value);
        Assert.Single(factory.Running(hibernated).Faults);

        // Tirar de todas também espera: a planta da Bia, fechada com a falha, abre sem ela.
        await bia.HibernateAsync(hibernated);
        await InjectAsync(prof, url, Fault("LT-101", null));
        Assert.Empty(factory.Running(running).Faults);
        await bia.OpenAsync(school.Id, activity);
        Assert.Empty(factory.Running(hibernated).Faults);

        foreach (InjectionRequest wrong in new[]
        {
            Fault("FV-101_position", InstrumentFaults.Stuck), Fault("LT-101", "quebrado"), Fault("LT-101", InstrumentFaults.Stuck, seconds: 0),
            Fault("LT-101", InstrumentFaults.Stuck, plant: Guid.NewGuid()), new(null, null, null, null, false, "P-101_run", 1), new(null, null, null, null, false, "FV-103_command", null),
        })
        {
            await prof.PostAsJsonAsync(url + "/injections", wrong, Cancel).AssertErrorAsync(HttpStatusCode.BadRequest, ApiErrorCodes.InvalidInjection);
        }

        await ana.PostAsJsonAsync(url + "/injections", Fault("LT-101", InstrumentFaults.Stuck), Cancel).AssertErrorAsync(HttpStatusCode.Forbidden, ApiErrorCodes.NotTeacher);
    }

    /// <summary>Critério: alunos de outra turma e plantas pessoais não aparecem no painel.</summary>
    [Fact]
    public async Task ThePanel_ShowsOnlyThePlantsOfTheActivity()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient prof = await factory.SignedInAsync("prof@exemplo.org", name: "Prof. Rita");
        HttpClient other = await factory.SignedInAsync("outro@exemplo.org", name: "Prof. Ivo");
        HttpClient ana = await factory.SignedInAsync("ana@exemplo.org", name: "Ana");
        HttpClient bia = await factory.SignedInAsync("bia@exemplo.org", name: "Bia");
        ClassDetails mine = await prof.CreateClassAsync();
        ClassDetails his = await other.CreateClassAsync("Turma dele");
        ClassDetails second = await prof.CreateClassAsync("Turma B");
        await ana.JoinClassAsync(mine);
        await ana.JoinClassAsync(his); // nas duas
        await bia.JoinClassAsync(second);
        Guid activity = await prof.CreateActivityAsync(mine.Id);
        Guid hisActivity = await other.CreateActivityAsync(his.Id);
        Guid secondActivity = await prof.CreateActivityAsync(second.Id);
        Guid plant = (await ana.OpenAsync(mine.Id, activity)).Id;
        Guid hers = (await ana.OpenAsync(his.Id, hisActivity)).Id;
        await bia.OpenAsync(second.Id, secondActivity);
        (await ana.PostAsJsonAsync("/api/plants", new PlantCreateRequest("caldeira", Name: "Pessoal"), Cancel)).EnsureSuccessStatusCode();

        ActivityLiveMessage live = await LiveAsync(factory, prof, Url(mine, activity));
        LiveGroup group = Assert.Single(live.Groups);
        Assert.Equal(("Ana", plant, PlantStatuses.Running), (group.Name, group.PlantId!.Value, group.Status));
        Assert.Equal([("LT-101", "m"), ("PT-101", "bar")], live.Signals.Select(s => (s.Name, s.Unit)));
        Assert.Equal((1.2, 16.0), (live.Signals[0].Urv, live.Signals[1].Urv));
        Assert.InRange(group.Values[1], 9.5, 10.5);
        Assert.Equal(hers, Assert.Single((await LiveAsync(factory, other, Url(his, hisActivity))).Groups).PlantId);
        Assert.DoesNotContain("Pessoal", JsonSerializer.Serialize(live), StringComparison.Ordinal);
        Assert.Equal(1, Assert.Single((await prof.ClassAsync(mine.Id)).Activities).Live!.Running);

        foreach ((HttpClient browser, string url) in new[] { (other, Url(mine, activity)), (ana, Url(mine, activity)), (prof, Url(his, hisActivity)), (prof, Url(second, activity)) })
        {
            await Assert.ThrowsAnyAsync<Exception>(() => LiveAsync(factory, browser, url));
            Assert.False((await browser.GetAsync(url + "/trials.zip", Cancel)).IsSuccessStatusCode);
            Assert.False((await browser.PostAsync(url + "/close", null, Cancel)).IsSuccessStatusCode);
            Assert.False((await browser.PostAsync(url + "/restart", null, Cancel)).IsSuccessStatusCode);
        }
    }

    [Fact]
    public async Task RestartingAndClosing_ReachEveryPlant()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient prof = await factory.SignedInAsync("prof@exemplo.org", name: "Prof. Rita");
        HttpClient ana = await factory.SignedInAsync("ana@exemplo.org", name: "Ana");
        HttpClient bia = await factory.SignedInAsync("bia@exemplo.org", name: "Bia");
        ClassDetails school = await prof.CreateClassAsync();
        await ana.JoinClassAsync(school);
        await bia.JoinClassAsync(school);
        Guid activity = await prof.CreateActivityAsync(school.Id, SchoolClient.Simple with { InitialFault = new("FT-102", InstrumentFaults.Drift, false) });
        string url = Url(school, activity);
        Guid running = (await ana.OpenAsync(school.Id, activity)).Id;
        Guid hibernated = (await bia.OpenAsync(school.Id, activity)).Id;
        PlantInstance plant = factory.Running(running);
        plant.UpdateSettings(new PlantSettingsUpdate(UnitId: 12));
        await InjectAsync(prof, url, Fault("LT-101", InstrumentFaults.Stuck));
        await WaitAsync(() => plant.GetState().StepCount > 100 && factory.Running(hibernated).GetState().StepCount > 100, "as plantas andam");
        factory.Running(hibernated).UpdateSettings(new PlantSettingsUpdate(UnitId: 13));
        await bia.HibernateAsync(hibernated);

        Assert.Equal(HttpStatusCode.NoContent, (await prof.PostAsync(url + "/restart", null, Cancel)).StatusCode);
        Assert.Equal((1, 12), (plant.Run, plant.Settings.UnitId));
        Assert.Equal("FT-102", Assert.Single(plant.Faults).Signal);
        await bia.OpenAsync(school.Id, activity);
        PlantInstance reopened = factory.Running(hibernated);
        Assert.Equal((1, 13), (reopened.Run, reopened.Settings.UnitId)); // recomeçou, com as configurações dela
        Assert.True(reopened.GetState().StepCount < 100);
        Assert.Equal("FT-102", Assert.Single(reopened.Faults).Signal);

        Assert.Equal(HttpStatusCode.NoContent, (await prof.PostAsync(url + "/close", null, Cancel)).StatusCode);
        Assert.Equal(0, factory.Services.GetRequiredService<InstanceManager>().Count);
        await ana.TryOpenAsync(school.Id, activity).AssertErrorAsync(HttpStatusCode.Conflict, ApiErrorCodes.ActivityClosed);
        await prof.PostAsJsonAsync(url + "/injections", Fault("LT-101", InstrumentFaults.Stuck), Cancel).AssertErrorAsync(HttpStatusCode.Conflict, ApiErrorCodes.ActivityClosed);
    }

    /// <summary>Critério: a exportação gera um arquivo por planta, com o nome do aluno ou da equipe.</summary>
    [Fact]
    public async Task TheExport_HasOneFilePerPlant_NamedAfterTheGroup()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient prof = await factory.SignedInAsync("prof@exemplo.org", name: "Prof. Rita");
        HttpClient[] students =
        [
            await factory.SignedInAsync("a@exemplo.org", name: "Ana Luísa"),
            await factory.SignedInAsync("b@exemplo.org", name: "Bia/Turma: A?"),
            await factory.SignedInAsync("c@exemplo.org", name: "ana luísa"),
            await factory.SignedInAsync("d@exemplo.org", name: "Davi, que não abriu"),
        ];
        ClassDetails school = await prof.CreateClassAsync();
        Guid activity = await prof.CreateActivityAsync(school.Id);
        string url = Url(school, activity);
        foreach (HttpClient student in students)
        {
            await student.JoinClassAsync(school);
        }

        await prof.GetAsync(url + "/trials.zip", Cancel).AssertErrorAsync(HttpStatusCode.NotFound, ApiErrorCodes.RecordingNotFound);
        foreach (HttpClient student in students[..3])
        {
            await student.OpenAsync(school.Id, activity);
        }

        Guid first = (await students[1].OpenAsync(school.Id, activity)).Id;
        await InjectAsync(prof, url, Fault("LT-101", InstrumentFaults.Stuck));
        await WaitAsync(() => factory.Running(first).GetState().StepCount > 200, "a planta anda");
        await students[1].HibernateAsync(first);

        Dictionary<string, string> last = await ZipAsync(url + "/trials.zip");
        Assert.Equal(["Ana Luísa (2).csv", "Ana Luísa.csv", "Bia-Turma- A-.csv"], last.Keys.Select(k => k.Replace("ana luísa", "Ana Luísa", StringComparison.Ordinal)).Order(StringComparer.Ordinal));

        // Com a planta hibernada, o ensaio está completo: a coluna da falha está lá e ele se reproduz igual.
        string recording = last["Bia-Turma- A-.csv"];
        Assert.Contains(",Stuck,", recording, StringComparison.Ordinal);
        var replayed = new StringWriter { NewLine = "\n" };
        Assert.True(factory.Services.GetRequiredService<InstanceManager>().Catalog.TryGet("caldeira", out ScenarioEntry? scenario));
        Replayer.Replay(new StringReader(recording), scenario.Definition, replayed);
        Assert.Equal(recording, replayed.ToString());

        // Reaberta, tem dois ensaios.
        await students[1].OpenAsync(school.Id, activity);
        Dictionary<string, string> all = await ZipAsync(url + "/trials.zip?all=true");
        Assert.Equal(4, all.Count);
        Assert.Equal(recording, all["Bia-Turma- A- - 1.csv"]);
        Assert.Contains("Bia-Turma- A- - 2.csv", all.Keys);
        Assert.All(all.Values, text => Assert.True(text.Length == 0 || text.EndsWith('\n')));

        async Task<Dictionary<string, string>> ZipAsync(string address)
        {
            HttpResponseMessage response = await prof.GetAsync(address, Cancel);
            Assert.Equal((HttpStatusCode.OK, "application/zip"), (response.StatusCode, response.Content.Headers.ContentType!.MediaType));
            Assert.Equal("Malha de nível.zip", response.Content.Headers.ContentDisposition!.FileNameStar);
            using var archive = new ZipArchive(await response.Content.ReadAsStreamAsync(Cancel));
            return archive.Entries.ToDictionary(e => e.FullName, e =>
            {
                using var reader = new StreamReader(e.Open());
                return reader.ReadToEnd();
            });
        }
    }

    /// <summary>D89: com a atividade aberta, nem o CSV do aluno diz que há uma falha, e mesmo assim ele se reproduz.</summary>
    [Fact]
    public async Task TheStudentsCsv_DoesNotRevealAHiddenFault_UntilTheActivityCloses()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient prof = await factory.SignedInAsync("prof@exemplo.org", name: "Prof. Rita");
        HttpClient ana = await factory.SignedInAsync("ana@exemplo.org", name: "Ana");
        ClassDetails school = await prof.CreateClassAsync();
        await ana.JoinClassAsync(school);
        Guid activity = await prof.CreateActivityAsync(school.Id, SchoolClient.Simple with { InitialFault = new("FT-102", InstrumentFaults.Drift, false) });
        string url = Url(school, activity);
        Guid id = (await ana.OpenAsync(school.Id, activity)).Id;
        await WaitAsync(() => factory.Running(id).GetState().StepCount > 50, "a planta anda");
        await ana.HibernateAsync(id);

        // O segundo ensaio parte de um estado que já tem a falha, e ganha outra no meio.
        await ana.OpenAsync(school.Id, activity);
        await WaitAsync(() => factory.Running(id).GetState().StepCount > 130, "a planta anda");
        await InjectAsync(prof, url, Fault("LT-101", InstrumentFaults.Stuck));
        await WaitAsync(() => factory.Running(id).GetState().StepCount > 260, "a planta anda");
        string running = await ana.GetStringAsync($"/api/plants/{id}/recording", Cancel);
        await ana.HibernateAsync(id);

        TrialSummary[] trials = (await ana.GetFromJsonAsync<TrialSummary[]>($"/api/plants/{id}/trials", Cancel))!;
        Assert.Equal(2, trials.Length);
        Assert.True(factory.Services.GetRequiredService<InstanceManager>().Catalog.TryGet("caldeira", out ScenarioEntry? scenario));
        foreach (string csv in new[]
        {
            running,
            await ana.GetStringAsync($"/api/plants/{id}/trials/{trials[0].Id}", Cancel),
            await ana.GetStringAsync($"/api/plants/{id}/trials/{trials[1].Id}", Cancel),
        })
        {
            foreach (string word in new[] { "_fault", "faultStates", "Stuck", "stuck", "Drift", "drift" })
            {
                Assert.DoesNotContain(word, csv, StringComparison.Ordinal);
            }

            var replayed = new StringWriter { NewLine = "\n" };
            Replayer.Replay(new StringReader(csv), scenario.Definition, replayed);
            Assert.Equal(csv, replayed.ToString());
        }

        string full = await prof.GetStringAsync($"/api/plants/{id}/trials/{trials[0].Id}", Cancel);
        Assert.Contains("LT-101_fault", full, StringComparison.Ordinal);
        Assert.Equal(HttpStatusCode.NoContent, (await prof.PostAsync(url + "/close", null, Cancel)).StatusCode);
        Assert.Equal(full, await ana.GetStringAsync($"/api/plants/{id}/trials/{trials[0].Id}", Cancel));
    }

    [Theory]
    [InlineData("Dupla 03", "Dupla 03")]
    [InlineData("a/b\\c:d*e?f\"g<h>i|j", "a-b-c-d-e-f-g-h-i-j")]
    [InlineData("..", "_")]
    [InlineData("nul", "_nul")]
    [InlineData("com1.turma", "_com1.turma")]
    [InlineData(" Ana. ", "Ana")]
    public void FileNames_AreSafe(string name, string expected) => Assert.Equal(expected, TrialArchive.SafeName(name));

    private static async Task<ActivityLiveMessage> LiveAsync(AccountsFactory factory, HttpClient browser, string url)
    {
        using WebSocket socket = await factory.WebSocketAsync(browser, url + "/live");
        var buffer = new byte[256 * 1024];
        int length = 0;
        WebSocketReceiveResult result;
        do
        {
            result = await socket.ReceiveAsync(new ArraySegment<byte>(buffer, length, buffer.Length - length), Cancel);
            length += result.Count;
        }
        while (!result.EndOfMessage);
        await socket.CloseOutputAsync(WebSocketCloseStatus.NormalClosure, null, Cancel);
        return JsonSerializer.Deserialize<ActivityLiveMessage>(buffer.AsSpan(0, length), JsonSerializerOptions.Web)!;
    }
}
