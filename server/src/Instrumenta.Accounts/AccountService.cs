using System.Globalization;
using System.Security.Claims;
using Instrumenta.Accounts.Data;
using Instrumenta.Accounts.Mail;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using MimeKit;

namespace Instrumenta.Accounts;

/// <summary>Resultado de uma operação de conta; a API o traduz em código de erro.</summary>
public enum AccountResult
{
    Ok,
    InvalidEmail,
    InvalidDisplayName,
    WeakPassword,
    InvalidCode,
    InvalidCredentials,
    EmailNotConfirmed,
    TooManyAttempts,
    WrongPassword,
    WrongConfirmation,

    /// <summary>O provedor não informou um e-mail que sirva.</summary>
    ExternalEmailMissing,

    /// <summary>Já há uma conta com o e-mail que o provedor informou, e ele não garante o endereço.</summary>
    ExternalEmailInUse,

    /// <summary>A conta do provedor já está ligada a outra conta daqui.</summary>
    ExternalLoginInUse,

    /// <summary>Tirar este login deixaria a conta sem jeito de entrar.</summary>
    LastLogin,
}

/// <summary>
/// Cadastro, entrada e manutenção de contas (D13), sobre o ASP.NET Core Identity. As respostas não revelam se um
/// e-mail tem conta: quem precisa saber é avisado pelo próprio e-mail.
/// </summary>
public sealed class AccountService(
    UserManager<Account> users,
    SignInManager<Account> signIn,
    AccountsDbContext database,
    MailQueue mails,
    FailedLogins failedLogins,
    AccountsOptions options,
    TimeProvider time,
    ILogger<AccountService> logger)
{
    /// <summary>Páginas do site abertas pelos e-mails. O código vai depois do #, que não chega aos logs de acesso.</summary>
    public const string ConfirmEmailPath = "/account/confirm-email";
    public const string ResetPasswordPath = "/account/reset-password";
    public const string SignInPath = "/login";
    public const string MyPlantsPath = "/plants";

    private static readonly Account DummyAccount = new() { DisplayName = "" };

    /// <summary>Hash conferido quando o e-mail não tem conta, para a resposta demorar o mesmo.</summary>
    private static readonly Lazy<string> DummyHash = new(() => new PasswordHasher<Account>().HashPassword(DummyAccount, Guid.NewGuid().ToString()));

    /// <summary>Cria uma conta ainda não confirmada e manda o e-mail de confirmação.</summary>
    /// <remarks>
    /// Um cadastro nunca confirmado pode ser refeito: a senha e o nome novos substituem os antigos e os links
    /// anteriores deixam de valer, senão qualquer um reservaria o e-mail alheio com uma senha que só ele sabe.
    /// </remarks>
    public async Task<AccountResult> RegisterAsync(string? email, string? displayName, string? password, string siteUrl)
    {
        if (NormalizeEmail(email) is not string address)
        {
            return AccountResult.InvalidEmail;
        }

        if (NormalizeDisplayName(displayName) is not string name)
        {
            return AccountResult.InvalidDisplayName;
        }

        Account? existing = await users.FindByEmailAsync(address);
        Account account = existing ?? NewAccount(address, name);
        if (password is null || !await IsPasswordValidAsync(account, password))
        {
            return AccountResult.WeakPassword;
        }

        string hash = users.PasswordHasher.HashPassword(account, password);
        if (existing is { EmailConfirmed: true })
        {
            Send(AccountMailKind.AlreadyRegistered, address, siteUrl + SignInPath);
            return AccountResult.Ok;
        }

        account.PasswordHash = hash;
        if (existing is null)
        {
            if (!await TryCreateAsync(account))
            {
                return AccountResult.Ok; // o mesmo e-mail acabou de ser cadastrado por outro pedido
            }

            AccountsLog.AccountEvent(logger, account.Id, "criada");
        }
        else
        {
            account.DisplayName = name;
            if (!await TakeOverAsync(account))
            {
                return AccountResult.Ok;
            }
        }

        await SendConfirmationAsync(account, siteUrl);
        return AccountResult.Ok;
    }

    /// <summary>Manda outra vez o e-mail de confirmação, se houver uma conta esperando por ele.</summary>
    public async Task ResendConfirmationAsync(string? email, string siteUrl)
    {
        if (NormalizeEmail(email) is string address && await users.FindByEmailAsync(address) is { EmailConfirmed: false } account)
        {
            await SendConfirmationAsync(account, siteUrl);
        }
    }

    public async Task<AccountResult> ConfirmEmailAsync(Guid accountId, string? code)
    {
        if (Decode(code) is not string token
            || await users.FindByIdAsync(accountId.ToString()) is not { } account
            || !(await users.ConfirmEmailAsync(account, token)).Succeeded)
        {
            return AccountResult.InvalidCode;
        }

        AccountsLog.AccountEvent(logger, account.Id, "e-mail confirmado");
        return AccountResult.Ok;
    }

    /// <param name="email">E-mail.</param>
    /// <param name="password">Senha.</param>
    /// <param name="remember">Continuar conectado depois de fechar o navegador.</param>
    /// <param name="address">IP de quem tenta.</param>
    public async Task<AccountResult> LoginAsync(string? email, string? password, bool remember, string address)
    {
        if (string.IsNullOrEmpty(email) || string.IsNullOrEmpty(password) || email.Length > Account.MaxEmailLength)
        {
            return AccountResult.InvalidCredentials;
        }

        email = email.Trim();
        if (failedLogins.IsBlocked(email, address))
        {
            return AccountResult.TooManyAttempts;
        }

        Account? account = await users.FindByEmailAsync(email);
        bool valid;
        if (account?.PasswordHash is null)
        {
            users.PasswordHasher.VerifyHashedPassword(DummyAccount, DummyHash.Value, password);
            valid = false;
        }
        else
        {
            valid = await users.CheckPasswordAsync(account, password);
        }

        if (!valid)
        {
            failedLogins.Failed(email, address);
            return AccountResult.InvalidCredentials;
        }

        failedLogins.Succeeded(email, address);
        if (!account!.EmailConfirmed)
        {
            return AccountResult.EmailNotConfirmed;
        }

        await signIn.SignInAsync(account, isPersistent: remember);
        AccountsLog.AccountEvent(logger, account.Id, "entrou com senha");
        return AccountResult.Ok;
    }

    public Task LogoutAsync() => signIn.SignOutAsync();

    /// <summary>Manda o link para escolher outra senha, se o e-mail tiver conta.</summary>
    public async Task ForgotPasswordAsync(string? email, string siteUrl)
    {
        if (NormalizeEmail(email) is string address && await users.FindByEmailAsync(address) is { } account)
        {
            string code = Encode(await users.GeneratePasswordResetTokenAsync(account));
            Send(AccountMailKind.ResetPassword, account.Email!, $"{siteUrl}{ResetPasswordPath}#id={account.Id}&code={code}");
        }
    }

    /// <summary>Troca a senha com o código do e-mail; as sessões abertas em outros computadores caem.</summary>
    public async Task<AccountResult> ResetPasswordAsync(Guid accountId, string? code, string? newPassword)
    {
        if (Decode(code) is not string token || await users.FindByIdAsync(accountId.ToString()) is not { } account)
        {
            return AccountResult.InvalidCode;
        }

        // Quem abriu o link é dono do endereço: vale como confirmação, e logins ligados antes por outra pessoa saem. Só
        // é gravado se o código valer, junto com a senha.
        bool wasConfirmed = account.EmailConfirmed;
        account.EmailConfirmed = true;
        IdentityResult result = await users.ResetPasswordAsync(account, token, newPassword ?? "");
        if (!result.Succeeded)
        {
            return result.Errors.Any(e => e.Code == nameof(IdentityErrorDescriber.InvalidToken)) ? AccountResult.InvalidCode : AccountResult.WeakPassword;
        }

        if (!wasConfirmed)
        {
            await RemoveLoginsAsync(account);
        }

        AccountsLog.AccountEvent(logger, account.Id, "senha trocada por e-mail");
        return AccountResult.Ok;
    }

    /// <summary>Avisa por e-mail que há um convite para uma planta, se o endereço tiver uma conta confirmada (D80).</summary>
    public async Task SendPlantInviteAsync(string email, string invitedBy, string plantName, TimeSpan lifetime, string siteUrl)
    {
        if (await users.FindByEmailAsync(email) is { EmailConfirmed: true } account)
        {
            mails.Enqueue(MailTexts.CreateInvite(
                account.Email!, invitedBy, plantName, siteUrl + MyPlantsPath, lifetime, CultureInfo.GetCultureInfo("pt-BR")));
        }
    }

    /// <summary>A conta da sessão; nula se não há sessão ou se a conta foi excluída.</summary>
    public Task<Account?> GetAsync(ClaimsPrincipal principal) => users.GetUserAsync(principal);

    /// <summary>Provedores ligados à conta.</summary>
    public async Task<IReadOnlyList<string>> GetLoginsAsync(Account account) =>
        [.. (await users.GetLoginsAsync(account)).Select(l => l.LoginProvider).Order(StringComparer.Ordinal)];

    public async Task<AccountResult> UpdateDisplayNameAsync(Account account, string? displayName)
    {
        ArgumentNullException.ThrowIfNull(account);
        if (NormalizeDisplayName(displayName) is not string name)
        {
            return AccountResult.InvalidDisplayName;
        }

        account.DisplayName = name;
        Check(await users.UpdateAsync(account));
        await signIn.RefreshSignInAsync(account); // o nome vai no cookie
        return AccountResult.Ok;
    }

    /// <summary>Troca a senha, ou cria a primeira de uma conta feita por login social.</summary>
    public async Task<AccountResult> ChangePasswordAsync(Account account, string? currentPassword, string? newPassword)
    {
        ArgumentNullException.ThrowIfNull(account);
        IdentityResult result = account.PasswordHash is null
            ? await users.AddPasswordAsync(account, newPassword ?? "")
            : await users.ChangePasswordAsync(account, currentPassword ?? "", newPassword ?? "");
        if (!result.Succeeded)
        {
            return result.Errors.Any(e => e.Code == nameof(IdentityErrorDescriber.PasswordMismatch)) ? AccountResult.WrongPassword : AccountResult.WeakPassword;
        }

        await signIn.RefreshSignInAsync(account); // a troca derruba as outras sessões, não esta
        AccountsLog.AccountEvent(logger, account.Id, "senha trocada");
        return AccountResult.Ok;
    }

    /// <summary>Confere se quem pede a exclusão é o dono.</summary>
    /// <param name="account">Conta.</param>
    /// <param name="confirmation">A senha; numa conta sem senha, o e-mail dela.</param>
    public async Task<AccountResult> ConfirmDeletionAsync(Account account, string? confirmation)
    {
        ArgumentNullException.ThrowIfNull(account);
        bool confirmed = account.PasswordHash is null
            ? string.Equals(confirmation?.Trim(), account.Email, StringComparison.OrdinalIgnoreCase)
            : await users.CheckPasswordAsync(account, confirmation ?? "");
        return confirmed ? AccountResult.Ok
            : account.PasswordHash is null ? AccountResult.WrongConfirmation : AccountResult.WrongPassword;
    }

    /// <summary>Exclui a conta e, com ela, as plantas salvas e os logins ligados, sem volta (RNF10).</summary>
    public async Task DeleteAsync(Account account)
    {
        ArgumentNullException.ThrowIfNull(account);
        Check(await users.DeleteAsync(account));
        await signIn.SignOutAsync();
        AccountsLog.AccountEvent(logger, account.Id, "excluída pelo dono");
    }

    /// <summary>
    /// Conclui um login social. O mesmo e-mail só junta o login a uma conta existente quando o provedor garante o
    /// endereço; sem essa garantia, a conta nova espera a confirmação por e-mail.
    /// </summary>
    public async Task<AccountResult> ExternalLoginAsync(ExternalLoginInfo info, string siteUrl)
    {
        ArgumentNullException.ThrowIfNull(info);
        Account? account = await users.FindByLoginAsync(info.LoginProvider, info.ProviderKey);
        if (account is null)
        {
            if (NormalizeEmail(info.Principal.FindFirstValue(ClaimTypes.Email)) is not string email)
            {
                return AccountResult.ExternalEmailMissing;
            }

            bool verified = info.Principal.HasClaim(ExternalProviders.VerifiedEmailClaim, "true");
            string name = NormalizeDisplayName(Shorten(info.Principal.FindFirstValue(ClaimTypes.Name))) ?? Shorten(email.Split('@')[0])!;
            account = await users.FindByEmailAsync(email);
            if (account is null)
            {
                account = NewAccount(email, name);
                account.EmailConfirmed = verified;
                if (!await TryCreateAsync(account))
                {
                    return AccountResult.ExternalEmailInUse;
                }

                AccountsLog.AccountEvent(logger, account.Id, $"criada com {info.LoginProvider}");
            }
            else if (!verified)
            {
                return AccountResult.ExternalEmailInUse;
            }
            else if (!account.EmailConfirmed)
            {
                // Cadastro que ninguém confirmou: o dono provado do e-mail fica com a conta, sem a senha de quem a abriu.
                account.DisplayName = name;
                account.PasswordHash = null;
                account.EmailConfirmed = true;
                if (!await TakeOverAsync(account))
                {
                    return AccountResult.ExternalEmailInUse;
                }
            }

            Check(await users.AddLoginAsync(account, info));
        }

        if (!account.EmailConfirmed)
        {
            await SendConfirmationAsync(account, siteUrl);
            return AccountResult.EmailNotConfirmed;
        }

        await signIn.SignInAsync(account, isPersistent: false, info.LoginProvider);
        AccountsLog.AccountEvent(logger, account.Id, $"entrou com {info.LoginProvider}");
        return AccountResult.Ok;
    }

    /// <summary>Liga um login social à conta da sessão.</summary>
    public async Task<AccountResult> LinkAsync(Account account, ExternalLoginInfo info)
    {
        ArgumentNullException.ThrowIfNull(account);
        ArgumentNullException.ThrowIfNull(info);
        Account? owner = await users.FindByLoginAsync(info.LoginProvider, info.ProviderKey);
        if (owner is not null)
        {
            return owner.Id == account.Id ? AccountResult.Ok : AccountResult.ExternalLoginInUse;
        }

        Check(await users.AddLoginAsync(account, info));
        AccountsLog.AccountEvent(logger, account.Id, $"ligou {info.LoginProvider}");
        return AccountResult.Ok;
    }

    /// <summary>Desliga um provedor, desde que sobre outro jeito de entrar.</summary>
    public async Task<AccountResult> UnlinkAsync(Account account, string provider)
    {
        ArgumentNullException.ThrowIfNull(account);
        IList<UserLoginInfo> logins = await users.GetLoginsAsync(account);
        if (account.PasswordHash is null && logins.All(l => l.LoginProvider == provider))
        {
            return AccountResult.LastLogin;
        }

        foreach (UserLoginInfo login in logins.Where(l => l.LoginProvider == provider))
        {
            Check(await users.RemoveLoginAsync(account, login.LoginProvider, login.ProviderKey));
        }

        await signIn.RefreshSignInAsync(account);
        return AccountResult.Ok;
    }

    private Account NewAccount(string email, string displayName) => new()
    {
        Id = Guid.CreateVersion7(),
        Email = email,
        UserName = email,
        DisplayName = displayName,
        CreatedUtc = time.GetUtcNow(),
    };

    /// <summary>Falso se o e-mail foi cadastrado por outro pedido ao mesmo tempo.</summary>
    private async Task<bool> TryCreateAsync(Account account)
    {
        try
        {
            IdentityResult result = await users.CreateAsync(account);
            if (!result.Succeeded && result.Errors.All(e => e.Code is nameof(IdentityErrorDescriber.DuplicateEmail) or nameof(IdentityErrorDescriber.DuplicateUserName)))
            {
                return false;
            }

            Check(result);
            return true;
        }
        catch (DbUpdateException ex) when (ex.InnerException is Npgsql.PostgresException { SqlState: Npgsql.PostgresErrorCodes.UniqueViolation })
        {
            return false;
        }
    }

    /// <summary>
    /// Entrega um cadastro nunca confirmado a quem o refez: tira os logins ligados e invalida links anteriores. Falso
    /// se outro pedido mudou a conta ao mesmo tempo.
    /// </summary>
    private async Task<bool> TakeOverAsync(Account account)
    {
        await RemoveLoginsAsync(account);
        return (await users.UpdateSecurityStampAsync(account)).Succeeded;
    }

    private Task<int> RemoveLoginsAsync(Account account) =>
        database.Set<IdentityUserLogin<Guid>>().Where(l => l.UserId == account.Id).ExecuteDeleteAsync();

    private async Task<bool> IsPasswordValidAsync(Account account, string password)
    {
        foreach (IPasswordValidator<Account> validator in users.PasswordValidators)
        {
            if (!(await validator.ValidateAsync(users, account, password)).Succeeded)
            {
                return false;
            }
        }

        return true;
    }

    private async Task SendConfirmationAsync(Account account, string siteUrl)
    {
        string code = Encode(await users.GenerateEmailConfirmationTokenAsync(account));
        Send(AccountMailKind.ConfirmEmail, account.Email!, $"{siteUrl}{ConfirmEmailPath}#id={account.Id}&code={code}");
    }

    private void Send(AccountMailKind kind, string to, string link) =>
        mails.Enqueue(MailTexts.Create(kind, to, link, options.EmailLinkLifetime, CultureInfo.GetCultureInfo("pt-BR")));

    /// <summary>O endereço, sem espaços em volta; nulo se não é um e-mail simples (<c>nome@dominio.tld</c>).</summary>
    public static string? NormalizeEmail(string? email)
    {
        email = email?.Trim();
        return email is { Length: > 0 and <= Account.MaxEmailLength }
            && MailboxAddress.TryParse(email, out MailboxAddress? mailbox)
            && mailbox.Address == email
            && !email.Any(c => char.IsControl(c) || char.IsWhiteSpace(c))
            && email.LastIndexOf('@') is > 0 and int at
            && email.IndexOf('.', at) is int dot && dot > at + 1 && !email.EndsWith('.')
                ? email
                : null;
    }

    internal static string? NormalizeDisplayName(string? name)
    {
        name = name?.Trim();
        return name is { Length: > 0 and <= Account.MaxDisplayNameLength } && !name.Any(char.IsControl) ? name : null;
    }

    private static string? Shorten(string? name) =>
        name is { Length: > Account.MaxDisplayNameLength } ? name[..Account.MaxDisplayNameLength].Trim() : name;

    // O código do Identity já vem em base64: só troca para a variante de URL, sem codificar de novo, para o link do
    // e-mail não ficar maior do que precisa.
    private static string Encode(string token) => WebEncoders.Base64UrlEncode(Convert.FromBase64String(token));

    private static string? Decode(string? code)
    {
        try
        {
            return string.IsNullOrEmpty(code) || code.Length > 4096 ? null : Convert.ToBase64String(WebEncoders.Base64UrlDecode(code));
        }
        catch (FormatException)
        {
            return null;
        }
    }

    private static void Check(IdentityResult result)
    {
        if (!result.Succeeded)
        {
            throw new InvalidOperationException("O Identity recusou a operação: " + string.Join(", ", result.Errors.Select(e => e.Code)));
        }
    }
}

/// <summary>Recusa senhas longas demais (o hash custa CPU por byte) ou iguais ao próprio e-mail ou nome.</summary>
internal sealed class AccountPasswordValidator : IPasswordValidator<Account>
{
    public const int MaxLength = 128;

    public Task<IdentityResult> ValidateAsync(UserManager<Account> manager, Account user, string? password)
    {
        bool weak = password is null
            || password.Length > MaxLength
            || string.Equals(password, user.Email, StringComparison.OrdinalIgnoreCase)
            || string.Equals(password, user.DisplayName, StringComparison.OrdinalIgnoreCase);
        return Task.FromResult(weak ? IdentityResult.Failed(new IdentityError { Code = "PasswordNotAllowed" }) : IdentityResult.Success);
    }
}
