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
        foreach (AccountMailKind kind in Enum.GetValues<AccountMailKind>())
        {
            AccountMail mail = MailTexts.Create(kind, "ana@exemplo.org", "https://site/x#code=1", TimeSpan.FromHours(6), CultureInfo.GetCultureInfo("pt-BR"));
            Assert.Contains("Instrumenta", mail.Subject, StringComparison.Ordinal);
            Assert.Contains("\nhttps://site/x#code=1\n", mail.Body, StringComparison.Ordinal);
            Assert.DoesNotContain("{", mail.Body, StringComparison.Ordinal);
            Assert.Equal(kind != AccountMailKind.AlreadyRegistered, mail.Body.Contains("por 6 horas", StringComparison.Ordinal));
        }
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
