using System.Globalization;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using Instrumenta.Core.Scenarios;

namespace Instrumenta.SimRun.Tests;

/// <summary>
/// Determinismo entre plataformas (RNF02; investigação da diferença de 1 ULP, proposta D63): os mesmos números
/// têm de sair no Windows, no Linux x64 e no Linux ARM64. As referências fixas abaixo valem para as três; o CI roda
/// estes testes nas três plataformas.
/// </summary>
/// <remarks>
/// São três medidas, para separar as causas:
/// 1. Hash do estado em todos os passos: só a física (o ruído não entra no estado, D25), com a válvula de igual
///    porcentagem.
/// 2. SHA-256 de todas as saídas em todos os passos: inclui as medições com ruído, inclusive nos passos que a
///    gravação não guarda.
/// 3. A gravação de referência da D63 reproduzida aqui. Até a D63, o log, o cosseno e a potência vinham da
///    biblioteca do sistema, e a medição 2 e a gravação feita na VM saíam diferentes no Windows.
/// </remarks>
public sealed class CrossPlatformDeterminismTests(ITestOutputHelper output)
{
    // Iguais no Windows x64, no Linux x64 e no Linux ARM64 (D63).
    private const ulong ReferenceStateHash = 0x4C8D298E73134773UL;
    private const string ReferenceOutputsSha256 = "BC62DBC68E1AB391536838F8A025E4AD494C566E36503617771E59B036B91C27";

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
    public void TheD63ReferenceRecording_IsReproducedWithTheSameHash()
    {
        // Os comandos que o servidor da VM recebeu na Etapa N (gravacao-na-vm.csv), com as saídas do modelo da D63.
        string recording = Path.Combine(RepositoryRoot(), "docs", "validacao", "d63", "gravacao-referencia.csv");
        string folder = Directory.CreateTempSubdirectory("simrun-plataforma-").FullName;
        try
        {
            using var stdout = new StringWriter();
            using var stderr = new StringWriter();
            int exit = SimRunApp.Run(["reproduzir", recording, "--cenario", Caldeira, "--saida", Path.Combine(folder, "copia.csv")], stdout, stderr);
            output.WriteLine(Platform);
            output.WriteLine(stdout.ToString());
            Assert.True(
                stdout.ToString().Contains("SHA-256 da cópia:    CB33EC3F662B0D05BE11C9A8CD433F11B13BAD1B422889EA1A1F9EE002CCF754", StringComparison.Ordinal),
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
