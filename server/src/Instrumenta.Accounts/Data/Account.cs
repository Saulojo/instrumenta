using Microsoft.AspNetCore.Identity;

namespace Instrumenta.Accounts.Data;

/// <summary>
/// Uma conta (D13). Dados pessoais mínimos (RNF10): e-mail e nome de exibição. O nome de usuário do Identity é o
/// próprio e-mail; telefone e segundo fator não são usados.
/// </summary>
public sealed class Account : IdentityUser<Guid>
{
    /// <summary>Tamanho máximo do nome de exibição.</summary>
    public const int MaxDisplayNameLength = 60;

    /// <summary>Tamanho máximo de um endereço de e-mail (RFC 5321, 4.5.3.1.3).</summary>
    public const int MaxEmailLength = 254;

    /// <summary>Nome que colegas e professores veem.</summary>
    public required string DisplayName { get; set; }

    public DateTimeOffset CreatedUtc { get; init; }
}
