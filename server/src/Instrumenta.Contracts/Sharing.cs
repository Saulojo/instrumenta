namespace Instrumenta.Contracts;

/// <summary>Quem tem acesso a uma planta e os convites ativos (<c>GET /api/plants/{id}/sharing</c>, D46).</summary>
/// <param name="Mine">Se quem pergunta criou a planta: só ele remove pessoas.</param>
/// <param name="People">Pessoas com acesso, quem criou primeiro.</param>
/// <param name="Invites">Convites ainda válidos, o mais novo primeiro.</param>
/// <param name="MaxPeople">Máximo de pessoas por planta.</param>
public sealed record SharingResponse(
    bool Mine,
    IReadOnlyList<PlantPerson> People,
    IReadOnlyList<PlantInviteInfo> Invites,
    int MaxPeople);

/// <summary>Uma pessoa com acesso.</summary>
/// <param name="AccountId">Conta, para remover.</param>
/// <param name="Name">Nome de exibição.</param>
/// <param name="Owner">Se criou a planta.</param>
/// <param name="You">Se é quem pergunta.</param>
public sealed record PlantPerson(Guid AccountId, string Name, bool Owner, bool You);

/// <summary>Um convite ativo.</summary>
/// <param name="Id">Identificador, para revogar.</param>
/// <param name="Code">Código, com o traço; nulo num convite por e-mail.</param>
/// <param name="Email">E-mail convidado; nulo num convite por código e para quem não fez o convite.</param>
/// <param name="SingleUse">Se vale para uma pessoa só.</param>
/// <param name="CreatedBy">Nome de quem convidou.</param>
/// <param name="CreatedUtc">Criação.</param>
/// <param name="ExpiresUtc">Validade; nula para valer até ser revogado.</param>
public sealed record PlantInviteInfo(
    Guid Id,
    string? Code,
    string? Email,
    bool SingleUse,
    string CreatedBy,
    DateTimeOffset CreatedUtc,
    DateTimeOffset? ExpiresUtc);

/// <summary>Validades de um código (T15).</summary>
public static class InviteValidities
{
    public const string Day = "24h";
    public const string Week = "7d";

    /// <summary>Até alguém revogar.</summary>
    public const string UntilRevoked = "revoked";
}

/// <summary>Corpo de <c>POST /api/plants/{id}/codes</c>.</summary>
/// <param name="SingleUse">Se vale para uma pessoa só.</param>
/// <param name="Validity">Validade (<see cref="InviteValidities"/>).</param>
public sealed record CreateCodeRequest(bool SingleUse, string? Validity);

/// <summary>Corpo de <c>POST /api/invites/redeem</c>.</summary>
/// <param name="Code">Código, com ou sem o traço, em maiúsculas ou minúsculas.</param>
public sealed record RedeemCodeRequest(string? Code);

/// <summary>Planta em que a pessoa acaba de entrar.</summary>
public sealed record JoinedPlant(Guid PlantId, string Name);

/// <summary>Um convite por e-mail esperando resposta da conta (<c>GET /api/invites</c>).</summary>
/// <param name="Id">Identificador.</param>
/// <param name="PlantName">Nome da planta.</param>
/// <param name="InvitedBy">Nome de quem convidou.</param>
/// <param name="ExpiresUtc">Validade.</param>
public sealed record ReceivedInvite(Guid Id, string PlantName, string InvitedBy, DateTimeOffset? ExpiresUtc);
