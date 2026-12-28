using System.Net.Http.Json;
using Instrumenta.Accounts.Data;
using Instrumenta.Contracts;
using Instrumenta.Sessions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Instrumenta.Accounts.Tests;

/// <summary>
/// Critério 7 da Etapa 10: o backup, restaurado num banco vazio, recupera contas e plantas. Usa o <c>pg_dump</c> e o
/// <c>pg_restore</c> com as opções de <c>deploy/backup.sh</c> e <c>deploy/restaurar.sh</c>; os scripts em si rodam no
/// job "Implantação" do CI.
/// </summary>
public sealed class BackupTests(PostgresServer postgres)
{
    private static CancellationToken Cancel => TestContext.Current.CancellationToken;

    [Fact]
    public async Task RestoringTheBackup_InAnEmptyDatabase_BringsAccountsAndPlantsBack()
    {
        string original = "o_" + Guid.NewGuid().ToString("N");
        string restored = "r_" + Guid.NewGuid().ToString("N");
        string dump = Path.Combine(Path.GetTempPath(), original + ".dump");
        try
        {
            Guid plantId;
            PlantState before;
            string counts;
            string savedHash;
            await using (var factory = new AccountsFactory(postgres.ConnectionString(original)))
            {
                await factory.SignedInAsync("bia@exemplo.org", name: "Bia");
                HttpClient ana = await factory.SignedInAsync("ana@exemplo.org");
                HttpResponseMessage created = await ana.PostAsJsonAsync("/api/plants", new PlantCreateRequest("caldeira", Name: "Bancada 3"), Cancel);
                plantId = (await created.Content.ReadFromJsonAsync<PlantSummary>(Cancel))!.Id;
                PlantInstance plant = Instance(factory, plantId);
                while (plant.GetState().StepCount < 60)
                {
                    await Task.Delay(10, Cancel);
                }

                plant.Pause();
                before = plant.GetState();
                (await ana.PostAsync($"/api/plants/{plantId}/hibernate", null, Cancel)).EnsureSuccessStatusCode();
                counts = await CountsAsync(factory);
                savedHash = await HashAsync(factory, plantId);
                await postgres.RunToolAsync("pg_dump", "--format=custom", "--no-owner", "--no-privileges", $"--dbname={original}", $"--file={dump}");
            }

            await postgres.ExecuteAsync($"CREATE DATABASE {restored} ENCODING 'UTF8' TEMPLATE template0");
            await postgres.RunToolAsync(
                "pg_restore", "--exit-on-error", "--single-transaction", "--no-owner", "--no-privileges", $"--dbname={restored}", dump);

            // Outro servidor, como numa VM nova: outra pasta de dados, sem as chaves de sessão nem os ensaios.
            await using var next = new AccountsFactory(postgres.ConnectionString(restored));
            HttpClient browser = await next.BrowserAsync();
            Assert.Equal("2 contas, 1 plantas", counts);
            Assert.Equal(counts, await CountsAsync(next));
            Assert.Equal(savedHash, await HashAsync(next, plantId));

            await next.LogInAsync(browser, "ana@exemplo.org");
            (await browser.PostAsJsonAsync($"/api/plants/{plantId}/open", new PlantOpenRequest(), Cancel)).EnsureSuccessStatusCode();
            PlantInstance again = Instance(next, plantId);
            Assert.Equal(savedHash, again.CaptureState()!.StateHash);
            Assert.Equal(before.StepCount, again.GetState().StepCount);
            Assert.Equal(before.Outputs, again.GetState().Outputs);
        }
        finally
        {
            File.Delete(dump);
        }
    }

    private static PlantInstance Instance(AccountsFactory factory, Guid id)
    {
        Assert.True(factory.Services.GetRequiredService<InstanceManager>().TryGet(id, out PlantInstance? plant));
        return plant;
    }

    private static async Task<string> CountsAsync(AccountsFactory factory)
    {
        using IServiceScope scope = factory.Services.CreateScope();
        AccountsDbContext database = scope.ServiceProvider.GetRequiredService<AccountsDbContext>();
        return $"{await database.Users.CountAsync(Cancel)} contas, {await database.Plants.CountAsync(Cancel)} plantas";
    }

    private static async Task<string> HashAsync(AccountsFactory factory, Guid id)
    {
        using IServiceScope scope = factory.Services.CreateScope();
        AccountsDbContext database = scope.ServiceProvider.GetRequiredService<AccountsDbContext>();
        return (await database.Plants.AsNoTracking().SingleAsync(p => p.Id == id, Cancel)).StateHash!;
    }
}
