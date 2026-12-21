using System.Globalization;
using Instrumenta.Core.Numerics;
using Instrumenta.Core.Simulation;

namespace Instrumenta.Core.Tests.Numerics;

/// <summary>D63: logaritmo e exponencial próprios, com erro ≤ 1 ULP e o mesmo resultado em toda plataforma.</summary>
public class DeterministicMathTests(ITestOutputHelper output)
{
    /// <summary>
    /// Contra o valor exato arredondado ao double mais próximo (tabela gerada com o módulo <c>decimal</c> do
    /// Python a 80 dígitos, em todo o domínio e nos argumentos que o núcleo usa).
    /// </summary>
    [Theory]
    [InlineData("log")]
    [InlineData("exp")]
    public void ErrorIsAtMostOneUlp_AgainstTheExactValue(string function)
    {
        int total = 0;
        int misrounded = 0;
        var failures = new List<string>();
        foreach (string line in File.ReadLines(Path.Combine(AppContext.BaseDirectory, "Numerics", "deterministic-math-reference.csv")))
        {
            string[] fields = line.Split(',');
            if (fields[0] != function)
            {
                continue;
            }

            double argument = FromHex(fields[1]);
            double expected = FromHex(fields[2]);
            double actual = function == "log" ? DeterministicMath.Log(argument) : DeterministicMath.Exp(argument);
            long ulps = Math.Abs(BitConverter.DoubleToInt64Bits(actual) - BitConverter.DoubleToInt64Bits(expected));
            total++;
            if (ulps != 0)
            {
                misrounded++;
            }

            if (ulps > 1 && failures.Count < 10)
            {
                failures.Add(string.Create(CultureInfo.InvariantCulture, $"{function}({argument:R}) = {actual:R}, exato {expected:R} ({ulps} ULP)"));
            }
        }

        output.WriteLine($"{function}: {total} argumentos, {misrounded} a 1 ULP do valor corretamente arredondado");
        Assert.True(total > 2000);
        Assert.Empty(failures);
    }

    [Fact]
    public void SpecialValues()
    {
        Assert.Equal(double.NegativeInfinity, DeterministicMath.Log(0.0));
        Assert.Equal(double.NegativeInfinity, DeterministicMath.Log(-0.0));
        Assert.True(double.IsNaN(DeterministicMath.Log(-1.0)));
        Assert.True(double.IsNaN(DeterministicMath.Log(double.NaN)));
        Assert.Equal(double.PositiveInfinity, DeterministicMath.Log(double.PositiveInfinity));
        Assert.Equal(0.0, DeterministicMath.Log(1.0));
        Assert.Equal(-744.4400719213812, DeterministicMath.Log(double.Epsilon));

        Assert.Equal(1.0, DeterministicMath.Exp(0.0));
        Assert.Equal(1.0, DeterministicMath.Exp(-0.0));
        Assert.Equal(double.PositiveInfinity, DeterministicMath.Exp(double.PositiveInfinity));
        Assert.Equal(0.0, DeterministicMath.Exp(double.NegativeInfinity));
        Assert.True(double.IsNaN(DeterministicMath.Exp(double.NaN)));
        Assert.Equal(double.PositiveInfinity, DeterministicMath.Exp(710.0));
        Assert.Equal(0.0, DeterministicMath.Exp(-746.0));
        Assert.Equal(Math.BitIncrement(Math.E), DeterministicMath.Exp(1.0)); // 1 ULP acima do arredondamento correto, como no fdlibm
    }

    /// <summary>
    /// Hash fixo de um milhão de resultados: o mesmo em Windows x64, Linux x64 e Linux ARM64 (o CI roda nas três).
    /// Se uma versão do .NET ou outra CPU mudasse um bit, este teste quebra.
    /// </summary>
    [Fact]
    public void OneMillionResults_HaveAFixedHash_OnEveryPlatform()
    {
        var random = new SeededRandom(63);
        var hasher = default(StateHasher);
        for (int i = 0; i < 500_000; i++)
        {
            hasher.Add(DeterministicMath.Log(random.NextDouble() * 4.0));
            hasher.Add(DeterministicMath.Exp((random.NextDouble() * 20.0) - 15.0));
        }

        output.WriteLine($"0x{hasher.Value:X16}UL");
        Assert.Equal(0xDC5DDE88C009A7C8UL, hasher.Value);
    }

    private static double FromHex(string hex) =>
        BitConverter.Int64BitsToDouble(long.Parse(hex, NumberStyles.HexNumber, CultureInfo.InvariantCulture));
}
