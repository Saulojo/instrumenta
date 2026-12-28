using Instrumenta.Accounts.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Instrumenta.Accounts;

/// <summary>
/// Apaga, de hora em hora, as contas que ninguém confirmou no prazo: não guardar o e-mail de quem talvez nem tenha
/// pedido a conta (RNF10).
/// </summary>
public sealed class UnconfirmedCleanup(
    IServiceScopeFactory scopes,
    AccountsDatabase accounts,
    AccountsOptions options,
    TimeProvider time,
    ILogger<UnconfirmedCleanup> logger) : BackgroundService
{
    private static readonly TimeSpan Interval = TimeSpan.FromHours(1);

    /// <summary>Apaga as vencidas e devolve quantas eram.</summary>
    public async Task<int> RunAsync(CancellationToken cancellationToken)
    {
        await using AsyncServiceScope scope = scopes.CreateAsyncScope();
        AccountsDbContext database = scope.ServiceProvider.GetRequiredService<AccountsDbContext>();
        DateTimeOffset limit = time.GetUtcNow() - options.UnconfirmedAccountLifetime;
        int count = await database.Users.Where(a => !a.EmailConfirmed && a.CreatedUtc < limit).ExecuteDeleteAsync(cancellationToken);
        if (count > 0)
        {
            AccountsLog.UnconfirmedDeleted(logger, count);
        }

        return count;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await accounts.WaitUntilReadyAsync(stoppingToken);
        using var timer = new PeriodicTimer(Interval, time);
        do
        {
            try
            {
                await RunAsync(stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                AccountsLog.CleanupFailed(logger, ex);
            }
        }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }
}
