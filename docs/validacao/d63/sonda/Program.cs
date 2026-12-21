using System;
using System.Globalization;
using System.Runtime.InteropServices;
using Instrumenta.Core.Numerics;

static class P
{
    [DllImport("ucrtbase.dll", CallingConvention = CallingConvention.Cdecl)]
    static extern int _set_FMA3_enable(int flag);
    [DllImport("ucrtbase.dll", CallingConvention = CallingConvention.Cdecl)]
    static extern int _get_FMA3_enable();

    static string H(double d) => BitConverter.DoubleToUInt64Bits(d).ToString("X16");

    static int Main(string[] a)
    {
        var inv = CultureInfo.InvariantCulture;
        string mode = a[0];
        if (a.Length > 1 && OperatingSystem.IsWindows())
        {
            int prev = _set_FMA3_enable(int.Parse(a[1]));
            Console.Error.WriteLine($"FMA3 antes={prev} agora={_get_FMA3_enable()}");
        }
        if (mode == "draws")
        {
            // draws <fma> <seed> <n>: u1,u2 e o que o .NET devolve para log(u1), arg=2*pi*u2, cos(arg), g
            ulong seed = ulong.Parse(a[2]); int n = int.Parse(a[3]);
            // usa o próprio SeededRandom para os uniformes e um segundo, em paralelo, para o NextGaussian oficial
            var r = new SeededRandom(seed); var rg = new SeededRandom(seed);
            for (int i = 1; i <= n; i++)
            {
                double u1 = 1.0 - r.NextDouble(); double u2 = r.NextDouble();
                double L = Math.Log(u1); double arg = 2.0 * Math.PI * u2; double c = Math.Cos(arg);
                double g = Math.Sqrt(-2.0 * L) * c;
                double gOfficial = rg.NextGaussian();
                if (BitConverter.DoubleToUInt64Bits(g) != BitConverter.DoubleToUInt64Bits(gOfficial)) throw new Exception("divergiu do NextGaussian");
                Console.WriteLine($"{seed},{i},{H(u1)},{H(u2)},{H(L)},{H(arg)},{H(c)},{H(g)}");
            }
        }
        else if (mode == "pow")
        {
            // pow <fma> <n>: x uniforme em [0.5,1], Math.Pow(50, x-1)
            var r = new SeededRandom(12345); int n = int.Parse(a[2]);
            for (int i = 0; i < n; i++)
            {
                double x = 0.5 + 0.5 * r.NextDouble(); double e = x - 1.0;
                Console.WriteLine($"{H(e)},{H(Math.Pow(50.0, e))}");
            }
        }
        else if (mode == "replay") { ReplayDump.Run(a[2], a[3]); }
        else if (mode == "info")
        {
            Console.WriteLine($"{RuntimeInformation.OSDescription} | {RuntimeInformation.ProcessArchitecture} | {RuntimeInformation.FrameworkDescription} | FMA={System.Runtime.Intrinsics.X86.Fma.IsSupported} AVX2={System.Runtime.Intrinsics.X86.Avx2.IsSupported}");
            Console.WriteLine(Environment.GetEnvironmentVariable("PROCESSOR_IDENTIFIER"));
        }
        return 0;
    }
}
