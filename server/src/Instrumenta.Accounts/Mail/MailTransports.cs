using MailKit.Net.Smtp;
using MailKit.Security;
using MimeKit;
using MimeKit.Utils;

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
        MimeEntity body = new TextPart("plain") { Text = mail.Body };
        if (mail.Html is not null)
        {
            // Do mais simples para o mais rico: o programa de e-mail mostra o último que souber abrir.
            body = new MultipartAlternative(body, new TextPart("html") { Text = mail.Html });
        }

        var sender = MailboxAddress.Parse(from);
        var message = new MimeMessage { Subject = mail.Subject, Body = body };
        message.From.Add(sender);
        message.To.Add(MailboxAddress.Parse(mail.To));

        // O identificador leva o domínio do remetente, e não o nome da máquina. Mensagem automática (RFC 3834): evita
        // respostas de ausência.
        message.MessageId = MimeUtils.GenerateMessageId(sender.Domain);
        message.Headers.Add(HeaderId.AutoSubmitted, "auto-generated");
        return message;
    }
}
