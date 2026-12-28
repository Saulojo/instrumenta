using System.Security.Claims;
using Instrumenta.Accounts.Data;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Options;

namespace Instrumenta.Accounts;

/// <summary>
/// Dados da conta que vão no cookie de sessão, para não consultar o banco a cada pedido: o identificador e o nome de
/// exibição, que assina as ações no log de comunicação da planta.
/// </summary>
public static class AccountClaims
{
    private const string DisplayName = "instrumenta:display-name";

    /// <summary>Conta da sessão; nula para visitantes.</summary>
    public static Guid? AccountId(ClaimsPrincipal principal)
    {
        ArgumentNullException.ThrowIfNull(principal);
        return principal.Identity is { IsAuthenticated: true, AuthenticationType: var type } && type == IdentityConstants.ApplicationScheme
            && Guid.TryParse(principal.FindFirstValue(ClaimTypes.NameIdentifier), out Guid id)
                ? id
                : null;
    }

    public static string? Name(ClaimsPrincipal principal) => principal.FindFirstValue(DisplayName);

    internal sealed class Factory(UserManager<Account> users, IOptions<IdentityOptions> options)
        : UserClaimsPrincipalFactory<Account>(users, options)
    {
        protected override async Task<ClaimsIdentity> GenerateClaimsAsync(Account user)
        {
            ClaimsIdentity identity = await base.GenerateClaimsAsync(user);
            identity.AddClaim(new Claim(DisplayName, user.DisplayName));
            return identity;
        }
    }
}
