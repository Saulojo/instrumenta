using System.Net;
using System.Security.Cryptography;
using System.Text;
using Instrumenta.Accounts;
using Instrumenta.Modbus;
using Instrumenta.Sessions;

namespace Instrumenta.Server;

/// <summary>Limites das plantas (seção <c>Plants</c> do appsettings, Etapa 10, RNF06).</summary>
internal sealed record PlantOptions
{
    public const string SectionName = "Plants";

    /// <summary>Tempo de vida da planta de visitante, mesmo em uso.</summary>
    public TimeSpan VisitorLifetime { get; init; } = TimeSpan.FromMinutes(60);

    /// <summary>Plantas de visitante ao mesmo tempo, por navegador.</summary>
    public int VisitorPlantsPerBrowser { get; init; } = 1;

    /// <summary>Plantas de visitante ao mesmo tempo, por IP; um laboratório inteiro pode sair por um IP só.</summary>
    public int VisitorPlantsPerAddress { get; init; } = 30;

    /// <summary>Plantas salvas por conta.</summary>
    public int SavedPlantsPerAccount { get; init; } = 20;

    /// <summary>Plantas em execução ao mesmo tempo, por conta.</summary>
    public int RunningPlantsPerAccount { get; init; } = 3;

    /// <summary>Ensaios guardados por planta; passando disso, o mais antigo é apagado.</summary>
    public int TrialsPerPlant { get; init; } = 20;

    /// <summary>Intervalo das cópias do estado das plantas em execução, contra uma queda do servidor.</summary>
    public TimeSpan CheckpointInterval { get; init; } = TimeSpan.FromMinutes(1);
}

/// <summary>
/// Quem faz um pedido: uma conta (cookie de sessão) ou um visitante (cookie próprio, dado ao criar a primeira
/// planta). Só o dono usa uma planta; compartilhar chega na Etapa 11.
/// </summary>
/// <param name="AccountId">Conta; nula para visitantes.</param>
/// <param name="Name">Nome de exibição da conta.</param>
/// <param name="VisitorKey">Dono das plantas de visitante deste navegador; nulo se ele nunca criou uma.</param>
/// <param name="Address">IP.</param>
internal sealed record Caller(Guid? AccountId, string? Name, string? VisitorKey, string? Address)
{
    public const string VisitorCookie = "instrumenta.visitor";

    private const string AccountPrefix = "account:";
    private const int TokenBytes = 32;

    /// <summary>Autor das ações no log de comunicação: o nome da conta ou, para visitantes, o IP.</summary>
    public string? Author => Name ?? Address;

    public static string AccountKey(Guid accountId) => $"{AccountPrefix}{accountId:N}";

    /// <summary>Conta dona de uma planta em execução; nula se a planta é de visitante.</summary>
    public static Guid? AccountOf(PlantInstance plant) =>
        plant.OwnerId is string owner && owner.StartsWith(AccountPrefix, StringComparison.Ordinal)
            ? Guid.ParseExact(owner.AsSpan(AccountPrefix.Length), "N")
            : null;

    public bool Owns(PlantInstance plant) =>
        plant.OwnerId is string owner && (owner == VisitorKey || (AccountId is Guid id && owner == AccountKey(id)));

    public static Caller Of(HttpContext context) => new(
        AccountClaims.AccountId(context.User),
        AccountClaims.Name(context.User),
        context.Request.Cookies.TryGetValue(VisitorCookie, out string? token) ? KeyOf(token) : null,
        context.Connection.RemoteIpAddress is IPAddress remote ? ModbusTcpServer.Normalize(remote).ToString() : null);

    /// <summary>O visitante deste navegador, com um cookie novo se ele ainda não tiver um.</summary>
    /// <param name="context">Pedido.</param>
    /// <param name="lifetime">Validade do cookie, renovada a cada planta criada.</param>
    public static string EnsureVisitor(HttpContext context, TimeSpan lifetime)
    {
        string? token = context.Request.Cookies[VisitorCookie];
        string? key = token is null ? null : KeyOf(token);
        if (key is null)
        {
            token = Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(TokenBytes));
            key = KeyOf(token)!;
        }

        context.Response.Cookies.Append(VisitorCookie, token!, new CookieOptions
        {
            HttpOnly = true,
            Secure = context.Request.IsHttps,
            SameSite = SameSiteMode.Lax,
            MaxAge = lifetime,
            IsEssential = true,
        });
        return key;
    }

    /// <summary>
    /// O dono é o hash do cookie: o valor secreto, que dá acesso à planta, não fica na memória nem em log. Nulo se o
    /// valor não tem a forma de um cookie daqui.
    /// </summary>
    private static string? KeyOf(string token) =>
        token.Length == TokenBytes * 2 && token.All(char.IsAsciiHexDigitLower)
            ? "visitor:" + Convert.ToHexStringLower(SHA256.HashData(Encoding.ASCII.GetBytes(token)))
            : null;
}
