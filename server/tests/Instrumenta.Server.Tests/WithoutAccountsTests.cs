using System.Net;
using System.Net.Http.Json;
using Instrumenta.Contracts;

namespace Instrumenta.Server.Tests;

/// <summary>Sem banco configurado (Etapa 10), o servidor sobe e funciona só com visitantes.</summary>
public class WithoutAccountsTests
{
    private static CancellationToken Cancel => TestContext.Current.CancellationToken;

    [Fact]
    public async Task TheServerWorks_WithVisitorsOnly()
    {
        using var factory = new SimulationFactory();
        using HttpClient client = factory.CreateClient();

        SessionResponse session = (await client.GetFromJsonAsync<SessionResponse>("/api/account/session", Cancel))!;
        Assert.Equal(AccountsStatuses.Disabled, session.Accounts);
        Assert.False(session.EmailEnabled);
        Assert.Empty(session.Providers);
        Assert.Null(session.Account);

        Assert.Equal(HttpStatusCode.NotFound, (await client.PostAsJsonAsync("/api/account/login", new LoginRequest("a@b.org", "x"), Cancel)).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await client.PostAsJsonAsync("/api/plants", new PlantCreateRequest("caldeira"), Cancel)).StatusCode);
    }
}
