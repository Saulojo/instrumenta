using Instrumenta.Accounts.Data;
using Instrumenta.Accounts.Mail;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Npgsql;

namespace Instrumenta.Accounts;

/// <summary>Liga as contas ao host: banco, Identity, cookies, login social e e-mail.</summary>
public static class AccountsServices
{
    /// <summary>Menor senha aceita (T13).</summary>
    public const int MinPasswordLength = 10;

    /// <summary>
    /// Registra as contas. Chamar só com <see cref="AccountsOptions.Enabled"/>: sem banco configurado, o servidor
    /// funciona só com visitantes.
    /// </summary>
    public static IServiceCollection AddAccounts(this IServiceCollection services, AccountsOptions options)
    {
        ArgumentNullException.ThrowIfNull(options);
        // Repete o que falhou por conexão: quando o PostgreSQL reinicia, as conexões guardadas morrem, e sem isto o
        // próximo pedido de cada uma falharia. Poucas vezes e com espera curta, para não prender o pedido se ele parou.
        services.AddDbContext<AccountsDbContext>(o => o.UseNpgsql(
            options.ConnectionString, npgsql => npgsql.EnableRetryOnFailure(2, TimeSpan.FromMilliseconds(200), errorCodesToAdd: null)));
        services.AddSingleton<AccountsDatabase>();
        services.AddHostedService(sp => sp.GetRequiredService<AccountsDatabase>());

        IDataProtectionBuilder protection = services.AddDataProtection().SetApplicationName("Instrumenta");
        if (!string.IsNullOrWhiteSpace(options.KeysDirectory))
        {
            protection.PersistKeysToFileSystem(new DirectoryInfo(options.KeysDirectory));
        }

        AuthenticationBuilder authentication = services.AddAuthentication(IdentityConstants.ApplicationScheme);
        authentication.AddIdentityCookies();
        ExternalProviders.Add(authentication, options);
        services.AddAuthorization();

        services.AddIdentityCore<Account>(o =>
            {
                // Comprimento em vez de regras de composição (NIST SP 800-63B, 5.1.1.2).
                o.Password.RequiredLength = MinPasswordLength;
                o.Password.RequiredUniqueChars = 5;
                o.Password.RequireDigit = false;
                o.Password.RequireLowercase = false;
                o.Password.RequireUppercase = false;
                o.Password.RequireNonAlphanumeric = false;
                o.User.RequireUniqueEmail = true;
                o.User.AllowedUserNameCharacters = ""; // o nome de usuário é o e-mail, conferido no AccountService
                o.Lockout.AllowedForNewUsers = false; // FailedLogins conta as senhas erradas
            })
            .AddPasswordValidator<AccountPasswordValidator>()
            .AddEntityFrameworkStores<AccountsDbContext>()
            .AddClaimsPrincipalFactory<AccountClaims.Factory>()
            .AddSignInManager()
            .AddDefaultTokenProviders();

        services.Configure<DataProtectionTokenProviderOptions>(o => o.TokenLifespan = options.EmailLinkLifetime);

        // Uma senha trocada ou uma conta excluída derruba as outras sessões em até um minuto.
        services.Configure<SecurityStampValidatorOptions>(o => o.ValidationInterval = TimeSpan.FromMinutes(1));
        services.ConfigureApplicationCookie(o =>
        {
            o.Cookie.Name = "instrumenta.session";
            o.Cookie.HttpOnly = true;
            o.Cookie.SameSite = SameSiteMode.Lax;
            o.Cookie.SecurePolicy = CookieSecurePolicy.SameAsRequest; // HTTPS em produção, atrás do Caddy
            o.ExpireTimeSpan = TimeSpan.FromDays(14);
            o.SlidingExpiration = true;

            // Uma API responde com o status, e não com um redirecionamento a uma página de login.
            o.Events.OnRedirectToLogin = context => Status(context, StatusCodes.Status401Unauthorized);
            o.Events.OnRedirectToAccessDenied = context => Status(context, StatusCodes.Status403Forbidden);
            o.Events.OnValidatePrincipal = ValidateSessionAsync;
        });
        services.ConfigureExternalCookie(o =>
        {
            o.Cookie.Name = "instrumenta.external";
            o.Cookie.SameSite = SameSiteMode.Lax;
        });

        services.AddSingleton<FailedLogins>();
        services.AddScoped<AccountService>();
        services.AddSingleton<IMailTransport>(sp => string.IsNullOrWhiteSpace(options.Mail.PickupDirectory)
            ? new SmtpMailTransport(options.Mail)
            : new PickupMailTransport(options.Mail, sp.GetRequiredService<TimeProvider>()));
        services.AddSingleton<MailQueue>();
        services.AddHostedService(sp => sp.GetRequiredService<MailQueue>());
        services.AddSingleton<UnconfirmedCleanup>();
        services.AddHostedService(sp => sp.GetRequiredService<UnconfirmedCleanup>());
        return services;
    }

    /// <summary>Se a exceção é o banco fora do ar, e não um erro do programa ou dos dados.</summary>
    public static bool IsDatabaseUnavailable(Exception exception)
    {
        for (Exception? e = exception; e is not null; e = e.InnerException)
        {
            // Sem conexão, ou o servidor recusou a conexão: classe 28 (autenticação), 3D (banco não existe) e 55000
            // (o banco não aceita conexões), além dos erros que o Npgsql marca como passageiros.
            if (e is NpgsqlException and not PostgresException
                || e is PostgresException p && (p.IsTransient
                    || p.SqlState == PostgresErrorCodes.ObjectNotInPrerequisiteState
                    || p.SqlState.StartsWith("28", StringComparison.Ordinal)
                    || p.SqlState.StartsWith("3D", StringComparison.Ordinal)))
            {
                return true;
            }
        }

        return false;
    }

    /// <summary>Avisa no log o que falta para as contas funcionarem por inteiro.</summary>
    public static void WarnAboutMissingSettings(AccountsOptions options, ILogger logger)
    {
        ArgumentNullException.ThrowIfNull(options);
        if (!options.Mail.Enabled)
        {
            AccountsLog.MailDisabled(logger);
        }

        if (string.IsNullOrWhiteSpace(options.PublicUrl))
        {
            AccountsLog.PublicUrlMissing(logger);
        }
    }

    /// <summary>
    /// Confere a sessão com o banco a cada minuto. Com o banco fora do ar, a sessão continua valendo: o cookie é
    /// assinado, e recusá-la derrubaria também as páginas que não usam o banco.
    /// </summary>
    private static async Task ValidateSessionAsync(CookieValidatePrincipalContext context)
    {
        try
        {
            await SecurityStampValidator.ValidatePrincipalAsync(context);
        }
        catch (Exception ex) when (IsDatabaseUnavailable(ex))
        {
            context.ShouldRenew = false;
        }
    }

    private static Task Status(RedirectContext<CookieAuthenticationOptions> context, int status)
    {
        context.Response.StatusCode = status;
        return Task.CompletedTask;
    }
}
