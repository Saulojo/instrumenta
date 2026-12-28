using System.Net;
using System.Net.Http.Json;
using Instrumenta.Contracts;
using Instrumenta.IO;
using Instrumenta.Server.Tests;
using Instrumenta.Sessions;
using Microsoft.Extensions.DependencyInjection;

namespace Instrumenta.Accounts.Tests;

/// <summary>Etapa 12: turmas, equipes, atividades e as plantas que os alunos recebem (D87 a D90, D94, D95).</summary>
public sealed class ClassTests(PostgresServer postgres)
{
    private static CancellationToken Cancel => TestContext.Current.CancellationToken;

    [Fact]
    public async Task AClass_IsSeenByItsTeacherAndStudents_EachWithTheirPart()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient prof = await factory.SignedInAsync("prof@exemplo.org", name: "Prof. Rita");
        HttpClient ana = await factory.SignedInAsync("ana@exemplo.org", name: "Ana");
        HttpClient bia = await factory.SignedInAsync("bia@exemplo.org", name: "Bia");
        HttpClient caio = await factory.SignedInAsync("caio@exemplo.org", name: "Caio");
        ClassDetails school = await prof.CreateClassAsync();
        Assert.Equal((true, "2026/2", "Prof. Rita"), (school.Teaching, school.Term, school.TeacherName));
        Assert.Equal(9, school.Code!.Length);
        await ana.JoinClassAsync(school);
        await ana.JoinClassAsync(school); // de novo, sem efeito
        await bia.JoinClassAsync(school);
        await prof.JoinClassAsync(school); // o professor não vira aluno

        school = await prof.ClassAsync(school.Id);
        Assert.Equal(["Ana", "Bia"], school.Students.Select(s => s.Name));
        ClassDetails seen = await ana.ClassAsync(school.Id);
        Assert.Null(seen.Code);
        Assert.Equal(["Ana"], seen.Students.Select(s => s.Name));

        // Quem não é da turma não a vê, e o aluno não muda nada.
        string url = $"/api/classes/{school.Id}";
        await caio.GetAsync(url, Cancel).AssertErrorAsync(HttpStatusCode.NotFound, ApiErrorCodes.ClassNotFound);
        foreach (HttpClient other in new[] { ana, caio })
        {
            (HttpStatusCode status, string code) = other == ana
                ? (HttpStatusCode.Forbidden, ApiErrorCodes.NotTeacher)
                : (HttpStatusCode.NotFound, ApiErrorCodes.ClassNotFound);
            await other.PutAsJsonAsync(url, new ClassRequest("Minha", null), Cancel).AssertErrorAsync(status, code);
            await other.DeleteAsync(url, Cancel).AssertErrorAsync(status, code);
            await other.PostAsync(url + "/code", null, Cancel).AssertErrorAsync(status, code);
            await other.PutAsJsonAsync(url + "/teams", new TeamsRequest([]), Cancel).AssertErrorAsync(status, code);
            await other.PostAsJsonAsync(url + "/activities", SchoolClient.Simple, Cancel).AssertErrorAsync(status, code);
            await other.DeleteAsync($"{url}/students/{await bia.IdAsync()}", Cancel).AssertErrorAsync(status, code);
        }

        // Código trocado: o antigo não vale mais.
        Assert.Equal(HttpStatusCode.NoContent, (await prof.PostAsync(url + "/code", null, Cancel)).StatusCode);
        await caio.PostAsJsonAsync("/api/invites/redeem", new RedeemCodeRequest(school.Code), Cancel)
            .AssertErrorAsync(HttpStatusCode.NotFound, ApiErrorCodes.InviteNotFound);

        ClassesResponse mine = (await prof.GetFromJsonAsync<ClassesResponse>("/api/classes", Cancel))!;
        Assert.Equal((2, 0), (Assert.Single(mine.Teaching).Students, mine.Learning.Count));
        ClassesResponse hers = (await ana.GetFromJsonAsync<ClassesResponse>("/api/classes", Cancel))!;
        Assert.Null(Assert.Single(hers.Learning).Live);
        Assert.Empty(hers.Teaching);

        HttpClient visitor = await factory.BrowserAsync();
        await visitor.GetAsync("/api/classes", Cancel).AssertErrorAsync(HttpStatusCode.Unauthorized, ApiErrorCodes.NotSignedIn);
    }

    /// <summary>A planta é da atividade (D87): o aluno a opera, sem gastar os limites dele nem poder tirá-la da turma.</summary>
    [Fact]
    public async Task AStudentsPlant_StartsAsTheActivitySays_AndBelongsToTheActivity()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase(), settings: ("Plants:RunningPlantsPerAccount", "1"));
        HttpClient prof = await factory.SignedInAsync("prof@exemplo.org", name: "Prof. Rita");
        HttpClient ana = await factory.SignedInAsync("ana@exemplo.org", name: "Ana");
        HttpClient bia = await factory.SignedInAsync("bia@exemplo.org", name: "Bia");
        ClassDetails school = await prof.CreateClassAsync();
        await ana.JoinClassAsync(school);
        await bia.JoinClassAsync(school);
        Guid activity = await prof.CreateActivityAsync(school.Id, SchoolClient.Simple with
        {
            Format = AnalogFormats.Counts10000,
            WatchdogEnabled = true,
            InitialFault = new FaultSpec("FT-102", InstrumentFaults.Stuck, Announced: false),
        });

        // Uma planta pessoal aberta não impede a da atividade.
        (await ana.PostAsJsonAsync("/api/plants", new PlantCreateRequest("caldeira", Name: "Minha"), Cancel)).EnsureSuccessStatusCode();
        PlantSummary plant = await ana.OpenAsync(school.Id, activity);
        Assert.Equal(new PlantActivityInfo(school.Id, "Turma A", activity, "Ana", TrialsLocked: false), plant.Activity);
        Assert.Equal((false, 1, true, true), (plant.Mine, plant.People, plant.Recording, plant.Saved));
        PlantInstance running = factory.Running(plant.Id);
        Assert.Equal((AnalogFormat.Counts10000, true, true), (running.Settings.Io.Format, running.Settings.Io.WatchdogEnabled, running.Settings.Io.DiagnosticsEnabled));
        Assert.Equal(("FT-102", TransmitterFault.Stuck, false, "Prof. Rita"), Assert.Single(running.Faults) is var f ? (f.Signal, f.Fault, f.Announced, f.Author) : default);

        // Abrir de novo dá na mesma planta; a da Bia é outra, e uma não vê a outra.
        Assert.Equal(plant.Id, (await ana.OpenAsync(school.Id, activity)).Id);
        PlantSummary other = await bia.OpenAsync(school.Id, activity);
        Assert.NotEqual(plant.Id, other.Id);
        await bia.GetAsync($"/api/plants/{plant.Id}", Cancel).AssertErrorAsync(HttpStatusCode.NotFound, ApiErrorCodes.PlantNotFound);
        PlantSummary[] listed = (await ana.GetFromJsonAsync<PlantSummary[]>("/api/plants", Cancel))!;
        Assert.Equal(2, listed.Length);
        Assert.Equal(plant.Activity, listed.Single(p => p.Id == plant.Id).Activity);

        string url = $"/api/plants/{plant.Id}";
        foreach (bool hibernated in new[] { false, true })
        {
            if (hibernated)
            {
                await ana.HibernateAsync(plant.Id);
            }

            await ana.DeleteAsync(url, Cancel).AssertErrorAsync(HttpStatusCode.Forbidden, ApiErrorCodes.ActivityPlant);
            await ana.PutAsJsonAsync(url, new PlantNameRequest("Minha"), Cancel).AssertErrorAsync(HttpStatusCode.Forbidden, ApiErrorCodes.ActivityPlant);
            await ana.PostAsJsonAsync(url + "/duplicate", new PlantNameRequest("Cópia"), Cancel).AssertErrorAsync(HttpStatusCode.Forbidden, ApiErrorCodes.ActivityPlant);
            await ana.PostAsJsonAsync(url + "/codes", new CreateCodeRequest(true, InviteValidities.Day), Cancel).AssertErrorAsync(HttpStatusCode.Forbidden, ApiErrorCodes.ActivityPlant);
        }

        // Retomada, continua com a falha e sem repetir a configuração inicial.
        Assert.Equal(plant.Id, (await ana.OpenAsync(school.Id, activity)).Id);
        Assert.Single(factory.Running(plant.Id).Faults);
        ActivityInfo info = Assert.Single((await ana.ClassAsync(school.Id)).Activities);
        Assert.Equal((plant.Id, null, null), (info.PlantId!.Value, info.InitialFault, info.Live));
        info = Assert.Single((await prof.ClassAsync(school.Id)).Activities);
        Assert.Equal((2, 2, 2), (info.Groups, info.Plants, info.Live!.Running));
        Assert.Equal("FT-102", info.InitialFault!.Signal);
    }

    [Fact]
    public async Task Teams_ShareOnePlant_AndFollowTheTeacher()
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

        Guid activity = await prof.CreateActivityAsync(school.Id, SchoolClient.Simple with { PerTeam = true });
        await ana.TryOpenAsync(school.Id, activity).AssertErrorAsync(HttpStatusCode.Conflict, ApiErrorCodes.NoTeam);

        string teams = $"/api/classes/{school.Id}/teams";
        Guid idAna = await ana.IdAsync(), idBia = await bia.IdAsync(), idCaio = await caio.IdAsync();
        foreach (TeamsRequest wrong in new TeamsRequest[]
        {
            new(null),
            new([new(null, " ", [idAna])]),
            new([new(null, "Dupla 01", [idAna]), new(null, "dupla 01", [idBia])]),
            new([new(null, "Dupla 01", [idAna]), new(null, "Dupla 02", [idAna])]),
            new([new(null, "Dupla 01", [Guid.NewGuid()])]),
            new([new(Guid.NewGuid(), "Dupla 01", [idAna])]),
        })
        {
            await prof.PutAsJsonAsync(teams, wrong, Cancel).AssertErrorAsync(HttpStatusCode.BadRequest, ApiErrorCodes.InvalidTeams);
        }

        Assert.Equal(HttpStatusCode.NoContent, (await prof.PutAsJsonAsync(teams, new TeamsRequest([new(null, "Dupla 01", [idAna, idBia]), new(null, "Dupla 02", [idCaio])]), Cancel)).StatusCode);
        ClassDetails seen = await ana.ClassAsync(school.Id);
        Assert.Equal(["Ana", "Bia"], seen.Students.Select(s => s.Name));
        Assert.Equal("Dupla 01", Assert.Single(seen.Teams).Name);

        PlantSummary plant = await ana.OpenAsync(school.Id, activity);
        Assert.Equal((plant.Id, "Dupla 01", 2), (await bia.OpenAsync(school.Id, activity)) is var p ? (p.Id, p.Activity!.Group, p.People) : default);
        Assert.NotEqual(plant.Id, (await caio.OpenAsync(school.Id, activity)).Id);

        // Bia troca de equipe com a planta aberta: perde o acesso a uma e ganha à outra, na hora.
        ClassTeamInfo[] now = [.. (await prof.ClassAsync(school.Id)).Teams];
        Assert.All(now, t => Assert.True(t.HasPlants));
        await using PlantSocketClient page = await factory.SocketAsync(bia, plant.Id);
        await page.HelloAsync();
        Assert.Equal(HttpStatusCode.NoContent, (await prof.PutAsJsonAsync(
            teams, new TeamsRequest([new(now[1].Id, "Dupla 02", [idCaio, idBia]), new(now[0].Id, "Dupla 01", [idAna])]), Cancel)).StatusCode);
        Assert.Equal(SocketErrorCodes.AccessRemoved, (await page.NextAsync<SocketErrorMessage>()).Code);
        Assert.Equal("Dupla 02", (await bia.OpenAsync(school.Id, activity)).Activity!.Group);
        await bia.GetAsync($"/api/plants/{plant.Id}", Cancel).AssertErrorAsync(HttpStatusCode.NotFound, ApiErrorCodes.PlantNotFound);

        await prof.PutAsJsonAsync(teams, new TeamsRequest([]), Cancel).AssertErrorAsync(HttpStatusCode.Conflict, ApiErrorCodes.TeamHasPlants);
    }

    [Fact]
    public async Task AnActivity_OpensAndClosesOnTime()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient prof = await factory.SignedInAsync("prof@exemplo.org", name: "Prof. Rita");
        HttpClient ana = await factory.SignedInAsync("ana@exemplo.org", name: "Ana");
        ClassDetails school = await prof.CreateClassAsync();
        await ana.JoinClassAsync(school);
        DateTimeOffset now = DateTimeOffset.FromUnixTimeSeconds(factory.Clock.GetUtcNow().ToUnixTimeSeconds()); // o PostgreSQL guarda microssegundos
        ActivityRequest request = SchoolClient.Simple with { OpensUtc = now.AddHours(1), ClosesUtc = now.AddHours(2) };
        Guid activity = await prof.CreateActivityAsync(school.Id, request);
        await ana.TryOpenAsync(school.Id, activity).AssertErrorAsync(HttpStatusCode.Conflict, ApiErrorCodes.ActivityScheduled);

        factory.Clock.Advance(TimeSpan.FromMinutes(61));
        PlantSummary plant = await ana.OpenAsync(school.Id, activity);
        await using (PlantSocketClient page = await factory.SocketAsync(ana, plant.Id))
        {
            Assert.Null((await page.HelloAsync()).RemainingSeconds);
            factory.Clock.Advance(TimeSpan.FromHours(1));
            Assert.Equal(1, factory.Services.GetRequiredService<InstanceManager>().ExpireIdle());
            Assert.Equal(new SocketErrorMessage(SocketErrorCodes.ActivityClosed, Fatal: true), await page.NextAsync<SocketErrorMessage>());
        }

        await ana.TryOpenAsync(school.Id, activity).AssertErrorAsync(HttpStatusCode.Conflict, ApiErrorCodes.ActivityClosed);
        await using (PlantSocketClient page = await factory.SocketAsync(ana, plant.Id))
        {
            await page.SendAsync(new HelloMessage(PlantSocketProtocol.Version));
            Assert.Equal(new SocketErrorMessage(SocketErrorCodes.ActivityClosed, Fatal: true), await page.ReceiveAsync());
        }

        // Prazo estendido: volta de onde parou. Só o nome e as datas mudam depois de a planta existir.
        string url = $"/api/classes/{school.Id}/activities/{activity}";
        ActivityRequest later = request with { Name = "Malha LIC-101", ClosesUtc = now.AddHours(9) };
        Assert.Equal(HttpStatusCode.NoContent, (await prof.PutAsJsonAsync(url, later, Cancel)).StatusCode);
        await prof.PutAsJsonAsync(url, later with { Format = AnalogFormats.Float32 }, Cancel).AssertErrorAsync(HttpStatusCode.Conflict, ApiErrorCodes.ActivityStarted);
        Assert.Equal(plant.Id, (await ana.OpenAsync(school.Id, activity)).Id);
        Assert.Equal(later.ClosesUtc, factory.Running(plant.Id).ExpiresUtc);
        Assert.Equal(HttpStatusCode.NoContent, (await prof.PutAsJsonAsync(url, later with { ClosesUtc = null }, Cancel)).StatusCode);
        Assert.Null(factory.Running(plant.Id).ExpiresUtc);

        foreach (ActivityRequest wrong in new[]
        {
            request with { Name = "" },
            request with { ClosesUtc = request.OpensUtc },
            request with { ScenarioId = "outro" },
            request with { Format = "bcd" },
            request with { InitialFault = new("FV-101_position", InstrumentFaults.Stuck, true) },
            request with { InitialFault = new("LT-101", "none", true) },
        })
        {
            await prof.PostAsJsonAsync($"/api/classes/{school.Id}/activities", wrong, Cancel).AssertErrorAsync(HttpStatusCode.BadRequest, ApiErrorCodes.InvalidActivity);
        }
    }

    /// <summary>D90: com o diagnóstico desligado pelo professor, nem o bloco nem o CSV entregam a resposta.</summary>
    [Fact]
    public async Task WithDiagnosticsOff_TheStudentCannotTurnItOnNorDownloadTrials_UntilTheEnd()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient prof = await factory.SignedInAsync("prof@exemplo.org", name: "Prof. Rita");
        HttpClient ana = await factory.SignedInAsync("ana@exemplo.org", name: "Ana");
        ClassDetails school = await prof.CreateClassAsync();
        await ana.JoinClassAsync(school);
        DateTimeOffset end = factory.Clock.GetUtcNow().AddHours(1);
        Guid activity = await prof.CreateActivityAsync(school.Id, SchoolClient.Simple with { DiagnosticsEnabled = false, ClosesUtc = end });
        PlantSummary plant = await ana.OpenAsync(school.Id, activity);

        await using (PlantSocketClient page = await factory.SocketAsync(ana, plant.Id))
        {
            await page.HelloAsync();
            await page.SendAsync(new UpdateSettingsCommand(DiagnosticsEnabled: true, UnitId: 7));
            Assert.Equal(SocketErrorCodes.DiagnosticsLocked, (await page.NextAsync<SocketErrorMessage>()).Code);
            await page.SendAsync(new UpdateSettingsCommand(DiagnosticsEnabled: false, UnitId: 8));
            Assert.False((await page.NextAsync<SettingsMessage>(m => m.Settings.UnitId == 8)).Settings.DiagnosticsEnabled);
        }

        string url = $"/api/plants/{plant.Id}";
        TrialSummary trial = Assert.Single((await ana.GetFromJsonAsync<TrialSummary[]>(url + "/trials", Cancel))!);
        await ana.GetAsync($"{url}/trials/{trial.Id}", Cancel).AssertErrorAsync(HttpStatusCode.Forbidden, ApiErrorCodes.TrialsLocked);
        await ana.GetAsync(url + "/recording", Cancel).AssertErrorAsync(HttpStatusCode.Forbidden, ApiErrorCodes.TrialsLocked);
        Assert.Equal(HttpStatusCode.OK, (await prof.GetAsync($"{url}/trials/{trial.Id}", Cancel)).StatusCode);

        factory.Clock.Advance(TimeSpan.FromHours(2));
        factory.Services.GetRequiredService<InstanceManager>().ExpireIdle();
        Assert.Equal(HttpStatusCode.OK, (await ana.GetAsync($"{url}/trials/{trial.Id}", Cancel)).StatusCode);
    }

    [Fact]
    public async Task WhoLeavesTheClass_LosesThePlant_AndGetsItBackByReturning()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient prof = await factory.SignedInAsync("prof@exemplo.org", name: "Prof. Rita");
        HttpClient ana = await factory.SignedInAsync("ana@exemplo.org", name: "Ana");
        ClassDetails school = await prof.CreateClassAsync();
        await ana.JoinClassAsync(school);
        Guid activity = await prof.CreateActivityAsync(school.Id);
        PlantSummary plant = await ana.OpenAsync(school.Id, activity);
        string student = $"/api/classes/{school.Id}/students/{await ana.IdAsync()}";

        Assert.Equal(HttpStatusCode.NoContent, (await prof.DeleteAsync(student, Cancel)).StatusCode);
        await ana.GetAsync($"/api/plants/{plant.Id}", Cancel).AssertErrorAsync(HttpStatusCode.NotFound, ApiErrorCodes.PlantNotFound);
        await ana.TryOpenAsync(school.Id, activity).AssertErrorAsync(HttpStatusCode.NotFound, ApiErrorCodes.ActivityNotFound);
        Assert.Empty((await ana.GetFromJsonAsync<PlantSummary[]>("/api/plants", Cancel))!);
        await prof.DeleteAsync(student, Cancel).AssertErrorAsync(HttpStatusCode.NotFound, ApiErrorCodes.PersonNotFound);

        await ana.JoinClassAsync(school);
        Assert.Equal(HttpStatusCode.OK, (await ana.GetAsync($"/api/plants/{plant.Id}", Cancel)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await ana.DeleteAsync(student, Cancel)).StatusCode); // sai por conta própria
        await ana.GetAsync($"/api/classes/{school.Id}", Cancel).AssertErrorAsync(HttpStatusCode.NotFound, ApiErrorCodes.ClassNotFound);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task DeletingAccountsAndClasses_TakesThePlantsAndTheTrials(bool compact)
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase(), null, AccountsFactory.Compacting(compact));
        HttpClient prof = await factory.SignedInAsync("prof@exemplo.org", name: "Prof. Rita");
        HttpClient ana = await factory.SignedInAsync("ana@exemplo.org", name: "Ana");
        HttpClient bia = await factory.SignedInAsync("bia@exemplo.org", name: "Bia");
        ClassDetails school = await prof.CreateClassAsync();
        ClassDetails second = await prof.CreateClassAsync("Turma B");
        await ana.JoinClassAsync(school);
        await bia.JoinClassAsync(school);
        await bia.JoinClassAsync(second);
        Guid activity = await prof.CreateActivityAsync(school.Id);
        PlantSummary hers = await ana.OpenAsync(school.Id, activity);
        PlantSummary other = await bia.OpenAsync(school.Id, activity);
        PlantSummary inSecond = await bia.OpenAsync(second.Id, await prof.CreateActivityAsync(second.Id));
        if (compact)
        {
            // Cada planta com um ensaio compactado, além do que está sendo gravado.
            foreach (Guid plant in new[] { hers.Id, other.Id, inSecond.Id })
            {
                Assert.True(factory.Running(plant).Restart());
                await factory.WaitForCompactionAsync(plant, running: 1);
            }
        }

        AccountExport export = (await bia.GetFromJsonAsync<AccountExport>("/api/account/export", Cancel))!;
        Assert.Empty(export.Plants);
        Assert.Equal([other.Id, inSecond.Id], export.ActivityPlants.Select(p => p.Id));
        Assert.Equal([("Turma A", false), ("Turma B", false)], export.Classes.Select(c => (c.Name, c.Teaching)));

        // Ana exclui a conta: a planta dela some da turma, com o arquivo.
        await DeleteAccountAsync(ana);
        Assert.Equal([other.Id, inSecond.Id], Running(factory));
        Assert.Empty(Files(factory, hers.Id));
        Assert.Equal(["Bia"], (await prof.ClassAsync(school.Id)).Students.Select(s => s.Name));

        // O professor exclui uma turma e depois a conta, que leva a outra.
        Assert.Equal(HttpStatusCode.NoContent, (await prof.DeleteAsync($"/api/classes/{school.Id}", Cancel)).StatusCode);
        Assert.Equal([inSecond.Id], Running(factory));
        Assert.Empty(Files(factory, other.Id));
        await DeleteAccountAsync(prof);
        Assert.Empty(Running(factory));
        Assert.Empty(Files(factory, inSecond.Id));
        Assert.Empty((await bia.GetFromJsonAsync<ClassesResponse>("/api/classes", Cancel))!.Learning);
        Assert.Empty((await bia.GetFromJsonAsync<PlantSummary[]>("/api/plants", Cancel))!);

        static async Task DeleteAccountAsync(HttpClient browser) =>
            (await browser.PostAsJsonAsync("/api/account/delete", new DeleteAccountRequest("uma senha boa"), Cancel)).EnsureSuccessStatusCode();
        static Guid[] Running(AccountsFactory factory) => [.. factory.Services.GetRequiredService<InstanceManager>().List().Select(p => p.Id)];
        static string[] Files(AccountsFactory factory, Guid plant) => Directory.GetFiles(factory.RecordingDirectory, $"{plant:N}*");
    }

    [Fact]
    public async Task Limits_AreRespected()
    {
        await using var factory = new AccountsFactory(
            postgres.NewDatabase(), settings: [("Plants:ClassesPerAccount", "1"), ("Plants:StudentsPerClass", "1"), ("Plants:ActivitiesPerClass", "1")]);
        HttpClient prof = await factory.SignedInAsync("prof@exemplo.org", name: "Prof. Rita");
        HttpClient ana = await factory.SignedInAsync("ana@exemplo.org", name: "Ana");
        HttpClient bia = await factory.SignedInAsync("bia@exemplo.org", name: "Bia");
        ClassDetails school = await prof.CreateClassAsync();
        await prof.PostAsJsonAsync("/api/classes", new ClassRequest("Outra", null), Cancel).AssertErrorAsync(HttpStatusCode.Conflict, ApiErrorCodes.ClassLimit);
        await prof.PutAsJsonAsync($"/api/classes/{school.Id}", new ClassRequest(new string('x', 81), null), Cancel).AssertErrorAsync(HttpStatusCode.BadRequest, ApiErrorCodes.InvalidClass);
        await ana.JoinClassAsync(school);
        await bia.PostAsJsonAsync("/api/invites/redeem", new RedeemCodeRequest(school.Code), Cancel).AssertErrorAsync(HttpStatusCode.Conflict, ApiErrorCodes.ClassFull);
        await prof.CreateActivityAsync(school.Id);
        await prof.PostAsJsonAsync($"/api/classes/{school.Id}/activities", SchoolClient.Simple, Cancel).AssertErrorAsync(HttpStatusCode.Conflict, ApiErrorCodes.ActivityLimit);
    }
}
