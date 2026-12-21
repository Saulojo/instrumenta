using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;

namespace Instrumenta.Core.Tests.Numerics;

/// <summary>
/// Mede se <see cref="Math.Log"/>, <see cref="Math.Cos"/> e <see cref="Math.Pow"/> devolvem o valor corretamente
/// arredondado nos argumentos reais do ensaio da caldeira (investigação da diferença de 1 ULP entre Windows e
/// Linux, proposta D63). O .NET repassa essas funções à biblioteca C do sistema (UCRT no Windows, glibc no Linux),
/// então o resultado pode mudar de uma plataforma para outra; o RNF02 pede o mesmo resultado em todas.
/// </summary>
/// <remarks>
/// A tabela <c>math-library-reference.csv</c> tem o valor exato arredondado ao double mais próximo, calculado com
/// o módulo <c>decimal</c> do Python a 70 dígitos. Os argumentos são os u1 e 2πu2 do ruído (Box–Muller) e os
/// expoentes x − 1 da válvula de igual porcentagem, incluindo os casos que apareceram nas gravações.
/// </remarks>
public class MathLibraryTests(ITestOutputHelper output)
{
    [Fact]
    public void LogCosAndPow_AreCorrectlyRoundedOnTheTrialArguments()
    {
        var counts = new SortedDictionary<string, (int Total, int Wrong, List<string> Examples)>(StringComparer.Ordinal);
        string path = Path.Combine(AppContext.BaseDirectory, "Numerics", "math-library-reference.csv");
        foreach (string line in File.ReadLines(path))
        {
            if (line.StartsWith('#') || line.StartsWith("function", StringComparison.Ordinal))
            {
                continue;
            }

            string[] fields = line.Split(',');
            double argument = FromHex(fields[1]);
            double expected = FromHex(fields[2]);
            double actual = fields[0] switch
            {
                "log" => Math.Log(argument),
                "cos" => Math.Cos(argument),
                "pow50" => Math.Pow(50.0, argument),
                _ => throw new InvalidDataException(fields[0]),
            };

            (int total, int wrong, List<string> examples) = counts.TryGetValue(fields[0], out var c) ? c : (0, 0, []);
            total++;
            if (BitConverter.DoubleToInt64Bits(actual) != BitConverter.DoubleToInt64Bits(expected))
            {
                wrong++;
                if (examples.Count < 3)
                {
                    long ulps = BitConverter.DoubleToInt64Bits(actual) - BitConverter.DoubleToInt64Bits(expected);
                    examples.Add(string.Create(CultureInfo.InvariantCulture, $"{fields[0]}({argument:R}) = {actual:R}, correto {expected:R} ({ulps:+0;-0} ULP)"));
                }
            }

            counts[fields[0]] = (total, wrong, examples);
        }

        var report = new StringBuilder();
        report.AppendLine(CultureInfo.InvariantCulture, $"{RuntimeInformation.OSDescription} | {RuntimeInformation.ProcessArchitecture} | {RuntimeInformation.FrameworkDescription}");
        foreach ((string function, (int total, int wrong, List<string> examples)) in counts)
        {
            report.AppendLine(CultureInfo.InvariantCulture, $"{function}: {wrong} de {total} diferentes do valor corretamente arredondado");
            foreach (string example in examples)
            {
                report.AppendLine("  " + example);
            }
        }

        output.WriteLine(report.ToString());
        Assert.True(counts.Values.All(c => c.Wrong == 0), report.ToString());
    }

    private static double FromHex(string hex) =>
        BitConverter.Int64BitsToDouble(long.Parse(hex, NumberStyles.HexNumber, CultureInfo.InvariantCulture));
}
