// Log e Exp portados do fdlibm 5.3 (e_log.c e e_exp.c), com o aviso original:
//
// ====================================================
// Copyright (C) 1993 by Sun Microsystems, Inc. All rights reserved.
//
// Developed at SunPro, a Sun Microsystems, Inc. business.
// Permission to use, copy, modify, and distribute this
// software is freely granted, provided that this notice
// is preserved.
// ====================================================

namespace Instrumenta.Core.Numerics;

/// <summary>
/// Logaritmo natural e exponencial que dão o mesmo resultado, bit a bit, em qualquer plataforma (D63, RNF02).
/// </summary>
/// <remarks>
/// <para>
/// <see cref="Math.Log"/>, <see cref="Math.Exp"/>, <see cref="Math.Pow"/> e as funções trigonométricas do .NET
/// repassam a chamada à biblioteca C do sistema (UCRT no Windows, glibc no Linux), e o último bit do resultado
/// muda com o sistema, a versão e a CPU (investigação em <c>docs/validacao/d63.md</c>). Estas versões usam só
/// soma, subtração, multiplicação e divisão de <see cref="double"/> e operações com os bits, que o IEEE 754
/// define exatamente; o resultado é o mesmo em Windows x64, Linux x64 e Linux ARM64, conferido no CI.
/// </para>
/// <para>
/// Algoritmos do fdlibm (Sun Microsystems, 1993), com erro menor que 1 ULP: redução do argumento por potências
/// de 2 e ln 2 e aproximação polinomial de Remez. Fonte: Sun Microsystems, "fdlibm 5.3", arquivos
/// <c>e_log.c</c> e <c>e_exp.c</c> (netlib.org/fdlibm).
/// </para>
/// </remarks>
public static class DeterministicMath
{
    private const double Ln2Hi = 6.93147180369123816490e-01; // 0x3FE62E42_FEE00000
    private const double Ln2Lo = 1.90821492927058770002e-10; // 0x3DEA39EF_35793C76
    private const double Two54 = 1.80143985094819840000e+16; // 0x43500000_00000000

    private const double Lg1 = 6.666666666666735130e-01; // 0x3FE55555_55555593
    private const double Lg2 = 3.999999999940941908e-01; // 0x3FD99999_9997FA04
    private const double Lg3 = 2.857142874366239149e-01; // 0x3FD24924_94229359
    private const double Lg4 = 2.222219843214978396e-01; // 0x3FCC71C5_1D8E78AF
    private const double Lg5 = 1.818357216161805012e-01; // 0x3FC74664_96CB03DE
    private const double Lg6 = 1.531383769920937332e-01; // 0x3FC39A09_D078C69F
    private const double Lg7 = 1.479819860511658591e-01; // 0x3FC2F112_DF3E5244

    private const double InvLn2 = 1.44269504088896338700e+00; // 0x3FF71547_652B82FE
    private const double P1 = 1.66666666666666019037e-01; // 0x3FC55555_5555553E
    private const double P2 = -2.77777777770155933842e-03; // 0xBF66C16C_16BEBD93
    private const double P3 = 6.61375632143793436117e-05; // 0x3F11566A_AF25DE2C
    private const double P4 = -1.65339022054652515390e-06; // 0xBEBBBD41_C5D26BF1
    private const double P5 = 4.13813679705723846039e-08; // 0x3E663769_72BEA4D0
    private const double OverflowThreshold = 7.09782712893383973096e+02; // 0x40862E42_FEFA39EF
    private const double UnderflowThreshold = -7.45133219101941108420e+02; // 0xC0874910_D52D3051
    private const double Huge = 1.0e300;
    private const double TwoMinus1000 = 9.33263618503218878990e-302; // 2^-1000 = 0x01700000_00000000

    /// <summary>Logaritmo natural. ln(±0) = −∞; ln(x &lt; 0) = NaN; ln(+∞) = +∞; ln(NaN) = NaN.</summary>
    public static double Log(double x)
    {
        int hx = HighWord(x);
        uint lx = LowWord(x);
        int k = 0;
        if (hx < 0x00100000)
        {
            // x < 2^-1022: zero, negativo ou subnormal.
            if (((hx & 0x7FFFFFFF) | (int)lx) == 0)
            {
                return double.NegativeInfinity;
            }

            if (hx < 0)
            {
                return double.NaN;
            }

            k -= 54;
            x *= Two54; // subnormal: escala para o expoente normal
            hx = HighWord(x);
        }

        if (hx >= 0x7FF00000)
        {
            return x + x; // +∞ ou NaN
        }

        k += (hx >> 20) - 1023;
        hx &= 0x000FFFFF;
        int i = (hx + 0x95F64) & 0x100000;
        x = WithHighWord(x, hx | (i ^ 0x3FF00000)); // normaliza x ou x/2 para [√2/2, √2)
        k += i >> 20;
        double f = x - 1.0;
        double dk;
        double r;
        if ((0x000FFFFF & (2 + hx)) < 3)
        {
            // −2^-20 ≤ f < 2^-20
            if (f == 0.0)
            {
                if (k == 0)
                {
                    return 0.0;
                }

                dk = k;
                return (dk * Ln2Hi) + (dk * Ln2Lo);
            }

            r = f * f * (0.5 - (0.33333333333333333 * f));
            if (k == 0)
            {
                return f - r;
            }

            dk = k;
            return (dk * Ln2Hi) - ((r - (dk * Ln2Lo)) - f);
        }

        double s = f / (2.0 + f);
        dk = k;
        double z = s * s;
        i = hx - 0x6147A;
        double w = z * z;
        int j = 0x6B851 - hx;
        double t1 = w * (Lg2 + (w * (Lg4 + (w * Lg6))));
        double t2 = z * (Lg1 + (w * (Lg3 + (w * (Lg5 + (w * Lg7))))));
        i |= j;
        r = t2 + t1;
        if (i > 0)
        {
            double hfsq = 0.5 * f * f;
            if (k == 0)
            {
                return f - (hfsq - (s * (hfsq + r)));
            }

            return (dk * Ln2Hi) - ((hfsq - ((s * (hfsq + r)) + (dk * Ln2Lo))) - f);
        }

        if (k == 0)
        {
            return f - (s * (f - r));
        }

        return (dk * Ln2Hi) - (((s * (f - r)) - (dk * Ln2Lo)) - f);
    }

    /// <summary>Exponencial e^x. e^(+∞) = +∞; e^(−∞) = 0; e^NaN = NaN; estoura para +∞ acima de ≈ 709,78.</summary>
    public static double Exp(double x)
    {
        int hx = HighWord(x);
        int xsb = (hx >> 31) & 1; // sinal de x
        hx &= 0x7FFFFFFF; // |x|, palavra alta

        if (hx >= 0x40862E42)
        {
            // |x| ≥ 709,78…
            if (hx >= 0x7FF00000)
            {
                if (((hx & 0xFFFFF) | (int)LowWord(x)) != 0)
                {
                    return x + x; // NaN
                }

                return xsb == 0 ? x : 0.0; // e^(+∞) = +∞, e^(−∞) = 0
            }

            if (x > OverflowThreshold)
            {
                return double.PositiveInfinity;
            }

            if (x < UnderflowThreshold)
            {
                return 0.0;
            }
        }

        double hi = 0.0;
        double lo = 0.0;
        int k = 0;
        if (hx > 0x3FD62E42)
        {
            // |x| > 0,5·ln 2: x = k·ln 2 + r, |r| ≤ 0,5·ln 2
            if (hx < 0x3FF0A2B2)
            {
                // |x| < 1,5·ln 2
                hi = xsb == 0 ? x - Ln2Hi : x + Ln2Hi;
                lo = xsb == 0 ? Ln2Lo : -Ln2Lo;
                k = 1 - xsb - xsb;
            }
            else
            {
                k = (int)((InvLn2 * x) + (xsb == 0 ? 0.5 : -0.5));
                double t = k;
                hi = x - (t * Ln2Hi);
                lo = t * Ln2Lo;
            }

            x = hi - lo;
        }
        else if (hx < 0x3E300000)
        {
            // |x| < 2^-28: e^x = 1 + x, arredondado
            return 1.0 + x;
        }

        double tt = x * x;
        double c = x - (tt * (P1 + (tt * (P2 + (tt * (P3 + (tt * (P4 + (tt * P5)))))))));
        if (k == 0)
        {
            return 1.0 - (((x * c) / (c - 2.0)) - x);
        }

        double y = 1.0 - ((lo - ((x * c) / (2.0 - c))) - hi);
        if (k >= -1021)
        {
            return WithHighWord(y, HighWord(y) + (k << 20)); // y·2^k, somando k ao expoente
        }

        return WithHighWord(y, HighWord(y) + ((k + 1000) << 20)) * TwoMinus1000;
    }

    private static int HighWord(double x) => (int)(BitConverter.DoubleToInt64Bits(x) >> 32);

    private static uint LowWord(double x) => unchecked((uint)BitConverter.DoubleToInt64Bits(x));

    private static double WithHighWord(double x, int high) =>
        BitConverter.Int64BitsToDouble(((long)high << 32) | LowWord(x));
}
