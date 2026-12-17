using Microsoft.AspNetCore.HttpOverrides;

namespace IndustrialSim.Server;

/// <summary>
/// IP real do navegador atrás do Caddy (D10, Etapa 9A). O Caddy repassa o IP do cliente em
/// <c>X-Forwarded-For</c> e o esquema em <c>X-Forwarded-Proto</c>; o servidor só aceita esses cabeçalhos de quem
/// conecta pelo loopback, que é onde o Caddy está. De qualquer outro endereço, os cabeçalhos são ignorados e vale o
/// IP da conexão, para ninguém se passar por outro IP no log de comunicação e no monitor (D44).
/// </summary>
/// <remarks>
/// Os proxies e redes conhecidos ficam no padrão do ASP.NET Core, que é só o loopback (127.0.0.0/8 e ::1). Só a
/// última entrada do cabeçalho vale (<see cref="ForwardedHeadersOptions.ForwardLimit"/> = 1): é a que o Caddy
/// escreveu. O Modbus não passa pelo Caddy e continua com o IP da própria conexão TCP.
/// </remarks>
internal static class ProxyHeaders
{
    public static ForwardedHeadersOptions CreateOptions() => new()
    {
        ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto,
        ForwardLimit = 1,
    };
}
