using Microsoft.Extensions.Logging;

namespace Instrumenta.Accounts;

/// <summary>Mensagens de log das contas. Nunca levam e-mail, nome ou código: só o identificador da conta (RNF10).</summary>
internal static partial class AccountsLog
{
    [LoggerMessage(EventId = 2000, Level = LogLevel.Information, Message = "Banco das contas pronto.")]
    public static partial void DatabaseReady(ILogger logger);

    [LoggerMessage(EventId = 2001, Level = LogLevel.Error,
        Message = "Banco das contas indisponível; nova tentativa em {RetrySeconds} s. O servidor segue só com visitantes.")]
    public static partial void DatabaseUnavailable(ILogger logger, Exception exception, double retrySeconds);

    [LoggerMessage(EventId = 2002, Level = LogLevel.Information, Message = "Conta {AccountId}: {Event}.")]
    public static partial void AccountEvent(ILogger logger, Guid accountId, string @event);

    [LoggerMessage(EventId = 2003, Level = LogLevel.Information, Message = "{Count} contas nunca confirmadas apagadas.")]
    public static partial void UnconfirmedDeleted(ILogger logger, int count);

    [LoggerMessage(EventId = 2004, Level = LogLevel.Error, Message = "Falha na limpeza das contas nunca confirmadas.")]
    public static partial void CleanupFailed(ILogger logger, Exception exception);

    [LoggerMessage(EventId = 2010, Level = LogLevel.Warning,
        Message = "E-mail ({Kind}) não enviado na tentativa {Attempt} de {MaxAttempts}.")]
    public static partial void MailAttemptFailed(ILogger logger, Exception exception, string kind, int attempt, int maxAttempts);

    [LoggerMessage(EventId = 2011, Level = LogLevel.Warning,
        Message = "Contas ligadas sem envio de e-mail (Accounts:Mail): o cadastro por e-mail fica desligado.")]
    public static partial void MailDisabled(ILogger logger);

    [LoggerMessage(EventId = 2012, Level = LogLevel.Warning,
        Message = "Accounts:PublicUrl vazio: os links dos e-mails usam o endereço de cada requisição. Preencha em produção.")]
    public static partial void PublicUrlMissing(ILogger logger);
}
