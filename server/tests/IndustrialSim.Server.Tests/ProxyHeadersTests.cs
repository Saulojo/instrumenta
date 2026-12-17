using System.Net;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.TestHost;

namespace IndustrialSim.Server.Tests;

/// <summary>
/// IP real atrás do Caddy (Etapa 9A): os cabeçalhos encaminhados só valem de quem conecta pelo loopback, e só a
/// última entrada, que é a que o Caddy escreveu.
/// </summary>
public class ProxyHeadersTests
{
    private const string RemoteHeader = "X-Test-Remote-Ip";

    private static CancellationToken Cancel => TestContext.Current.CancellationToken;

    /// <summary>
    /// Aplicação mínima com as opções do servidor: um middleware de teste fixa o IP da conexão (o servidor de
    /// teste não tem socket) e a rota devolve o IP e o esquema que o resto do servidor veria.
    /// </summary>
    private static async Task<WebApplication> StartAsync()
    {
        WebApplicationBuilder builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        WebApplication app = builder.Build();
        app.Use((context, next) =>
        {
            context.Connection.RemoteIpAddress = IPAddress.Parse(context.Request.Headers[RemoteHeader].ToString());
            return next(context);
        });
        app.UseForwardedHeaders(ProxyHeaders.CreateOptions());
        app.MapGet("/whoami", (HttpContext context) => $"{context.Connection.RemoteIpAddress} {context.Request.Scheme}");
        await app.StartAsync(Cancel);
        return app;
    }

    private static async Task<string> WhoAmI(WebApplication app, string remote, string? forwardedFor = null, string? forwardedProto = null)
    {
        using HttpClient client = app.GetTestClient();
        using var request = new HttpRequestMessage(HttpMethod.Get, "/whoami");
        request.Headers.Add(RemoteHeader, remote);
        if (forwardedFor is not null)
        {
            request.Headers.Add("X-Forwarded-For", forwardedFor);
        }

        if (forwardedProto is not null)
        {
            request.Headers.Add("X-Forwarded-Proto", forwardedProto);
        }

        using HttpResponseMessage response = await client.SendAsync(request, Cancel);
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadAsStringAsync(Cancel);
    }

    [Theory]
    [InlineData("127.0.0.1")]
    [InlineData("::1")]
    public async Task FromLoopback_TheForwardedAddressAndSchemeWin(string proxy)
    {
        await using WebApplication app = await StartAsync();

        Assert.Equal("203.0.113.7 https", await WhoAmI(app, proxy, "203.0.113.7", "https"));
    }

    [Fact]
    public async Task FromAnotherAddress_TheHeadersAreIgnored()
    {
        await using WebApplication app = await StartAsync();

        Assert.Equal("198.51.100.20 http", await WhoAmI(app, "198.51.100.20", "203.0.113.7", "https"));
    }

    [Fact]
    public async Task OnlyTheLastEntry_TheOneTheProxyWrote_IsUsed()
    {
        await using WebApplication app = await StartAsync();

        // O cliente tentou se passar por 10.0.0.1; o Caddy acrescentou o IP de verdade no fim.
        Assert.Equal("203.0.113.7 http", await WhoAmI(app, "127.0.0.1", "10.0.0.1, 203.0.113.7"));
    }

    [Fact]
    public async Task WithoutHeaders_TheConnectionAddressStays()
    {
        await using WebApplication app = await StartAsync();

        Assert.Equal("127.0.0.1 http", await WhoAmI(app, "127.0.0.1"));
    }
}
