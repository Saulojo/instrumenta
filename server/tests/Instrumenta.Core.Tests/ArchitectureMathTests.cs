using System.Reflection;
using System.Reflection.Emit;

namespace Instrumenta.Core.Tests;

/// <summary>
/// D63: o núcleo não chama funções transcendentais da biblioteca do sistema (o resultado muda com a plataforma);
/// usa <c>Instrumenta.Core.Numerics.DeterministicMath</c>. O teste lê o IL de todos os métodos do núcleo.
/// </summary>
public class ArchitectureMathTests
{
    private static readonly HashSet<string> Forbidden =
    [
        "Log", "Log2", "Log10", "LogP1", "Log2P1", "Log10P1", "ILogB", "Exp", "Exp2", "Exp10", "ExpM1", "Exp2M1", "Exp10M1",
        "Pow", "Cbrt", "RootN", "Hypot", "Sin", "Cos", "Tan", "SinCos", "SinPi", "CosPi", "TanPi", "SinCosPi",
        "Asin", "Acos", "Atan", "Atan2", "AsinPi", "AcosPi", "AtanPi", "Atan2Pi",
        "Sinh", "Cosh", "Tanh", "Asinh", "Acosh", "Atanh",
    ];

    private static readonly Type[] MathTypes = [typeof(Math), typeof(MathF), typeof(double), typeof(float), typeof(Half)];

    private static readonly Dictionary<short, OpCode> OpCodesByValue = typeof(OpCodes)
        .GetFields(BindingFlags.Public | BindingFlags.Static)
        .Select(f => (OpCode)f.GetValue(null)!)
        .ToDictionary(o => o.Value);

    [Fact]
    public void Core_DoesNotCallPlatformTranscendentalFunctions()
    {
        var calls = new List<string>();
        foreach (Type type in CoreAssembly.Reference.GetTypes())
        {
            const BindingFlags All = BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance | BindingFlags.Static | BindingFlags.DeclaredOnly;
            IEnumerable<MethodBase> methods = type.GetMethods(All).Cast<MethodBase>().Concat(type.GetConstructors(All));
            foreach (MethodBase method in methods)
            {
                foreach (MethodBase called in CalledMethods(method))
                {
                    if (MathTypes.Contains(called.DeclaringType) && Forbidden.Contains(called.Name))
                    {
                        calls.Add($"{type.FullName}.{method.Name} chama {called.DeclaringType!.Name}.{called.Name}");
                    }
                }
            }
        }

        Assert.Empty(calls);
    }

    /// <summary>O próprio leitor de IL acha uma chamada conhecida (senão o teste acima passaria sem ler nada).</summary>
    [Fact]
    public void IlReader_FindsAKnownCall()
    {
        MethodInfo probe = typeof(ArchitectureMathTests).GetMethod(nameof(CallsMathCos), BindingFlags.NonPublic | BindingFlags.Static)!;

        Assert.Contains(CalledMethods(probe), m => m.DeclaringType == typeof(Math) && m.Name == "Cos");
    }

    private static double CallsMathCos(double x) => Math.Cos(x);

    private static IEnumerable<MethodBase> CalledMethods(MethodBase method)
    {
        byte[]? il = method.GetMethodBody()?.GetILAsByteArray();
        if (il is null)
        {
            yield break;
        }

        int position = 0;
        while (position < il.Length)
        {
            short value = il[position] == 0xFE ? (short)(0xFE00 | il[position + 1]) : il[position];
            position += il[position] == 0xFE ? 2 : 1;
            OpCode opCode = OpCodesByValue[value];
            int operandStart = position;
            position += opCode.OperandType switch
            {
                OperandType.InlineNone => 0,
                OperandType.ShortInlineBrTarget or OperandType.ShortInlineI or OperandType.ShortInlineVar => 1,
                OperandType.InlineVar => 2,
                OperandType.InlineI8 or OperandType.InlineR => 8,
                OperandType.InlineSwitch => 4 + (4 * BitConverter.ToInt32(il, position)),
                _ => 4,
            };

            if (opCode.OperandType == OperandType.InlineMethod)
            {
                int token = BitConverter.ToInt32(il, operandStart);
                MethodBase? called = null;
                try
                {
                    called = method.Module.ResolveMethod(
                        token,
                        method.DeclaringType?.IsGenericType == true ? method.DeclaringType.GetGenericArguments() : null,
                        method.IsGenericMethod ? method.GetGenericArguments() : null);
                }
                catch (ArgumentException)
                {
                }

                if (called is not null)
                {
                    yield return called;
                }
            }
        }
    }
}
