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

    /// <summary>Pessoas com acesso a uma planta, contando quem a criou (D79).</summary>
    public int PeoplePerPlant { get; init; } = 20;

    /// <summary>Convites ativos por planta, por código ou por e-mail.</summary>
    public int InvitesPerPlant { get; init; } = 20;

    /// <summary>Validade de um convite por e-mail (D80).</summary>
    public TimeSpan EmailInviteLifetime { get; init; } = TimeSpan.FromDays(7);

    /// <summary>Convites por e-mail feitos por uma conta, por hora.</summary>
    public int EmailInvitesPerHour { get; init; } = 20;

    /// <summary>Tentativas de código por conta e por minuto: contra tentativa e erro (D81).</summary>
    public int CodeAttemptsPerMinute { get; init; } = 10;

    /// <summary>Turmas criadas por uma conta (D95).</summary>
    public int ClassesPerAccount { get; init; } = 10;

    /// <summary>Alunos por turma (D95).</summary>
    public int StudentsPerClass { get; init; } = 60;

    /// <summary>Atividades por turma (D95).</summary>
    public int ActivitiesPerClass { get; init; } = 20;
}

/// <summary>
/// Quem faz um pedido: uma conta (cookie de sessão) ou um visitante (cookie próprio, dado ao criar a primeira
/// planta). Usam uma planta quem a criou e, se ela é salva, as contas que receberam acesso (D46).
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

    /// <summary>Dono das plantas de uma atividade: nenhuma conta (D87).</summary>
    public static string ActivityKey(Guid activityId) => $"activity:{activityId:N}";

    /// <summary>Conta dona de uma planta em execução; nula se a planta é de visitante ou de uma atividade.</summary>
    public static Guid? AccountOf(PlantInstance plant) =>
        plant.OwnerId is string owner ? AccountOf(owner) : null;

    /// <summary>Conta de uma chave de <see cref="AccountKey"/>; nula se ela é de visitante.</summary>
    public static Guid? AccountOf(string key) =>
        key.StartsWith(AccountPrefix, StringComparison.Ordinal) ? Guid.ParseExact(key.AsSpan(AccountPrefix.Length), "N") : null;

    /// <summary>Se a conta usa a planta: criou ou recebeu acesso.</summary>
    public static bool HasAccess(PlantInstance plant, Guid accountId)
    {
        string key = AccountKey(accountId);
        return plant.OwnerId == key || plant.IsParticipant(key);
    }

    /// <summary>Se quem pede criou a planta ou recebeu acesso a ela.</summary>
    public bool CanUse(PlantInstance plant) => Owns(plant) || (AccountId is Guid id && HasAccess(plant, id));

    /// <summary>Se quem pede é o professor da turma da planta, que a vê sem comandar (D91).</summary>
    public bool CanObserve(PlantInstance plant) =>
        AccountId is Guid id && plant.Activity?.ObserverId == AccountKey(id) && !CanUse(plant);

    /// <summary>Se quem pede criou a planta.</summary>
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
