using System.Net;
using System.Net.Http.Json;
using Instrumenta.Accounts.Data;
using Instrumenta.Accounts.Mail;
using Instrumenta.Contracts;
using Instrumenta.Server;
using Instrumenta.Server.Tests;
using Instrumenta.Sessions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Instrumenta.Accounts.Tests;

/// <summary>
/// Critérios 1 e 2 da Etapa 11, pela API e com o banco: quem recebeu acesso faz tudo, menos excluir a planta e remover
/// pessoas; e um convite vencido, revogado ou já usado não dá acesso.
/// </summary>
public sealed class SharingTests(PostgresServer postgres)
{
    private static CancellationToken Cancel => TestContext.Current.CancellationToken;

    private static async Task<PlantSummary> CreatePlantAsync(HttpClient browser, string name = "Bancada 3", bool record = false)
    {
        HttpResponseMessage response = await browser.PostAsJsonAsync("/api/plants", new PlantCreateRequest("caldeira", Record: record, Name: name), Cancel);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<PlantSummary>(Cancel))!;
    }

    private static async Task<PlantInviteInfo> CodeAsync(HttpClient browser, Guid plant, bool singleUse = false, string validity = InviteValidities.Day)
    {
        HttpResponseMessage response = await browser.PostAsJsonAsync($"/api/plants/{plant}/codes", new CreateCodeRequest(singleUse, validity), Cancel);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<PlantInviteInfo>(Cancel))!;
    }

    private static Task<HttpResponseMessage> RedeemAsync(HttpClient browser, string? code) =>
        browser.PostAsJsonAsync("/api/invites/redeem", new RedeemCodeRequest(code), Cancel);

    private static async Task JoinAsync(HttpClient owner, HttpClient guest, Guid plant)
    {
        HttpResponseMessage joined = await RedeemAsync(guest, (await CodeAsync(owner, plant, singleUse: true)).Code);
        Assert.Equal(HttpStatusCode.OK, joined.StatusCode);
        Assert.Equal((RedeemedKinds.Plant, plant), (await joined.Content.ReadFromJsonAsync<RedeemedCode>(Cancel))! is var opened ? (opened.Kind, opened.Id) : default);
    }

    private static async Task<SharingResponse> SharingAsync(HttpClient browser, Guid plant) =>
        (await browser.GetFromJsonAsync<SharingResponse>($"/api/plants/{plant}/sharing", Cancel))!;

    private static async Task<PlantSummary[]> ListAsync(HttpClient browser) => (await browser.GetFromJsonAsync<PlantSummary[]>("/api/plants", Cancel))!;

    private static async Task<ReceivedInvite[]> ReceivedAsync(HttpClient browser) => (await browser.GetFromJsonAsync<ReceivedInvite[]>("/api/invites", Cancel))!;

    private static async Task AssertRefusedAsync(HttpClient browser, string? code, Guid plant)
    {
        HttpResponseMessage response = await RedeemAsync(browser, code);
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal(ApiErrorCodes.InviteNotFound, await AccountsFactory.ErrorAsync(response));
        Assert.Equal(HttpStatusCode.NotFound, (await browser.GetAsync($"/api/plants/{plant}", Cancel)).StatusCode);
        Assert.Empty(await ListAsync(browser));
    }

    private static async Task<Guid> IdAsync(HttpClient browser) => (await AccountsFactory.SessionAsync(browser))!.Id;

    private static InstanceManager Manager(AccountsFactory factory) => factory.Services.GetRequiredService<InstanceManager>();

    /// <summary>Critério 1: cada rota e cada comando, para quem recebeu acesso e para quem não tem.</summary>
    [Fact]
    public async Task AGuest_DoesEverything_ButDeleteThePlantAndRemovePeople()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient ana = await factory.SignedInAsync("ana@exemplo.org", name: "Ana");
        HttpClient bia = await factory.SignedInAsync("bia@exemplo.org", name: "Bia");
        HttpClient caio = await factory.SignedInAsync("caio@exemplo.org", name: "Caio");
        PlantSummary plant = await CreatePlantAsync(ana, record: true);
        await JoinAsync(ana, bia, plant.Id);
        string url = $"/api/plants/{plant.Id}";

        // Lê e opera pela API.
        foreach (string path in new[] { "", "/modbus", "/modbus/writes", "/io-map", "/io-map.csv", "/recording", "/trials", "/sharing" })
        {
            Assert.Equal(HttpStatusCode.OK, (await bia.GetAsync(url + path, Cancel)).StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, (await caio.GetAsync(url + path, Cancel)).StatusCode);
        }

        Assert.Equal(HttpStatusCode.NoContent, (await bia.PostAsJsonAsync(url + "/modbus/masters", new MasterAuthorizeRequest("10.0.0.9"), Cancel)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await caio.PostAsJsonAsync(url + "/modbus/masters", new MasterAuthorizeRequest("10.0.0.8"), Cancel)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await bia.PutAsJsonAsync(url, new PlantNameRequest("Nossa bancada"), Cancel)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await caio.PutAsJsonAsync(url, new PlantNameRequest("Minha"), Cancel)).StatusCode);

        // Opera pela página.
        await using (PlantSocketClient page = await factory.SocketAsync(bia, plant.Id))
        {
            WelcomeMessage welcome = await page.HelloAsync();
            Assert.Equal((false, 2, "Nossa bancada"), (welcome.Plant.Mine, welcome.Plant.People, welcome.Plant.Name));
            await page.SendAsync(new SetDisturbanceCommand("FV-103_command", 0.7));
            await page.SendAsync(new ForceInputCommand(ModbusAreas.InputRegister, "LT-101", 0.1));
            await page.NextAsync<ForcedMessage>(m => m.Inputs.Count == 1);
            await page.SendAsync(new UpdateSettingsCommand(UnitId: 9));
            await page.NextAsync<SettingsMessage>(m => m.Settings.UnitId == 9);
            await page.SendAsync(new PauseCommand());
            await page.NextStateAsync(s => s.Status == PlantStatuses.Paused);
        }

        await using (PlantSocketClient page = await factory.SocketAsync(caio, plant.Id))
        {
            await page.SendAsync(new HelloMessage(PlantSocketProtocol.Version));
            Assert.Equal(new SocketErrorMessage(SocketErrorCodes.PlantNotFound, Fatal: true), await page.ReceiveAsync());
        }

        // Convida, mas não remove ninguém nem exclui a planta.
        Assert.NotNull((await CodeAsync(bia, plant.Id)).Code);
        Assert.Equal(HttpStatusCode.NotFound, (await caio.PostAsJsonAsync(url + "/codes", new CreateCodeRequest(true, InviteValidities.Day), Cancel)).StatusCode);
        await JoinAsync(bia, caio, plant.Id);
        foreach (Guid person in new[] { await IdAsync(ana), await IdAsync(caio) })
        {
            HttpResponseMessage refused = await bia.DeleteAsync($"{url}/people/{person}", Cancel);
            Assert.Equal(HttpStatusCode.Forbidden, refused.StatusCode);
            Assert.Equal(ApiErrorCodes.NotPlantOwner, await AccountsFactory.ErrorAsync(refused));
        }

        HttpResponseMessage deletion = await bia.DeleteAsync(url, Cancel);
        Assert.Equal(HttpStatusCode.Forbidden, deletion.StatusCode);
        Assert.Equal(ApiErrorCodes.NotPlantOwner, await AccountsFactory.ErrorAsync(deletion));
        Assert.Equal(3, (await SharingAsync(ana, plant.Id)).People.Count);
        Assert.Equal(HttpStatusCode.NoContent, (await ana.DeleteAsync(url, Cancel)).StatusCode);
        Assert.Empty(await ListAsync(bia));
    }

    /// <summary>Uma planta hibernada é aberta por quem recebeu acesso, do mesmo estado; a cópia é de quem copia.</summary>
    [Fact]
    public async Task AGuest_OpensAHibernatedPlant_AndOwnsTheCopy()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient ana = await factory.SignedInAsync("ana@exemplo.org", name: "Ana Souza");
        HttpClient bia = await factory.SignedInAsync("bia@exemplo.org", name: "Bia");
        PlantSummary plant = await CreatePlantAsync(ana);
        await JoinAsync(ana, bia, plant.Id);
        Assert.Equal(HttpStatusCode.NoContent, (await bia.PostAsync($"/api/plants/{plant.Id}/hibernate", null, Cancel)).StatusCode);

        PlantSummary listed = Assert.Single(await ListAsync(bia));
        Assert.Equal((PlantStatuses.Hibernated, false, 2, "Ana Souza"), (listed.Status, listed.Mine, listed.People, listed.OwnerName));
        PlantSummary mine = Assert.Single(await ListAsync(ana));
        Assert.Equal((true, 2, null), (mine.Mine, mine.People, mine.OwnerName));

        await using (PlantSocketClient page = await factory.SocketAsync(bia, plant.Id))
        {
            Assert.Equal(plant.ModbusPort, (await page.HelloAsync()).Plant.ModbusPort);
        }

        Assert.Equal(HttpStatusCode.OK, (await ana.GetAsync($"/api/plants/{plant.Id}", Cancel)).StatusCode); // continua da Ana
        HttpResponseMessage duplicated = await bia.PostAsJsonAsync($"/api/plants/{plant.Id}/duplicate", new PlantNameRequest("Cópia"), Cancel);
        PlantSummary copy = (await duplicated.Content.ReadFromJsonAsync<PlantSummary>(Cancel))!;
        Assert.Equal((true, 1), (copy.Mine, copy.People));
        Assert.Equal(plant.Id, Assert.Single(await ListAsync(ana)).Id);
        Assert.Equal(2, (await ListAsync(bia)).Length);
    }

    /// <summary>Critério 2, pelos códigos: vencido, revogado e já usado dão no mesmo erro, e nenhum dá acesso.</summary>
    [Fact]
    public async Task AnExpiredRevokedOrUsedCode_GivesNoAccess()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient ana = await factory.SignedInAsync("ana@exemplo.org");
        HttpClient bia = await factory.SignedInAsync("bia@exemplo.org");
        HttpClient caio = await factory.SignedInAsync("caio@exemplo.org");
        PlantSummary plant = await CreatePlantAsync(ana);
        PlantInviteInfo day = await CodeAsync(ana, plant.Id);
        PlantInviteInfo week = await CodeAsync(ana, plant.Id, validity: InviteValidities.Week);
        PlantInviteInfo forever = await CodeAsync(ana, plant.Id, validity: InviteValidities.UntilRevoked);
        PlantInviteInfo once = await CodeAsync(ana, plant.Id, singleUse: true, InviteValidities.UntilRevoked);
        Assert.Equal((TimeSpan.FromHours(24), TimeSpan.FromDays(7), null), (day.ExpiresUtc - day.CreatedUtc, week.ExpiresUtc - week.CreatedUtc, forever.ExpiresUtc));

        // De 1 uso: serve a quem chega primeiro; repetir por quem já entrou não é erro.
        Assert.Equal(HttpStatusCode.OK, (await RedeemAsync(bia, once.Code!.ToLowerInvariant())).StatusCode);
        await AssertRefusedAsync(caio, once.Code, plant.Id);

        // Vencidos.
        factory.Clock.Advance(TimeSpan.FromHours(23));
        Assert.Contains((await SharingAsync(ana, plant.Id)).Invites, i => i.Id == day.Id);
        factory.Clock.Advance(TimeSpan.FromHours(2));
        await AssertRefusedAsync(caio, day.Code, plant.Id);
        Assert.DoesNotContain((await SharingAsync(ana, plant.Id)).Invites, i => i.Id == day.Id);
        factory.Clock.Advance(TimeSpan.FromDays(7));
        await factory.LogInAsync(caio, "caio@exemplo.org");
        await factory.LogInAsync(ana, "ana@exemplo.org");
        await AssertRefusedAsync(caio, week.Code, plant.Id);

        // Revogado, por quem não o criou.
        await factory.LogInAsync(bia, "bia@exemplo.org");
        Assert.Equal(HttpStatusCode.NoContent, (await bia.DeleteAsync($"/api/plants/{plant.Id}/invites/{forever.Id}", Cancel)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await bia.DeleteAsync($"/api/plants/{plant.Id}/invites/{forever.Id}", Cancel)).StatusCode);
        await AssertRefusedAsync(caio, forever.Code, plant.Id);

        // Errado e malformado.
        await AssertRefusedAsync(caio, "0000-0000", plant.Id);
        await AssertRefusedAsync(caio, "x", plant.Id);
        await AssertRefusedAsync(caio, null, plant.Id);
    }

    [Fact]
    public async Task ASingleUseCode_ServesOnePerson_EvenAtTheSameInstant()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient ana = await factory.SignedInAsync("ana@exemplo.org");
        HttpClient[] guests = [.. await Task.WhenAll(Enumerable.Range(0, 6).Select(n => factory.SignedInAsync($"p{n}@exemplo.org")))];
        PlantSummary plant = await CreatePlantAsync(ana);
        for (int round = 1; round <= 3; round++)
        {
            PlantInviteInfo code = await CodeAsync(ana, plant.Id, singleUse: true);
            HttpResponseMessage[] answers = await Task.WhenAll(guests.Skip(2 * (round - 1)).Take(2).Select(g => RedeemAsync(g, code.Code)));
            Assert.Single(answers, a => a.StatusCode == HttpStatusCode.OK);
            Assert.Single(answers, a => a.StatusCode == HttpStatusCode.NotFound);
            Assert.Equal(1 + round, (await SharingAsync(ana, plant.Id)).People.Count);
        }
    }

    /// <summary>Quem já está na planta não gasta o código de 1 uso.</summary>
    [Fact]
    public async Task SomeoneAlreadyInside_DoesNotSpendTheCode()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient ana = await factory.SignedInAsync("ana@exemplo.org");
        HttpClient bia = await factory.SignedInAsync("bia@exemplo.org");
        PlantSummary plant = await CreatePlantAsync(ana);
        PlantInviteInfo code = await CodeAsync(ana, plant.Id, singleUse: true);
        Assert.Equal(HttpStatusCode.OK, (await RedeemAsync(ana, code.Code)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await RedeemAsync(bia, code.Code)).StatusCode);
        Assert.Equal(2, (await SharingAsync(ana, plant.Id)).People.Count);
    }

    /// <summary>D80: aceita quem é dono do e-mail; a resposta a quem convida não diz se o endereço tem conta.</summary>
    [Fact]
    public async Task AnEmailInvite_IsAcceptedOnlyByItsAccount()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient ana = await factory.SignedInAsync("ana@exemplo.org", name: "Ana");
        HttpClient bia = await factory.SignedInAsync("bia@exemplo.org", name: "Bia");
        HttpClient caio = await factory.SignedInAsync("caio@exemplo.org", name: "Caio");
        PlantSummary plant = await CreatePlantAsync(ana);
        string url = $"/api/plants/{plant.Id}/email-invites";

        HttpResponseMessage known = await ana.PostAsJsonAsync(url, new EmailRequest(" Bia@Exemplo.org "), Cancel);
        HttpResponseMessage unknown = await ana.PostAsJsonAsync(url, new EmailRequest("ninguem@exemplo.org"), Cancel);
        Assert.Equal((HttpStatusCode.Accepted, HttpStatusCode.Accepted), (known.StatusCode, unknown.StatusCode));
        Assert.Equal(await known.Content.ReadAsStringAsync(Cancel), await unknown.Content.ReadAsStringAsync(Cancel));
        AccountMail mail = await factory.Mails.WaitAsync(AccountMailKind.PlantInvite, "bia@exemplo.org");
        Assert.Contains("Ana convidou você para operar a planta “Bancada 3”", mail.Body, StringComparison.Ordinal);
        Assert.Contains($"{AccountsFactory.PublicUrl}/plants\n", mail.Body, StringComparison.Ordinal);

        foreach ((string? email, string error) in new[]
        {
            ("ana@exemplo.org", ApiErrorCodes.InviteOwnEmail), ("sem arroba", ApiErrorCodes.InvalidEmail), (null, ApiErrorCodes.InvalidEmail),
        })
        {
            Assert.Equal(error, await AccountsFactory.ErrorAsync(await ana.PostAsJsonAsync(url, new EmailRequest(email), Cancel)));
        }

        // Outra conta não aceita nem recusa, mesmo sabendo o identificador.
        ReceivedInvite invite = Assert.Single(await ReceivedAsync(bia));
        Assert.Equal(("Bancada 3", "Ana"), (invite.PlantName, invite.InvitedBy));
        Assert.Empty(await ReceivedAsync(caio));
        Assert.Equal(HttpStatusCode.NotFound, (await caio.PostAsync($"/api/invites/{invite.Id}/accept", null, Cancel)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await caio.PostAsync($"/api/invites/{invite.Id}/decline", null, Cancel)).StatusCode);

        // Só quem convidou vê o endereço.
        await JoinAsync(ana, caio, plant.Id);
        Assert.Contains((await SharingAsync(ana, plant.Id)).Invites, i => i.Email == "Bia@Exemplo.org");
        Assert.All((await SharingAsync(caio, plant.Id)).Invites, i => Assert.Null(i.Email));

        Assert.Equal(HttpStatusCode.OK, (await bia.PostAsync($"/api/invites/{invite.Id}/accept", null, Cancel)).StatusCode);
        Assert.Empty(await ReceivedAsync(bia));
        Assert.Equal(["Ana", "Caio", "Bia"], (await SharingAsync(bia, plant.Id)).People.Select(p => p.Name));
        Assert.DoesNotContain(factory.Mails.All, m => m.To == "ninguem@exemplo.org");
    }

    [Fact]
    public async Task AnEmailInvite_CanBeDeclinedRevokedOrExpire_AndServesALaterAccount()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient ana = await factory.SignedInAsync("ana@exemplo.org");
        HttpClient bia = await factory.SignedInAsync("bia@exemplo.org");
        PlantSummary plant = await CreatePlantAsync(ana);
        string url = $"/api/plants/{plant.Id}/email-invites";
        async Task<ReceivedInvite> InviteBiaAsync()
        {
            Assert.Equal(HttpStatusCode.Accepted, (await ana.PostAsJsonAsync(url, new EmailRequest("bia@exemplo.org"), Cancel)).StatusCode);
            return Assert.Single(await ReceivedAsync(bia));
        }

        ReceivedInvite declined = await InviteBiaAsync();
        Assert.Equal(HttpStatusCode.NoContent, (await bia.PostAsync($"/api/invites/{declined.Id}/decline", null, Cancel)).StatusCode);
        Assert.Empty(await ReceivedAsync(bia));

        ReceivedInvite revoked = await InviteBiaAsync();
        Assert.Equal(HttpStatusCode.NoContent, (await ana.DeleteAsync($"/api/plants/{plant.Id}/invites/{revoked.Id}", Cancel)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await bia.PostAsync($"/api/invites/{revoked.Id}/accept", null, Cancel)).StatusCode);

        // Convidar de novo renova a validade, em vez de criar outro.
        await InviteBiaAsync();
        factory.Clock.Advance(TimeSpan.FromDays(4));
        ReceivedInvite renewed = await InviteBiaAsync();
        factory.Clock.Advance(TimeSpan.FromDays(4));
        Assert.Equal(renewed.Id, Assert.Single(await ReceivedAsync(bia)).Id);
        factory.Clock.Advance(TimeSpan.FromDays(4));
        Assert.Empty(await ReceivedAsync(bia));
        Assert.Equal(HttpStatusCode.NotFound, (await bia.PostAsync($"/api/invites/{renewed.Id}/accept", null, Cancel)).StatusCode);
        Assert.Empty(await ListAsync(bia));

        // O vencido some do banco com a limpeza de hora em hora, e o convite espera uma conta criada depois dele.
        await factory.Services.GetRequiredService<UnconfirmedCleanup>().RunAsync(Cancel);
        Assert.Empty(await AccountApiTests.FindAsync(factory.ConnectionString, renewed.Id.ToString()));
        await ana.PostAsJsonAsync(url, new EmailRequest("duda@exemplo.org"), Cancel);
        HttpClient duda = await factory.SignedInAsync("duda@exemplo.org");
        Assert.Single(await ReceivedAsync(duda));
    }

    /// <summary>D82: quem é removido cai na hora, com a página aberta, e não volta com um código que ainda valia.</summary>
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task ARemovedPerson_IsDisconnected_AndTheCodesStopWorking(bool paused)
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient ana = await factory.SignedInAsync("ana@exemplo.org");
        HttpClient bia = await factory.SignedInAsync("bia@exemplo.org");
        HttpClient caio = await factory.SignedInAsync("caio@exemplo.org");
        PlantSummary plant = await CreatePlantAsync(ana);
        string url = $"/api/plants/{plant.Id}";
        PlantInviteInfo open = await CodeAsync(ana, plant.Id, validity: InviteValidities.UntilRevoked);
        await RedeemAsync(bia, open.Code);
        await RedeemAsync(caio, open.Code);
        PlantInviteInfo hers = await CodeAsync(bia, plant.Id);
        await bia.PostAsJsonAsync(url + "/email-invites", new EmailRequest("amiga@exemplo.org"), Cancel);
        await ana.PostAsJsonAsync(url + "/email-invites", new EmailRequest("duda@exemplo.org"), Cancel);

        await using PlantSocketClient page = await factory.SocketAsync(bia, plant.Id);
        await page.HelloAsync();
        await using PlantSocketClient other = await factory.SocketAsync(caio, plant.Id);
        await other.HelloAsync();
        if (paused)
        {
            await page.SendAsync(new PauseCommand());
            await page.NextStateAsync(s => s.Status == PlantStatuses.Paused);
        }

        Assert.Equal(HttpStatusCode.NoContent, (await ana.DeleteAsync($"{url}/people/{await IdAsync(bia)}", Cancel)).StatusCode);
        SocketErrorMessage goodbye = await page.NextAsync<SocketErrorMessage>();
        Assert.Equal(new SocketErrorMessage(SocketErrorCodes.AccessRemoved, Fatal: true), goodbye);
        Assert.Null(await page.ReceiveAsync());
        await other.NextStateAsync();

        await AssertRefusedAsync(bia, open.Code, plant.Id);
        await AssertRefusedAsync(bia, hers.Code, plant.Id);
        Assert.Equal("duda@exemplo.org", Assert.Single((await SharingAsync(ana, plant.Id)).Invites).Email);
        Assert.Equal(HttpStatusCode.NotFound, (await ana.DeleteAsync($"{url}/people/{await IdAsync(bia)}", Cancel)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await ana.DeleteAsync($"{url}/people/{await IdAsync(ana)}", Cancel)).StatusCode); // quem criou não sai
    }

    /// <summary>Um comando que chega depois da remoção não é executado.</summary>
    [Fact]
    public async Task ARemovedPerson_CommandsNothing()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient ana = await factory.SignedInAsync("ana@exemplo.org");
        HttpClient bia = await factory.SignedInAsync("bia@exemplo.org");
        PlantSummary plant = await CreatePlantAsync(ana);
        await JoinAsync(ana, bia, plant.Id);
        await using PlantSocketClient page = await factory.SocketAsync(bia, plant.Id);
        await page.HelloAsync();
        Assert.True(Manager(factory).TryGet(plant.Id, out PlantInstance? running));
        await bia.DeleteAsync($"/api/plants/{plant.Id}/people/{await IdAsync(bia)}", Cancel); // sair, por conta própria
        await page.SendAsync(new PauseCommand());
        Assert.Equal(SocketErrorCodes.AccessRemoved, (await page.NextAsync<SocketErrorMessage>()).Code);
        Assert.Equal(InstanceStatus.Running, running.Status);
        Assert.Empty(await ListAsync(bia));
    }

    /// <summary>O acesso vale depois de hibernar e de reiniciar o servidor, e a remoção também.</summary>
    [Fact]
    public async Task Access_SurvivesHibernation_AndSoDoesItsRemoval()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient ana = await factory.SignedInAsync("ana@exemplo.org");
        HttpClient bia = await factory.SignedInAsync("bia@exemplo.org");
        PlantSummary plant = await CreatePlantAsync(ana);
        string url = $"/api/plants/{plant.Id}";
        await JoinAsync(ana, bia, plant.Id);
        await ana.PostAsync(url + "/hibernate", null, Cancel);
        await ana.PostAsJsonAsync(url + "/open", new PlantOpenRequest(), Cancel);
        Assert.Equal(HttpStatusCode.OK, (await bia.GetAsync(url, Cancel)).StatusCode); // sem reabrir ela mesma
        await ana.PostAsync(url + "/hibernate", null, Cancel);
        await ana.DeleteAsync($"{url}/people/{await IdAsync(bia)}", Cancel);
        await ana.PostAsJsonAsync(url + "/open", new PlantOpenRequest(), Cancel);
        Assert.Equal(HttpStatusCode.NotFound, (await bia.GetAsync(url, Cancel)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await bia.PostAsJsonAsync(url + "/open", new PlantOpenRequest(), Cancel)).StatusCode);
    }

    [Fact]
    public async Task Limits_OfPeopleInvitesAndAttempts()
    {
        await using var factory = new AccountsFactory(
            postgres.NewDatabase(),
            null,
            ("Plants:PeoplePerPlant", "2"),
            ("Plants:InvitesPerPlant", "2"),
            ("Plants:CodeAttemptsPerMinute", "3"),
            ("Plants:EmailInvitesPerHour", "1"),
            ("Plants:RunningPlantsPerAccount", "1"));
        HttpClient ana = await factory.SignedInAsync("ana@exemplo.org");
        HttpClient bia = await factory.SignedInAsync("bia@exemplo.org");
        HttpClient caio = await factory.SignedInAsync("caio@exemplo.org");
        PlantSummary plant = await CreatePlantAsync(ana);
        string url = $"/api/plants/{plant.Id}";

        await ana.PostAsJsonAsync(url + "/email-invites", new EmailRequest("um@exemplo.org"), Cancel);
        HttpResponseMessage tooMany = await ana.PostAsJsonAsync(url + "/email-invites", new EmailRequest("dois@exemplo.org"), Cancel);
        Assert.Equal((HttpStatusCode.TooManyRequests, ApiErrorCodes.TooManyAttempts), (tooMany.StatusCode, await AccountsFactory.ErrorAsync(tooMany)));
        PlantInviteInfo code = await CodeAsync(ana, plant.Id);
        HttpResponseMessage third = await ana.PostAsJsonAsync(url + "/codes", new CreateCodeRequest(false, InviteValidities.Day), Cancel);
        Assert.Equal((HttpStatusCode.Conflict, ApiErrorCodes.InviteLimit), (third.StatusCode, await AccountsFactory.ErrorAsync(third)));
        Assert.Equal(HttpStatusCode.BadRequest, (await ana.PostAsJsonAsync(url + "/codes", new CreateCodeRequest(false, "1 ano"), Cancel)).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await RedeemAsync(bia, code.Code)).StatusCode);
        HttpResponseMessage full = await RedeemAsync(caio, code.Code);
        Assert.Equal((HttpStatusCode.Conflict, ApiErrorCodes.PlantFull), (full.StatusCode, await AccountsFactory.ErrorAsync(full)));
        await RedeemAsync(caio, "0000-0000");
        await RedeemAsync(caio, "0000-0001");
        HttpResponseMessage guessing = await RedeemAsync(caio, code.Code);
        Assert.Equal((HttpStatusCode.TooManyRequests, ApiErrorCodes.TooManyAttempts), (guessing.StatusCode, await AccountsFactory.ErrorAsync(guessing)));

        // O limite de plantas em execução é de quem criou, e a mensagem para quem abre é outra.
        await ana.PostAsync(url + "/hibernate", null, Cancel);
        PlantSummary busy = await CreatePlantAsync(ana, "Outra");
        Assert.True(Manager(factory).TryGet(busy.Id, out PlantInstance? running));
        using IDisposable page = running.AttachClient();
        HttpResponseMessage open = await bia.PostAsJsonAsync(url + "/open", new PlantOpenRequest(), Cancel);
        Assert.Equal((HttpStatusCode.Conflict, ApiErrorCodes.OwnerRunningLimit), (open.StatusCode, await AccountsFactory.ErrorAsync(open)));
    }

    [Fact]
    public async Task Visitors_NeitherShareNorEnter()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient ana = await factory.SignedInAsync("ana@exemplo.org");
        PlantSummary plant = await CreatePlantAsync(ana);
        PlantInviteInfo code = await CodeAsync(ana, plant.Id);
        HttpClient visitor = await factory.BrowserAsync();
        PlantSummary temporary = await CreatePlantAsync(visitor);
        HttpResponseMessage share = await visitor.PostAsJsonAsync($"/api/plants/{temporary.Id}/codes", new CreateCodeRequest(true, InviteValidities.Day), Cancel);
        Assert.Equal((HttpStatusCode.Conflict, ApiErrorCodes.PlantNotSaved), (share.StatusCode, await AccountsFactory.ErrorAsync(share)));
        HttpResponseMessage enter = await RedeemAsync(visitor, code.Code);
        Assert.Equal((HttpStatusCode.Unauthorized, ApiErrorCodes.NotSignedIn), (enter.StatusCode, await AccountsFactory.ErrorAsync(enter)));
        Assert.Equal(HttpStatusCode.Unauthorized, (await visitor.GetAsync("/api/invites", Cancel)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await visitor.GetAsync($"/api/plants/{plant.Id}/sharing", Cancel)).StatusCode);
    }

    /// <summary>RNF10: a exportação leva o compartilhamento, e excluir a conta tira o acesso, os convites e o e-mail.</summary>
    [Fact]
    public async Task DeletingAGuestAccount_RemovesItsAccessAndInvites()
    {
        await using var factory = new AccountsFactory(postgres.NewDatabase());
        HttpClient ana = await factory.SignedInAsync("ana@exemplo.org", name: "Ana");
        HttpClient bia = await factory.SignedInAsync("bia@exemplo.org", name: "Bia Ramos");
        PlantSummary shared = await CreatePlantAsync(ana);
        PlantSummary invited = await CreatePlantAsync(ana, "Outra");
        await JoinAsync(ana, bia, shared.Id);
        await ana.PostAsJsonAsync($"/api/plants/{invited.Id}/email-invites", new EmailRequest("bia@exemplo.org"), Cancel);
        await bia.PostAsJsonAsync($"/api/plants/{shared.Id}/email-invites", new EmailRequest("amiga@exemplo.org"), Cancel);

        AccountExport export = (await bia.GetFromJsonAsync<AccountExport>("/api/account/export", Cancel))!;
        Assert.Empty(export.Plants);
        Assert.Equal((shared.Id, "Bancada 3"), (Assert.Single(export.SharedPlants).Id, export.SharedPlants[0].Name));
        Assert.Equal("amiga@exemplo.org", Assert.Single(export.SentInvites).Email);
        Assert.Equal("Outra", Assert.Single(export.ReceivedInvites).PlantName);

        await using PlantSocketClient page = await factory.SocketAsync(bia, shared.Id);
        await page.HelloAsync();
        Guid account = await IdAsync(bia);
        Assert.Equal(HttpStatusCode.NoContent, (await bia.PostAsJsonAsync("/api/account/delete", new DeleteAccountRequest("uma senha boa"), Cancel)).StatusCode);
        Assert.Equal(SocketErrorCodes.AccessRemoved, (await page.NextAsync<SocketErrorMessage>()).Code);
        Assert.Empty(await AccountApiTests.FindAsync(factory.ConnectionString, "bia@exemplo.org", "BIA@EXEMPLO.ORG", "amiga@exemplo.org", "Bia Ramos", account.ToString()));
        Assert.Single((await SharingAsync(ana, shared.Id)).People);
        using IServiceScope scope = factory.Services.CreateScope();
        Assert.Empty(await scope.ServiceProvider.GetRequiredService<AccountsDbContext>().PlantInvites.ToListAsync(Cancel));
    }
}
