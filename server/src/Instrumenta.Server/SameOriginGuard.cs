using Microsoft.Net.Http.Headers;

namespace Instrumenta.Server;

/// <summary>
/// Recusa pedidos de outros sites que mudam algo ou abrem um WebSocket. O navegador manda sempre o cabeçalho
/// <c>Origin</c> neles; programas (simrun, scripts) não o mandam, e também não carregam a sessão de ninguém. Completa
/// o <c>SameSite=Lax</c> dos cookies, que não vale para o WebSocket em todos os navegadores.
/// </summary>
internal static class SameOriginGuard
{
    public static void UseSameOriginGuard(this IApplicationBuilder app) => app.Use((context, next) =>
    {
        HttpRequest request = context.Request;
        bool safe = HttpMethods.IsGet(request.Method) || HttpMethods.IsHead(request.Method) || HttpMethods.IsOptions(request.Method);
        if ((!safe || context.WebSockets.IsWebSocketRequest)
            && request.Headers.TryGetValue(HeaderNames.Origin, out var origin)
            && !IsSameHost(origin.ToString(), request.Host))
        {
            context.Response.StatusCode = StatusCodes.Status403Forbidden;
            return Task.CompletedTask;
        }

        return next(context);
    });

    /// <summary>
    /// Compara host e porta, e não o esquema: atrás de um proxy que não o informe, o servidor vê <c>http</c>.
    /// </summary>
    private static bool IsSameHost(string origin, HostString host) =>
        Uri.TryCreate(origin, UriKind.Absolute, out Uri? uri)
        && string.Equals(uri.Host, host.Host, StringComparison.OrdinalIgnoreCase)
        && (host.Port is null ? uri.IsDefaultPort : uri.Port == host.Port);
}
