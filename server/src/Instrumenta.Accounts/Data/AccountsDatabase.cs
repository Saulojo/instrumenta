using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Instrumenta.Accounts.Data;

/// <summary>
/// Aplica as migrações quando o servidor sobe. Sem o banco, o servidor sobe do mesmo jeito (as plantas de
/// visitante não dependem dele) e tenta de novo a cada <see cref="RetryDelay"/>; até lá, as contas respondem que
/// estão indisponíveis.
/// </summary>
public sealed class AccountsDatabase(IServiceScopeFactory scopes, TimeProvider time, ILogger<AccountsDatabase> logger) : BackgroundService
{
    public static readonly TimeSpan RetryDelay = TimeSpan.FromSeconds(5);

    private readonly TaskCompletionSource _ready = new(TaskCreationOptions.RunContinuationsAsynchronously);

    /// <summary>Se o esquema está em dia e as contas podem ser usadas.</summary>
    public bool IsReady => _ready.Task.IsCompletedSuccessfully;

    /// <summary>Termina quando o esquema estiver em dia.</summary>
    public Task WaitUntilReadyAsync(CancellationToken cancellationToken) => _ready.Task.WaitAsync(cancellationToken);

    /// <summary>Confere se o banco responde agora; se não, lança a exceção da conexão.</summary>
    public async Task PingAsync(CancellationToken cancellationToken)
    {
        await using AsyncServiceScope scope = scopes.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<AccountsDbContext>().Database.ExecuteSqlRawAsync("SELECT 1", cancellationToken);
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await using AsyncServiceScope scope = scopes.CreateAsyncScope();
                AccountsDbContext database = scope.ServiceProvider.GetRequiredService<AccountsDbContext>();
                await database.Database.MigrateAsync(stoppingToken);
                _ready.TrySetResult();
                AccountsLog.DatabaseReady(logger);
                return;
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                AccountsLog.DatabaseUnavailable(logger, ex, RetryDelay.TotalSeconds);
                await Task.Delay(RetryDelay, time, stoppingToken);
            }
        }
    }
}
