namespace Instrumenta.Contracts;

/// <summary>Situação das contas neste servidor.</summary>
public static class AccountsStatuses
{
    /// <summary>Contas funcionando.</summary>
    public const string Enabled = "enabled";

    /// <summary>Servidor sem banco configurado: só visitantes.</summary>
    public const string Disabled = "disabled";

    /// <summary>Banco fora do ar no momento.</summary>
    public const string Unavailable = "unavailable";
}

/// <summary>Quem está usando o site (<c>GET /api/account/session</c>).</summary>
/// <param name="Accounts">Situação das contas (<see cref="AccountsStatuses"/>).</param>
/// <param name="EmailEnabled">Se há cadastro e recuperação por e-mail.</param>
/// <param name="Providers">Provedores de login social configurados: <c>google</c>, <c>microsoft</c> e <c>github</c>.</param>
/// <param name="Account">Conta; nula para visitantes.</param>
public sealed record SessionResponse(
    string Accounts,
    bool EmailEnabled,
    IReadOnlyList<string> Providers,
    AccountSummary? Account);

/// <summary>Conta da sessão.</summary>
/// <param name="Id">Identificador.</param>
/// <param name="Email">E-mail.</param>
/// <param name="DisplayName">Nome de exibição.</param>
public sealed record AccountSummary(Guid Id, string Email, string DisplayName);

/// <summary>Página da conta (<c>GET /api/account</c>).</summary>
/// <param name="Id">Identificador.</param>
/// <param name="Email">E-mail.</param>
/// <param name="DisplayName">Nome de exibição.</param>
/// <param name="CreatedUtc">Criação.</param>
/// <param name="HasPassword">Se entra com senha; falso nas contas só de login social.</param>
/// <param name="Logins">Provedores ligados.</param>
public sealed record AccountDetails(
    Guid Id,
    string Email,
    string DisplayName,
    DateTimeOffset CreatedUtc,
    bool HasPassword,
    IReadOnlyList<string> Logins);

/// <summary>Corpo de <c>POST /api/account/register</c>.</summary>
/// <param name="Email">E-mail, que recebe o link de confirmação.</param>
/// <param name="DisplayName">Nome de exibição.</param>
/// <param name="Password">Senha.</param>
public sealed record RegisterRequest(string? Email, string? DisplayName, string? Password);

/// <summary>Corpo de <c>POST /api/account/login</c>.</summary>
/// <param name="Email">E-mail.</param>
/// <param name="Password">Senha.</param>
/// <param name="Remember">Continuar conectado depois de fechar o navegador; falso é o certo num computador de laboratório.</param>
public sealed record LoginRequest(string? Email, string? Password, bool Remember = false);

/// <summary>Corpo de <c>POST /api/account/resend-confirmation</c> e <c>forgot-password</c>.</summary>
public sealed record EmailRequest(string? Email);

/// <summary>Corpo de <c>POST /api/account/confirm-email</c>, com o que veio no link.</summary>
public sealed record ConfirmEmailRequest(Guid AccountId, string? Code);

/// <summary>Corpo de <c>POST /api/account/reset-password</c>, com o que veio no link.</summary>
public sealed record ResetPasswordRequest(Guid AccountId, string? Code, string? NewPassword);

/// <summary>Corpo de <c>PUT /api/account</c>.</summary>
public sealed record UpdateAccountRequest(string? DisplayName);

/// <summary>Corpo de <c>POST /api/account/change-password</c>.</summary>
/// <param name="CurrentPassword">Senha atual; nula numa conta que ainda não tem senha.</param>
/// <param name="NewPassword">Senha nova.</param>
public sealed record ChangePasswordRequest(string? CurrentPassword, string? NewPassword);

/// <summary>Corpo de <c>POST /api/account/delete</c>.</summary>
/// <param name="Confirmation">A senha; numa conta sem senha, o e-mail dela.</param>
public sealed record DeleteAccountRequest(string? Confirmation);

/// <summary>Tudo o que o servidor guarda sobre a conta (<c>GET /api/account/export</c>, RNF10).</summary>
/// <param name="ExportedUtc">Quando foi exportado.</param>
/// <param name="Account">Dados da conta.</param>
/// <param name="Plants">Plantas salvas.</param>
/// <param name="SharedPlants">Plantas de outras pessoas a que a conta tem acesso.</param>
/// <param name="SentInvites">Convites ativos feitos pela conta.</param>
/// <param name="ReceivedInvites">Convites por e-mail que a conta ainda não respondeu.</param>
/// <param name="Classes">Turmas que a conta criou ou em que é aluna.</param>
/// <param name="ActivityPlants">Plantas de atividades abertas por ela ou pela equipe dela.</param>
public sealed record AccountExport(
    DateTimeOffset ExportedUtc,
    AccountDetails Account,
    IReadOnlyList<ExportedPlant> Plants,
    IReadOnlyList<ExportedSharedPlant> SharedPlants,
    IReadOnlyList<PlantInviteInfo> SentInvites,
    IReadOnlyList<ReceivedInvite> ReceivedInvites,
    IReadOnlyList<ExportedClass> Classes,
    IReadOnlyList<ExportedSharedPlant> ActivityPlants);

/// <summary>Uma planta de outra pessoa em <see cref="AccountExport"/>.</summary>
/// <param name="Id">Identificador.</param>
/// <param name="Name">Nome.</param>
/// <param name="JoinedUtc">Quando a conta ganhou acesso.</param>
public sealed record ExportedSharedPlant(Guid Id, string Name, DateTimeOffset JoinedUtc);

/// <summary>Uma planta salva em <see cref="AccountExport"/>. Os CSV dos ensaios são baixados na página de cada planta.</summary>
/// <param name="Id">Identificador.</param>
/// <param name="Name">Nome.</param>
/// <param name="ScenarioId">Cenário.</param>
/// <param name="CreatedUtc">Criação.</param>
/// <param name="LastActivityUtc">Última atividade.</param>
/// <param name="State">Estado salvo, em JSON; nulo se a planta não tem.</param>
/// <param name="Trials">Ensaios gravados.</param>
public sealed record ExportedPlant(
    Guid Id,
    string Name,
    string ScenarioId,
    DateTimeOffset CreatedUtc,
    DateTimeOffset LastActivityUtc,
    string? State,
    IReadOnlyList<TrialSummary> Trials);
