using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace Instrumenta.Accounts.Data;

/// <summary>
/// Banco das contas (PostgreSQL). O esquema muda só por migrações versionadas (RNF09), aplicadas quando o servidor
/// sobe. Para criar uma: <c>dotnet dotnet-ef migrations add Nome --project src/Instrumenta.Accounts</c>, na pasta
/// <c>server</c>.
/// </summary>
public sealed class AccountsDbContext(DbContextOptions<AccountsDbContext> options)
    : IdentityUserContext<Account, Guid>(options)
{
    public DbSet<SavedPlant> Plants => Set<SavedPlant>();

    public DbSet<SavedTrial> Trials => Set<SavedTrial>();

    public DbSet<PlantMember> PlantMembers => Set<PlantMember>();

    public DbSet<PlantInvite> PlantInvites => Set<PlantInvite>();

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

        // Excluir a conta leva as plantas, e excluir a planta leva os ensaios (os arquivos saem pelo servidor).
        builder.Entity<SavedPlant>(plant =>
        {
            plant.ToTable("plants");
            plant.Property(p => p.Name).HasMaxLength(SavedPlant.MaxNameLength);
            plant.Property(p => p.ScenarioId).HasMaxLength(64);
            plant.Property(p => p.StateHash).HasMaxLength(16);
            plant.HasIndex(p => p.OwnerId);
            plant.HasOne<Account>().WithMany().HasForeignKey(p => p.OwnerId).OnDelete(DeleteBehavior.Cascade);
            plant.HasMany(p => p.Trials).WithOne().HasForeignKey(t => t.PlantId).OnDelete(DeleteBehavior.Cascade);
        });
        builder.Entity<SavedTrial>(trial =>
        {
            trial.ToTable("trials");
            trial.Property(t => t.Id).ValueGeneratedNever();
            trial.Property(t => t.FileName).HasMaxLength(128);
            trial.HasIndex(t => new { t.PlantId, t.FileName }).IsUnique();
        });

        // O acesso e os convites saem com a planta e com a conta: a de quem entrou e a de quem convidou.
        builder.Entity<PlantMember>(member =>
        {
            member.ToTable("plant_members");
            member.HasKey(m => new { m.PlantId, m.AccountId });
            member.HasIndex(m => m.AccountId);
            member.HasOne<SavedPlant>().WithMany(p => p.Members).HasForeignKey(m => m.PlantId).OnDelete(DeleteBehavior.Cascade);
            member.HasOne<Account>().WithMany().HasForeignKey(m => m.AccountId).OnDelete(DeleteBehavior.Cascade);
        });
        builder.Entity<PlantInvite>(invite =>
        {
            invite.ToTable("plant_invites");
            invite.Property(i => i.Id).ValueGeneratedNever();
            invite.Property(i => i.Code).HasMaxLength(InviteCodes.Length);
            invite.Property(i => i.Email).HasMaxLength(Account.MaxEmailLength);
            invite.Property(i => i.NormalizedEmail).HasMaxLength(Account.MaxEmailLength);
            invite.HasIndex(i => i.Code).IsUnique();
            invite.HasIndex(i => new { i.PlantId, i.NormalizedEmail }).IsUnique();
            invite.HasIndex(i => i.NormalizedEmail);
            invite.HasOne<SavedPlant>().WithMany().HasForeignKey(i => i.PlantId).OnDelete(DeleteBehavior.Cascade);
            invite.HasOne<Account>().WithMany().HasForeignKey(i => i.CreatedById).OnDelete(DeleteBehavior.Cascade);
        });
    }
}

/// <summary>Usado só pelo <c>dotnet-ef</c>, que não precisa de um banco para gerar uma migração.</summary>
internal sealed class DesignTimeFactory : IDesignTimeDbContextFactory<AccountsDbContext>
{
    public AccountsDbContext CreateDbContext(string[] args) =>
        new(new DbContextOptionsBuilder<AccountsDbContext>().UseNpgsql("Host=localhost").Options);
}
