using System.Collections.Concurrent;
using System.Threading.Channels;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Instrumenta.Accounts.Mail;

/// <summary>
/// Fila de e-mails, enviados fora da requisição: a resposta do site não espera o SMTP nem revela, pela demora, se um
/// endereço tem conta. Limita as mensagens por endereço e tenta de novo quando o envio falha.
/// </summary>
/// <remarks>A fila é só em memória: um e-mail perdido num reinício é pedido de novo por quem o esperava.</remarks>
public sealed class MailQueue(
    IMailTransport transport,
    AccountsOptions options,
    TimeProvider time,
    ILogger<MailQueue> logger) : BackgroundService
{
    private const int MaxAttempts = 3;
    private static readonly TimeSpan RetryDelay = TimeSpan.FromSeconds(10);
    private static readonly TimeSpan Window = TimeSpan.FromHours(1);

    private readonly Channel<AccountMail> _mails = Channel.CreateBounded<AccountMail>(
        new BoundedChannelOptions(1000) { SingleReader = true, FullMode = BoundedChannelFullMode.DropWrite });

    private readonly ConcurrentDictionary<string, Queue<DateTimeOffset>> _sent = new(StringComparer.OrdinalIgnoreCase);

    /// <summary>Põe na fila; falso (sem aviso a quem pediu) se o endereço já recebeu o limite da última hora.</summary>
    public bool Enqueue(AccountMail mail)
    {
        ArgumentNullException.ThrowIfNull(mail);
        DateTimeOffset now = time.GetUtcNow();
        Forget(now);

        // Os convites, que qualquer conta manda, têm contagem própria: não gastam a dos e-mails de senha (D80).
        string key = mail.Kind == AccountMailKind.PlantInvite ? "invite:" + mail.To : mail.To;
        Queue<DateTimeOffset> times = _sent.GetOrAdd(key, _ => new Queue<DateTimeOffset>());
        lock (times)
        {
            while (times.Count > 0 && now - times.Peek() >= Window)
            {
                times.Dequeue();
            }

            if (times.Count >= options.Limits.MailsPerAddressPerHour)
            {
                return false;
            }

            times.Enqueue(now);
        }

        return _mails.Writer.TryWrite(mail);
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await foreach (AccountMail mail in _mails.Reader.ReadAllAsync(stoppingToken))
        {
            for (int attempt = 1; attempt <= MaxAttempts; attempt++)
            {
                try
                {
                    await transport.SendAsync(mail, stoppingToken);
                    break;
                }
                catch (Exception ex) when (ex is not OperationCanceledException || !stoppingToken.IsCancellationRequested)
                {
                    AccountsLog.MailAttemptFailed(logger, ex, mail.Kind.ToString(), attempt, MaxAttempts);
                    if (attempt < MaxAttempts)
                    {
                        await Task.Delay(RetryDelay * attempt, time, stoppingToken);
                    }
                }
            }
        }
    }

    /// <summary>Esquece os endereços sem envio na última hora, para o dicionário não crescer nem guardar e-mails à toa.</summary>
    private void Forget(DateTimeOffset now)
    {
        foreach ((string address, Queue<DateTimeOffset> times) in _sent)
        {
            bool stale;
            lock (times)
            {
                stale = times.Count == 0 || now - times.Last() >= Window;
            }

            if (stale)
            {
                _sent.TryRemove(address, out _);
            }
        }
    }
}
