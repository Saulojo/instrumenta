using System.IO.Compression;
using System.Net;
using System.Net.Http.Json;
using System.Text;
using Instrumenta.Contracts;
using Instrumenta.Sessions;
using Instrumenta.Sessions.Recording;
using Microsoft.Extensions.DependencyInjection;

namespace Instrumenta.Accounts.Tests;

/// <summary>Etapa 12B: compactar os ensaios não muda nada para quem os baixa, e excluir apaga também os compactados.</summary>
public sealed class CompactedTrialsTests(PostgresServer postgres)
{
    private static CancellationToken Cancel => TestContext.Current.CancellationToken;

    /// <summary>Um download: o que chega a quem baixa.</summary>
    private sealed record Download(string Type, string Name, long? Length, byte[] Content);

    /// <summary>
    /// Os mesmos downloads antes e depois da atualização: a lista, o CSV do professor, o do aluno com a atividade aberta e
    /// cada arquivo do ZIP. Depois, excluir a turma não deixa nada no disco.
    /// </summary>
    [Fact]
    public async Task AfterTheUpdate_EveryDownloadIsTheSame_AndDeletingLeavesNothing()
    {
        string connection = postgres.NewDatabase();
        await using var before = new AccountsFactory(connection); // como a versão anterior: só compactaria daqui a 2 minutos
        HttpClient prof = await before.SignedInAsync("prof@exemplo.org", name: "Prof. Rita");
        HttpClient ana = await before.SignedInAsync("ana@exemplo.org", name: "Ana");
        ClassDetails school = await prof.CreateClassAsync();
        await ana.JoinClassAsync(school);
        Guid activity = await prof.CreateActivityAsync(school.Id, SchoolClient.Simple with { InitialFault = new("FT-102", InstrumentFaults.Drift, false) });
        Guid plant = (await ana.OpenAsync(school.Id, activity)).Id;
        await RunAsync(before.Running(plant), 150);
        await ana.HibernateAsync(plant);
        await ana.OpenAsync(school.Id, activity);
        await RunAsync(before.Running(plant), 50);
        await ana.HibernateAsync(plant);
        var own = (await (await ana.PostAsJsonAsync("/api/plants", new PlantCreateRequest("caldeira", Record: true, Name: "Minha"), Cancel))
            .Content.ReadFromJsonAsync<PlantSummary>(Cancel))!;
        await RunAsync(before.Running(own.Id), 50);
        await ana.HibernateAsync(own.Id);
        string zip = $"/api/classes/{school.Id}/activities/{activity}/trials.zip?all=true";

        Dictionary<string, Download> original = await DownloadAllAsync(prof, ana);
        Assert.Equal(6, original.Count); // dois ensaios da atividade, vistos pelos dois, o da planta dela e o ZIP
        Assert.All(Directory.GetFiles(before.RecordingDirectory), f => Assert.EndsWith(".csv", f, StringComparison.Ordinal));
        TrialSummary[] listed = await TrialsAsync(ana, plant);
        await before.StopAsync();

        await using var after = new AccountsFactory(connection, null, AccountsFactory.Compacting(true)) { DataDirectory = before.DataDirectory };
        prof = await after.BrowserAsync();
        ana = await after.BrowserAsync();
        await after.LogInAsync(prof, "prof@exemplo.org");
        await after.LogInAsync(ana, "ana@exemplo.org");
        await after.WaitForCompactionAsync();
        Assert.Equal(3, Directory.GetFiles(after.RecordingDirectory).Length);

        Dictionary<string, Download> compacted = await DownloadAllAsync(prof, ana);
        Assert.Equal(listed, await TrialsAsync(ana, plant));
        Assert.Equal(original.Keys, compacted.Keys);
        foreach ((string address, Download expected) in original)
        {
            Download actual = compacted[address];
            Assert.Equal((expected.Type, expected.Name), (actual.Type, actual.Name));
            if (address == zip)
            {
                Dictionary<string, byte[]> files = Unzip(expected.Content);
                Assert.Equal(files, Unzip(actual.Content));
                Assert.Equal(["Ana - 1.csv", "Ana - 2.csv"], files.Keys);
                continue;
            }

            Assert.Equal(expected.Length, actual.Length);
            Assert.Equal(expected.Content, actual.Content);
            string csv = Encoding.UTF8.GetString(actual.Content);
            Assert.True(after.Services.GetRequiredService<InstanceManager>().Catalog.TryGet("caldeira", out ScenarioEntry? scenario));
            var copy = new StringWriter { NewLine = "\n" };
            Replayer.Replay(new StringReader(csv), scenario.Definition, copy);
            Assert.Equal(csv, copy.ToString());
        }

        Assert.Equal(HttpStatusCode.NoContent, (await ana.DeleteAsync($"/api/plants/{own.Id}", Cancel)).StatusCode);
        Assert.All(Directory.GetFiles(after.RecordingDirectory), f => Assert.Contains(plant.ToString("N"), f, StringComparison.Ordinal));
        Assert.Equal(HttpStatusCode.NoContent, (await prof.DeleteAsync($"/api/classes/{school.Id}", Cancel)).StatusCode);
        Assert.Empty(Directory.GetFiles(after.RecordingDirectory));

        async Task<Dictionary<string, Download>> DownloadAllAsync(HttpClient teacher, HttpClient student)
        {
            var downloads = new Dictionary<string, Download> { [zip] = await DownloadAsync(teacher, zip) };
            foreach ((string who, HttpClient browser, Guid id) in new[] { ("prof", teacher, plant), ("ana", student, plant), ("ana", student, own.Id) })
            {
                foreach (TrialSummary trial in await TrialsAsync(browser, id))
                {
                    Download download = await DownloadAsync(browser, $"/api/plants/{id}/trials/{trial.Id}");
                    downloads[$"{who} {trial.Id}"] = download;

                    // O CSV do aluno sai sem as colunas de falha (D96), menor que o tamanho mostrado.
                    Assert.Equal(who == "ana" && id == plant, download.Length is null);
                    Assert.True(download.Length is null || download.Length == trial.SizeBytes);
                }
            }

            return downloads;
        }
    }

    /// <summary>Um CSV cortado por uma queda no meio de uma linha: o ZIP leva só as linhas inteiras, compactado ou não.</summary>
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task ATrialCutByACrash_IsExportedUpToTheLastWholeLine(bool compact)
    {
        string directory = Path.Combine(Path.GetTempPath(), "instrumenta-zip-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(directory);
        try
        {
            string[] names = [$"{Guid.NewGuid():N}.csv", $"{Guid.NewGuid():N}.csv", $"{Guid.NewGuid():N}.csv"];
            string lines = string.Concat(Enumerable.Range(0, 5_000).Select(n => $"{n},{new string('x', n % 300)}\n"));
            string longTail = new('y', 200_000); // maior que o bloco de leitura
            byte[][] contents = [Encoding.UTF8.GetBytes(lines + longTail), Encoding.UTF8.GetBytes(longTail), Encoding.UTF8.GetBytes(lines)];
            for (int i = 0; i < names.Length; i++)
            {
                if (compact)
                {
                    await using var gzip = new GZipStream(File.Create(Path.Combine(directory, names[i] + ".gz")), CompressionLevel.Fastest);
                    await gzip.WriteAsync(contents[i], Cancel);
                }
                else
                {
                    await File.WriteAllBytesAsync(Path.Combine(directory, names[i]), contents[i], Cancel);
                }
            }

            var store = new RecordingStore(directory, new RecordingCompactionOptions(), Microsoft.Extensions.Logging.Abstractions.NullLogger.Instance);
            using var output = new MemoryStream();
            await Server.TrialArchive.WriteAsync(output, store, [("a.csv", names[0]), ("b.csv", names[1]), ("c.csv", names[2]), ("d.csv", $"{Guid.NewGuid():N}.csv")], Cancel);

            Dictionary<string, byte[]> files = Unzip(output.ToArray());
            Assert.Equal(["a.csv", "b.csv", "c.csv"], files.Keys);
            Assert.Equal([lines, "", lines], files.Values.Select(Encoding.UTF8.GetString));
        }
        finally
        {
            Directory.Delete(directory, recursive: true);
        }
    }

    private static async Task<TrialSummary[]> TrialsAsync(HttpClient browser, Guid plant) =>
        (await browser.GetFromJsonAsync<TrialSummary[]>($"/api/plants/{plant}/trials", Cancel))!;

    private static async Task<Download> DownloadAsync(HttpClient browser, string address)
    {
        HttpResponseMessage response = await browser.GetAsync(address, HttpCompletionOption.ResponseHeadersRead, Cancel);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        long? length = response.Content.Headers.ContentLength;
        return new Download(
            response.Content.Headers.ContentType!.ToString(),
            response.Content.Headers.ContentDisposition!.ToString(),
            length,
            await response.Content.ReadAsByteArrayAsync(Cancel));
    }

    private static Dictionary<string, byte[]> Unzip(byte[] content)
    {
        using var archive = new ZipArchive(new MemoryStream(content));
        return archive.Entries.ToDictionary(e => e.FullName, e =>
        {
            using Stream stream = e.Open();
            using var bytes = new MemoryStream();
            stream.CopyTo(bytes);
            return bytes.ToArray();
        });
    }

    private static async Task RunAsync(PlantInstance plant, long steps)
    {
        long target = plant.GetState().StepCount + steps;
        while (plant.GetState().StepCount < target)
        {
            await Task.Delay(10, Cancel);
        }
    }
}
