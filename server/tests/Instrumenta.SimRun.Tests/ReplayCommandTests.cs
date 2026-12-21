using Instrumenta.Core.Scenarios;
using Instrumenta.IO;
using Instrumenta.Sessions.Recording;

namespace Instrumenta.SimRun.Tests;

/// <summary><c>simrun reproduzir</c>: reproduz uma gravação e compara os SHA-256.</summary>
public sealed class ReplayCommandTests(ITestOutputHelper output) : IDisposable
{
    private readonly string _folder = Directory.CreateTempSubdirectory("simrun-replay-").FullName;

    private static string Caldeira => Path.Combine(AppContext.BaseDirectory, "ProductScenarios", "caldeira", "scenario.json");

    public void Dispose() => Directory.Delete(_folder, recursive: true);

    [Fact]
    public void Replay_OfARecording_GivesAnIdenticalFile()
    {
        string recording = Record(steps: 500);
        string copy = Path.Combine(_folder, "copia.csv");

        var (exit, stdout, stderr) = Invoke("reproduzir", recording, "--cenario", Caldeira, "--saida", copy);

        output.WriteLine(stdout);
        Assert.Equal(SimRunApp.ExitOk, exit);
        Assert.Empty(stderr);
        Assert.Contains("Reproduzidos 500 passos (5 s)", stdout, StringComparison.Ordinal);
        Assert.Contains("idênticos", stdout, StringComparison.Ordinal);
        Assert.Equal(File.ReadAllBytes(recording), File.ReadAllBytes(copy));
    }

    [Fact]
    public void TheRecordingMadeBeforeTheRename_IsReproducedWithTheSameHash()
    {
        // Critério da Etapa N: a gravação feita pelo servidor antes da troca do nome (docs/validacao/etapa-n) é
        // reproduzida depois dela com o mesmo SHA-256.
        string recording = Path.Combine(RepositoryRoot(), "docs", "validacao", "etapa-n", "gravacao-antes-da-troca.csv");
        string copy = Path.Combine(_folder, "copia.csv");

        var (exit, stdout, stderr) = Invoke("reproduzir", recording, "--cenario", Caldeira, "--saida", copy);

        output.WriteLine(stdout);
        Assert.Equal(SimRunApp.ExitOk, exit);
        Assert.Empty(stderr);
        Assert.StartsWith("#format=industrialsim-recording/1\n", File.ReadAllText(recording), StringComparison.Ordinal);
        Assert.Contains("SHA-256 da cópia:    E78822056A4DA45D55F5B3BD845D18E8B5BA5F7CC2E6D7DD6534709E20178057", stdout, StringComparison.Ordinal);
        Assert.Equal(File.ReadAllBytes(recording), File.ReadAllBytes(copy));
    }

    [Fact]
    public void AnEditedRecording_IsReportedAsDifferent()
    {
        string recording = Record(steps: 200);
        string[] lines = File.ReadAllLines(recording);
        string[] last = lines[^1].Split(',');
        last[^2] = "123.456"; // uma medição adulterada
        lines[^1] = string.Join(',', last);
        File.WriteAllText(recording, string.Join('\n', lines) + "\n");

        var (exit, stdout, _) = Invoke("reproduzir", recording, "--cenario", Caldeira, "--saida", Path.Combine(_folder, "copia.csv"));

        Assert.Equal(SimRunApp.ExitFailed, exit);
        Assert.Contains("diferentes", stdout, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("reproduzir")]
    [InlineData("reproduzir", "g.csv")]
    [InlineData("reproduzir", "g.csv", "--cenario", "c.json")]
    [InlineData("reproduzir", "g.csv", "--cenario", "c.json", "--saida", "s.csv", "--velocidade", "2")]
    public void BadArguments_ShowUsage(params string[] args)
    {
        var (exit, _, stderr) = Invoke(args);

        Assert.Equal(SimRunApp.ExitUsage, exit);
        Assert.Contains("simrun reproduzir", stderr, StringComparison.Ordinal);
    }

    /// <summary>Pasta do repositório: a primeira, subindo da pasta dos testes, que tem o global.json.</summary>
    private static string RepositoryRoot()
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            if (File.Exists(Path.Combine(dir.FullName, "global.json")))
            {
                return dir.FullName;
            }
        }

        throw new InvalidOperationException("Pasta do repositório não encontrada (global.json).");
    }

    private string Record(int steps)
    {
        var io = new PlantIo(ScenarioPlant.FromJson(File.ReadAllText(Caldeira)));
        string path = Path.Combine(_folder, "gravacao.csv");
        using var writer = new StreamWriter(path) { NewLine = "\n" };
        var recorder = new PlantRecorder(io, new RecordingHeader("caldeira", 101, 0.01, 10), writer.WriteLine);
        for (int n = 0; n < steps; n++)
        {
            if (n == 100)
            {
                io.Image.TryWriteHoldingRegister(0, AnalogCodec.ToRegister(20000));
            }

            io.Step();
            recorder.OnStepCompleted();
        }

        return path;
    }

    private static (int Exit, string Stdout, string Stderr) Invoke(params string[] args)
    {
        using var stdout = new StringWriter();
        using var stderr = new StringWriter();
        int exit = SimRunApp.Run(args, stdout, stderr);
        return (exit, stdout.ToString(), stderr.ToString());
    }
}
