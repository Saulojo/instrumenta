using System.Globalization;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using Instrumenta.Core.Scenarios;

namespace Instrumenta.SimRun.Tests;

/// <summary>
/// Determinismo entre plataformas (RNF02; investigação da diferença de 1 ULP, proposta D63): os mesmos números
/// têm de sair no Windows, no Linux x64 e no Linux ARM64. As referências fixas abaixo foram medidas no Windows x64
/// (.NET 10, UCRT); o CI roda estes testes nas três plataformas.
/// </summary>
/// <remarks>
/// São três medidas, para separar as causas:
/// 1. Hash do estado em todos os passos: só a física (o ruído não entra no estado, D25). Muda se
///    <see cref="Math.Pow"/> da válvula de igual porcentagem der outro resultado.
/// 2. SHA-256 de todas as saídas em todos os passos: inclui as medições com ruído (Box–Muller, com
///    <see cref="Math.Log"/> e <see cref="Math.Cos"/>), inclusive nos passos que a gravação não guarda.
/// 3. A gravação feita na VM Linux reproduzida aqui (o caminho inverso do teste da Etapa N).
/// </remarks>
public sealed class CrossPlatformDeterminismTests(ITestOutputHelper output)
{
    // Medidos no Windows 11 x64, .NET 10.0, em 21/12/2026.
    private const ulong ReferenceStateHash = 0x5D4CA055A89162FCUL;
    private const string ReferenceOutputsSha256 = "5318A303135AB9BCAACC2C731732C970C3DDE3ABF49B1EB605B8A1846B17CF1F";

    private static readonly Lazy<(ulong StateHash, string OutputsSha256, long Steps)> CaldeiraRun = new(RunCaldeiraScript);

    private static string Platform => $"{RuntimeInformation.OSDescription} | {RuntimeInformation.ProcessArchitecture} | {RuntimeInformation.FrameworkDescription}";

    [Fact]
    public void CaldeiraStepScript_StateHash_IsTheSameOnEveryPlatform()
    {
        var run = CaldeiraRun.Value;
        string measured = string.Create(CultureInfo.InvariantCulture, $"0x{run.StateHash:X16}UL ({run.Steps} passos) em {Platform}");
        output.WriteLine(measured);
        Assert.True(run.StateHash == ReferenceStateHash, $"hash do estado {measured}; referência 0x{ReferenceStateHash:X16}UL");
    }

    [Fact]
    public void CaldeiraStepScript_AllOutputsOnEveryStep_AreTheSameOnEveryPlatform()
    {
        var run = CaldeiraRun.Value;
        string measured = $"{run.OutputsSha256} em {Platform}";
        output.WriteLine(measured);
        Assert.True(run.OutputsSha256 == ReferenceOutputsSha256, $"SHA-256 das saídas {measured}; referência {ReferenceOutputsSha256}");
    }

    [Fact]
    public void TheRecordingMadeOnTheLinuxVm_IsReproducedWithTheSameHash()
    {
        string recording = Path.Combine(RepositoryRoot(), "docs", "validacao", "etapa-n", "vm", "gravacao-na-vm.csv");
        string folder = Directory.CreateTempSubdirectory("simrun-plataforma-").FullName;
        try
        {
            using var stdout = new StringWriter();
            using var stderr = new StringWriter();
            int exit = SimRunApp.Run(["reproduzir", recording, "--cenario", Caldeira, "--saida", Path.Combine(folder, "copia.csv")], stdout, stderr);
            output.WriteLine(Platform);
            output.WriteLine(stdout.ToString());
            Assert.True(
                stdout.ToString().Contains("SHA-256 da cópia:    99BB548BFDC0AA229167A3D09E74FE3F795BE2F2F04C996C14A6FFD0BA1801B0", StringComparison.Ordinal),
                $"{Platform}\n{stdout}{stderr}");
            Assert.Equal(SimRunApp.ExitOk, exit);
        }
        finally
        {
            Directory.Delete(folder, recursive: true);
        }
    }

    private static string Caldeira => Path.Combine(AppContext.BaseDirectory, "ProductScenarios", "caldeira", "scenario.json");

    /// <summary>Roteiro de degraus da caldeira da Etapa 3 (1440 s), com saída em todos os passos.</summary>
    private static (ulong, string, long) RunCaldeiraScript()
    {
        ScenarioPlant plant = ScenarioPlant.FromJson(File.ReadAllText(Caldeira));
        string scriptPath = Path.Combine(RepositoryRoot(), "docs", "validacao", "etapa-03", "roteiro-caldeira.csv");
        InputScript script;
        using (var reader = new StreamReader(scriptPath))
        {
            script = InputScript.Parse(reader);
        }

        using var sha = SHA256.Create();
        RunResult result;
        using (var crypto = new CryptoStream(Stream.Null, sha, CryptoStreamMode.Write))
        using (var writer = new StreamWriter(crypto, new System.Text.UTF8Encoding(false)) { NewLine = "\n" })
        {
            result = SimulationRunner.Run(plant, script, writer, script.LastTimeSeconds, outputEverySteps: 1);
        }

        return (result.StateHash, Convert.ToHexString(sha.Hash!), result.Steps);
    }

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
}
