using MailKit.Net.Smtp;
using MailKit.Security;
using MimeKit;

namespace Instrumenta.Accounts.Mail;

/// <summary>Entrega um e-mail já escrito.</summary>
public interface IMailTransport
{
    Task SendAsync(AccountMail mail, CancellationToken cancellationToken);
}

/// <summary>Envio por SMTP, sempre com TLS (STARTTLS obrigatório na 587, TLS direto na 465).</summary>
internal sealed class SmtpMailTransport(MailOptions options) : IMailTransport
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);

    public async Task SendAsync(AccountMail mail, CancellationToken cancellationToken)
    {
        using MimeMessage message = MailMessages.Create(mail, options.From);
        using var client = new SmtpClient { Timeout = (int)Timeout.TotalMilliseconds };
        SecureSocketOptions security = options.Port == 465 ? SecureSocketOptions.SslOnConnect : SecureSocketOptions.StartTls;
        await client.ConnectAsync(options.Host, options.Port, security, cancellationToken);
        if (!string.IsNullOrEmpty(options.UserName))
        {
            await client.AuthenticateAsync(options.UserName, options.Password, cancellationToken);
        }

        await client.SendAsync(new MailKit.SendRequest(message), cancellationToken);
        await client.DisconnectAsync(quit: true, cancellationToken);
    }
}

/// <summary>Grava cada mensagem num <c>.eml</c> (desenvolvimento e testes de ponta a ponta); nada sai do computador.</summary>
internal sealed class PickupMailTransport(MailOptions options, TimeProvider time) : IMailTransport
{
    public async Task SendAsync(AccountMail mail, CancellationToken cancellationToken)
    {
        Directory.CreateDirectory(options.PickupDirectory);
        string name = $"{time.GetUtcNow():yyyyMMddTHHmmssfff}-{mail.Kind}-{Guid.NewGuid():N}";
        using MimeMessage message = MailMessages.Create(mail, string.IsNullOrWhiteSpace(options.From) ? "instrumenta@localhost" : options.From);

        // Escreve com outro nome e renomeia: quem lê a pasta nunca vê um arquivo pela metade.
        string temporary = Path.Combine(options.PickupDirectory, name + ".tmp");
        await message.WriteToAsync(temporary, cancellationToken);
        File.Move(temporary, Path.Combine(options.PickupDirectory, name + ".eml"));
    }
}

internal static class MailMessages
{
    public static MimeMessage Create(AccountMail mail, string from)
    {
        var message = new MimeMessage { Subject = mail.Subject, Body = new TextPart("plain") { Text = mail.Body } };
        message.From.Add(MailboxAddress.Parse(from));
        message.To.Add(MailboxAddress.Parse(mail.To));
        return message;
    }
}
