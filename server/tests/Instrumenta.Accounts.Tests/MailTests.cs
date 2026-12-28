using System.Globalization;
using Instrumenta.Accounts.Mail;
using Microsoft.Extensions.Logging.Abstractions;

namespace Instrumenta.Accounts.Tests;

public sealed class MailTests
{
    private static CancellationToken Cancel => TestContext.Current.CancellationToken;

    /// <summary>O remetente da VM tem nome e endereço (deploy/instrumenta.env.exemplo).</summary>
    [Fact]
    public void TheSender_CanHaveAName()
    {
        AccountMail mail = MailTexts.Create(
            AccountMailKind.ConfirmEmail, "ana@exemplo.org", "https://site/x#code=1", TimeSpan.FromHours(6), CultureInfo.GetCultureInfo("pt-BR"));

        using MimeKit.MimeMessage message = MailMessages.Create(mail, "Instrumenta <nao-responda@exemplo.org>");

        MimeKit.MailboxAddress sender = Assert.Single(message.From.Mailboxes);
        Assert.Equal(("Instrumenta", "nao-responda@exemplo.org"), (sender.Name, sender.Address));
    }

    [Fact]
    public void EveryMail_HasItsTexts_WithTheLinkAndNoLeftovers()
    {
        foreach (AccountMailKind kind in Enum.GetValues<AccountMailKind>().Where(k => k != AccountMailKind.PlantInvite))
        {
            AccountMail mail = MailTexts.Create(kind, "ana@exemplo.org", "https://site/x#code=1", TimeSpan.FromHours(6), CultureInfo.GetCultureInfo("pt-BR"));
            Assert.Contains("Instrumenta", mail.Subject, StringComparison.Ordinal);
            Assert.Contains("\nhttps://site/x#code=1\n", mail.Body, StringComparison.Ordinal);
            Assert.DoesNotContain("{", mail.Body, StringComparison.Ordinal);
            Assert.DoesNotContain("{0}", mail.Html, StringComparison.Ordinal);
            Assert.Equal(kind != AccountMailKind.AlreadyRegistered, mail.Body.Contains("por 6 horas", StringComparison.Ordinal));
        }
    }

    /// <summary>Quem convida escreve os nomes: um que pareça um endereço não vai no e-mail do site (D80).</summary>
    [Theory]
    [InlineData("Ana Souza", "Bancada 3", true)]
    [InlineData("J. Silva", "Ensaio 2.", true)]
    [InlineData("Entre em golpe.example", "Bancada 3", false)]
    [InlineData("Ana", "https://golpe", false)]
    [InlineData("Ana", "fale com x@y", false)]
    public void TheInvite_NamesPeople_ButNeverCarriesAnotherAddress(string invitedBy, string plant, bool named)
    {
        AccountMail mail = MailTexts.CreateInvite(
            "bia@exemplo.org", invitedBy, plant, "https://site/plants", TimeSpan.FromDays(7), CultureInfo.GetCultureInfo("pt-BR"));
        Assert.Equal(named, mail.Body.Contains(invitedBy, StringComparison.Ordinal) && mail.Body.Contains(plant, StringComparison.Ordinal));
        Assert.Equal(named, !mail.Body.Contains("Alguém convidou", StringComparison.Ordinal));
        Assert.Contains("por 7 dias", mail.Body, StringComparison.Ordinal);
        Assert.Contains("\nhttps://site/plants\n", mail.Body, StringComparison.Ordinal);
        Assert.DoesNotContain("{", mail.Body, StringComparison.Ordinal);
    }

    /// <summary>O botão e o endereço por extenso levam ao mesmo lugar, e nada além deles leva para fora.</summary>
    [Fact]
    public void TheHtml_HasAButton_AndTheSameLinkWrittenOut()
    {
        const string link = "https://site/x#id=1&code=a-b_c";
        AccountMail mail = MailTexts.Create(
            AccountMailKind.ConfirmEmail, "ana@exemplo.org", link, TimeSpan.FromHours(6), CultureInfo.GetCultureInfo("pt-BR"));

        const string encoded = "https://site/x#id=1&amp;code=a-b_c";
        Assert.Contains($"<a href=\"{encoded}\"", mail.Html, StringComparison.Ordinal);
        Assert.Contains($">{encoded}</p>", mail.Html, StringComparison.Ordinal);
        Assert.Contains(">Confirmar e-mail</a>", mail.Html, StringComparison.Ordinal);
        Assert.Contains("<html lang=\"pt-BR\">", mail.Html, StringComparison.Ordinal);
        Assert.Equal(2, mail.Html!.Split("http").Length - 1); // o botão e o endereço por extenso
        Assert.DoesNotContain("<img", mail.Html, StringComparison.Ordinal);
    }

    [Fact]
    public void TheMessage_GoesInTextAndHtml_IdentifiedByTheSendersDomain()
    {
        AccountMail mail = MailTexts.Create(
            AccountMailKind.ResetPassword, "ana@exemplo.org", "https://site/x#code=1", TimeSpan.FromHours(6), CultureInfo.GetCultureInfo("pt-BR"));

        using MimeKit.MimeMessage message = MailMessages.Create(mail, "Instrumenta <nao-responda@exemplo.org>");

        MimeKit.MultipartAlternative body = Assert.IsType<MimeKit.MultipartAlternative>(message.Body);
        Assert.Equal(["text/plain", "text/html"], body.Select(p => p.ContentType.MimeType));
        Assert.Equal(mail.Body, message.TextBody!.ReplaceLineEndings("\n"));
        Assert.Equal(mail.Html, message.HtmlBody!.ReplaceLineEndings("\n"));
        Assert.EndsWith("@exemplo.org", message.MessageId, StringComparison.Ordinal);
        Assert.Equal("auto-generated", message.Headers[MimeKit.HeaderId.AutoSubmitted]);
    }

    [Fact]
    public async Task ThePickupFolder_GetsWholeMessages()
    {
        string directory = Path.Combine(Path.GetTempPath(), "instrumenta-mail-" + Guid.NewGuid().ToString("N"));
        try
        {
            var transport = new PickupMailTransport(new MailOptions { PickupDirectory = directory }, TimeProvider.System);
            await transport.SendAsync(new AccountMail(AccountMailKind.ConfirmEmail, "ana@exemplo.org", "Olá", "Corpo com acentuação\n"), Cancel);

            using MimeKit.MimeMessage message = await MimeKit.MimeMessage.LoadAsync(Assert.Single(Directory.GetFiles(directory, "*.eml")), Cancel);
            Assert.Equal("Olá", message.Subject);
            Assert.Equal("Corpo com acentuação", message.TextBody?.Trim());
        }
        finally
        {
            Directory.Delete(directory, recursive: true);
        }
    }

    [Fact]
    public async Task TheQueue_LimitsEachAddress_AndSurvivesAFailure()
    {
        var clock = new TestClock();
        var transport = new CapturedMails();
        using var queue = new MailQueue(transport, new AccountsOptions { Limits = new() { MailsPerAddressPerHour = 2 } }, clock, NullLogger<MailQueue>.Instance);
        await queue.StartAsync(Cancel);
        AccountMail To(string address) => new(AccountMailKind.ConfirmEmail, address, "s", "b");

        Assert.True(queue.Enqueue(To("a@x.org")));
        Assert.True(queue.Enqueue(To("A@x.org")));
        Assert.False(queue.Enqueue(To("a@x.org")));
        Assert.True(queue.Enqueue(To("b@x.org")));
        clock.Advance(TimeSpan.FromMinutes(61));
        Assert.True(queue.Enqueue(To("a@x.org")));

        await transport.WaitAsync(AccountMailKind.ConfirmEmail, "a@x.org", count: 2);
        Assert.Equal(4, transport.All.Count);
        await queue.StopAsync(Cancel);
    }

    [Fact]
    public void FailedLogins_BlockThePair_AndNotTheOwnerElsewhere()
    {
        var clock = new TestClock();
        var failures = new FailedLogins(new AccountsOptions(), clock);
        for (int n = 0; n < 5; n++)
        {
            Assert.False(failures.IsBlocked("ana@x.org", "1.1.1.1"));
            failures.Failed("ANA@x.org", "1.1.1.1");
        }

        Assert.True(failures.IsBlocked("ana@x.org", "1.1.1.1"));
        Assert.False(failures.IsBlocked("ana@x.org", "2.2.2.2")); // a dona, em outro lugar

        // Tentativas espalhadas por muitos IPs param no limite geral do e-mail.
        for (int n = 0; n < 95; n++)
        {
            failures.Failed("ana@x.org", $"3.3.3.{n}");
        }

        Assert.True(failures.IsBlocked("ana@x.org", "2.2.2.2"));
        clock.Advance(TimeSpan.FromMinutes(5));
        Assert.False(failures.IsBlocked("ana@x.org", "2.2.2.2"));
    }
}
