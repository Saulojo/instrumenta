using System.Globalization;
using System.Resources;

namespace Instrumenta.Accounts.Mail;

/// <summary>Que mensagem é: escolhe os textos do arquivo de idioma e aparece no log.</summary>
public enum AccountMailKind
{
    /// <summary>Confirmar o e-mail de uma conta nova.</summary>
    ConfirmEmail,

    /// <summary>Escolher uma senha nova.</summary>
    ResetPassword,

    /// <summary>Alguém tentou criar uma conta com um e-mail que já tem uma.</summary>
    AlreadyRegistered,
}

/// <summary>Um e-mail pronto para enviar, só em texto.</summary>
public sealed record AccountMail(AccountMailKind Kind, string To, string Subject, string Body);

/// <summary>
/// Textos dos e-mails, em <c>Resources/MailTexts.resx</c> (D16; português é a referência, e cada idioma novo é mais
/// um arquivo <c>MailTexts.xx.resx</c>).
/// </summary>
internal static class MailTexts
{
    private static readonly ResourceManager Resources = new("Instrumenta.Accounts.Resources.MailTexts", typeof(MailTexts).Assembly);

    /// <param name="kind">Mensagem.</param>
    /// <param name="to">Destinatário.</param>
    /// <param name="link">Página do site que conclui a ação.</param>
    /// <param name="lifetime">Validade do link.</param>
    /// <param name="culture">Idioma; o que não existir cai no português.</param>
    public static AccountMail Create(
        AccountMailKind kind, string to, string link, TimeSpan lifetime, CultureInfo culture) => new(
            kind,
            to,
            Text($"{kind}_Subject", culture),
            string.Format(culture, Text($"{kind}_Body", culture), link, lifetime.TotalHours).ReplaceLineEndings("\n"));

    private static string Text(string key, CultureInfo culture) =>
        Resources.GetString(key, culture) ?? throw new MissingManifestResourceException($"Texto '{key}' não encontrado.");
}
