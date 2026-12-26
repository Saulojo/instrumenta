using System.Net;
using System.Threading.RateLimiting;
using Instrumenta.Accounts;
using Instrumenta.Contracts;
using Instrumenta.Modbus;

namespace Instrumenta.Server;

/// <summary>Limites por IP das rotas de conta (RNF06), com o limitador do ASP.NET Core.</summary>
internal static class AccountLimits
{
    /// <summary>Login e uso de códigos: contra tentativa e erro.</summary>
    public const string Attempts = "account-attempts";

    /// <summary>Pedidos que mandam e-mail: contra usar o servidor para encher a caixa de alguém.</summary>
    public const string Mail = "account-mail";

    public static IServiceCollection AddAccountLimits(this IServiceCollection services, AccountsOptions options) =>
        services.AddRateLimiter(limiter =>
        {
            limiter.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            limiter.OnRejected = (context, cancellationToken) =>
                new ValueTask(context.HttpContext.Response.WriteAsJsonAsync(new ApiError(ApiErrorCodes.TooManyAttempts), cancellationToken));
            limiter.AddPolicy(Attempts, context => Window(context, options.Limits.AttemptsPerMinute, TimeSpan.FromMinutes(1)));
            limiter.AddPolicy(Mail, context => Window(context, options.Limits.MailRequestsPerHour, TimeSpan.FromHours(1)));
        });

    /// <summary>
    /// De quem é um IP, para os limites: o endereço IPv4, ou a rede /64 do IPv6, que é o que um assinante recebe e
    /// dentro da qual ele troca de endereço à vontade.
    /// </summary>
    public static string ClientKey(HttpContext context)
    {
        if (context.Connection.RemoteIpAddress is not IPAddress remote)
        {
            return "";
        }

        IPAddress address = ModbusTcpServer.Normalize(remote);
        return address.AddressFamily == System.Net.Sockets.AddressFamily.InterNetworkV6
            ? new IPNetwork(new IPAddress([.. address.GetAddressBytes().AsSpan(0, 8), 0, 0, 0, 0, 0, 0, 0, 0]), 64).ToString()
            : address.ToString();
    }

    private static RateLimitPartition<string> Window(HttpContext context, int permits, TimeSpan window) =>
        RateLimitPartition.GetFixedWindowLimiter(ClientKey(context), _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = permits,
            Window = window,
        });
}
