using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace Instrumenta.Accounts.Data;

/// <summary>
/// Banco das contas (PostgreSQL). O esquema muda só por migrações versionadas (RNF09), aplicadas quando o servidor
/// sobe. Para criar uma: <c>dotnet ef migrations add Nome --project src/Instrumenta.Accounts</c>, na pasta
/// <c>server</c>.
/// </summary>
public sealed class AccountsDbContext(DbContextOptions<AccountsDbContext> options)
    : IdentityUserContext<Account, Guid>(options)
{
    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);

        builder.Entity<Account>(account =>
        {
            account.ToTable("accounts");
            account.Property(a => a.DisplayName).HasMaxLength(Account.MaxDisplayNameLength);
            account.Property(a => a.Email).HasMaxLength(Account.MaxEmailLength).IsRequired();
            account.Property(a => a.NormalizedEmail).HasMaxLength(Account.MaxEmailLength).IsRequired();

            // Dados pessoais mínimos (RNF10): sem telefone nem segundo fator. As senhas erradas são contadas em
            // memória (FailedLogins), também para e-mails sem conta.
            account.Ignore(a => a.PhoneNumber);
            account.Ignore(a => a.PhoneNumberConfirmed);
            account.Ignore(a => a.TwoFactorEnabled);
            account.Ignore(a => a.LockoutEnabled);
            account.Ignore(a => a.LockoutEnd);
            account.Ignore(a => a.AccessFailedCount);

            // Um e-mail, uma conta: garantido pelo banco, e não só pela conferência do Identity.
            account.HasIndex(a => a.NormalizedEmail).HasDatabaseName("EmailIndex").IsUnique();
        });
        builder.Entity<IdentityUserClaim<Guid>>().ToTable("account_claims");
        builder.Entity<IdentityUserLogin<Guid>>().ToTable("account_logins");
        builder.Entity<IdentityUserToken<Guid>>().ToTable("account_tokens");
    }
}

/// <summary>Usado só pelo <c>dotnet ef</c>, que não precisa de um banco para gerar uma migração.</summary>
internal sealed class DesignTimeFactory : IDesignTimeDbContextFactory<AccountsDbContext>
{
    public AccountsDbContext CreateDbContext(string[] args) =>
        new(new DbContextOptionsBuilder<AccountsDbContext>().UseNpgsql("Host=localhost").Options);
}
