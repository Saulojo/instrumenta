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

    /// <summary>Alguém convidou a conta para uma planta (D80).</summary>
    PlantInvite,
}

/// <summary>Um e-mail pronto para enviar: em texto e, se houver, também em HTML.</summary>
public sealed record AccountMail(AccountMailKind Kind, string To, string Subject, string Body, string? Html = null);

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
    public static AccountMail Create(AccountMailKind kind, string to, string link, TimeSpan lifetime, CultureInfo culture)
    {
        var content = new MailContent(
            culture.Name,
            Text($"{kind}_Title", culture),
            Text($"{kind}_Intro", culture),
            Text($"{kind}_Action", culture),
            link,
            Text("LinkFallback", culture),
            string.Format(culture, Text($"{kind}_Notes", culture), lifetime.TotalHours),
            Text("Footer", culture));
        return new AccountMail(kind, to, Text($"{kind}_Subject", culture), MailLayout.ToText(content), MailLayout.ToHtml(content));
    }

    /// <summary>
    /// Aviso de convite para uma planta. Os nomes são escritos por quem convida: um que pareça um endereço fica de
    /// fora, para o e-mail do site não levar ninguém a outro lugar.
    /// </summary>
    /// <param name="to">Destinatário.</param>
    /// <param name="invitedBy">Nome de quem convidou.</param>
    /// <param name="plantName">Nome da planta.</param>
    /// <param name="link">Página do site em que o convite é aceito.</param>
    /// <param name="lifetime">Validade do convite.</param>
    /// <param name="culture">Idioma; o que não existir cai no português.</param>
    public static AccountMail CreateInvite(string to, string invitedBy, string plantName, string link, TimeSpan lifetime, CultureInfo culture)
    {
        const string kind = nameof(AccountMailKind.PlantInvite);
        string intro = LooksLikeLink(invitedBy) || LooksLikeLink(plantName)
            ? Text($"{kind}_IntroWithoutNames", culture)
            : string.Format(culture, Text($"{kind}_Intro", culture), invitedBy, plantName);
        var content = new MailContent(
            culture.Name,
            Text($"{kind}_Title", culture),
            intro,
            Text($"{kind}_Action", culture),
            link,
            Text("LinkFallback", culture),
            string.Format(culture, Text($"{kind}_Notes", culture), lifetime.TotalDays),
            Text("Footer", culture));
        return new AccountMail(AccountMailKind.PlantInvite, to, Text($"{kind}_Subject", culture), MailLayout.ToText(content), MailLayout.ToHtml(content));
    }

    /// <summary>Se um programa de e-mail poderia transformar o texto em link: <c>exemplo.org</c>, <c>http:</c>, <c>a@b</c>.</summary>
    internal static bool LooksLikeLink(string text)
    {
        for (int i = 0; i < text.Length; i++)
        {
            if (text[i] is '@' or '/' or ':' || (text[i] == '.' && i > 0 && i + 1 < text.Length && !char.IsWhiteSpace(text[i - 1]) && !char.IsWhiteSpace(text[i + 1])))
            {
                return true;
            }
        }

        return false;
    }

    private static string Text(string key, CultureInfo culture) =>
        Resources.GetString(key, culture) ?? throw new MissingManifestResourceException($"Texto '{key}' não encontrado.");
}
