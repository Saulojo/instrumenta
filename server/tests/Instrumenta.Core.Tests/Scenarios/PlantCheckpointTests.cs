using Instrumenta.Core.Scenarios;

namespace Instrumenta.Core.Tests.Scenarios;

/// <summary>Etapa 10: uma planta retomada segue idêntica, bit a bit, a uma que nunca parou (D14, RNF02).</summary>
public class PlantCheckpointTests(ITestOutputHelper output)
{
    public static TheoryData<string> Scenarios => ["caldeira", "water-tank.json", "two-tanks.json"];

    [Theory]
    [MemberData(nameof(Scenarios))]
    public void ARestoredPlant_ContinuesBitForBit_NoiseIncluded(string name)
    {
        ScenarioPlant original = ScenarioPlant.FromJson(Read(name), noiseSeed: 77);
        Run(original, 0, 2_345);

        // A planta nova tem outra semente: o gerador precisa vir do ponto salvo.
        PlantCheckpoint checkpoint = original.Capture();
        ScenarioPlant restored = ScenarioPlant.FromJson(Read(name), noiseSeed: 5);
        restored.Restore(checkpoint);

        output.WriteLine($"{name}: hash no ponto salvo {original.StateHash():x16}, restaurado {restored.StateHash():x16}");
        Assert.Equal(2_345, restored.Clock.StepCount);
        Assert.Equal(original.StateHash(), restored.StateHash());
        AssertSameOutputs(original, restored);

        for (int n = 2_345; n < 5_000; n++)
        {
            Run(original, n, n + 1);
            Run(restored, n, n + 1);
            AssertSameOutputs(original, restored);
        }

        Assert.Equal(original.StateHash(), restored.StateHash());
    }

    [Fact]
    public void ACheckpointBeforeTheFirstStep_AlsoRestores()
    {
        ScenarioPlant original = ScenarioPlant.FromJson(Read("caldeira"));
        ScenarioPlant restored = ScenarioPlant.FromJson(Read("caldeira"), noiseSeed: 9);
        restored.Restore(original.Capture());

        Run(original, 0, 500);
        Run(restored, 0, 500);

        Assert.Equal(original.StateHash(), restored.StateHash());
        AssertSameOutputs(original, restored);
    }

    /// <summary>
    /// Todo tipo da biblioteca aparece em algum cenário acima; um componente novo entra num deles, para a memória
    /// que ele guardar entre passos ser conferida.
    /// </summary>
    [Fact]
    public void EveryComponentType_IsCoveredByTheScenariosOfThisTest()
    {
        var used = Scenarios.SelectMany(row => ScenarioLoader.Load(Read(row.Data)).Components.Select(c => c.Type)).ToHashSet();
        IEnumerable<string> missing = ComponentRegistry.Default.Types.Select(t => t.Name).Where(t => !used.Contains(t));

        Assert.Empty(missing);
    }

    [Fact]
    public void ACheckpointOfAnotherScenario_IsRefused_AndChangesNothing()
    {
        ScenarioPlant plant = ScenarioPlant.FromJson(Read("caldeira"));
        Run(plant, 0, 100);
        ulong before = plant.StateHash();

        PlantCheckpoint other = ScenarioPlant.FromJson(Read("water-tank.json")).Capture();
        Assert.Throws<CheckpointMismatchException>(() => plant.Restore(other));

        PlantCheckpoint own = plant.Capture();
        ComponentCheckpoint last = own.Components[^1];
        PlantCheckpoint renamed = own with { StepCount = 7, Components = [.. own.Components.Take(own.Components.Count - 1), last with { Id = "XX-999" }] };
        var error = Assert.Throws<CheckpointMismatchException>(() => plant.Restore(renamed));

        Assert.Contains("XX-999", error.Message, StringComparison.Ordinal);
        Assert.Equal(before, plant.StateHash());
        Assert.Equal(100, plant.Clock.StepCount);
    }

    /// <summary>Avança com entradas que variam a cada 400 passos, para a planta não ficar em regime.</summary>
    private static void Run(ScenarioPlant plant, int from, int to)
    {
        for (int n = from; n < to; n++)
        {
            if (n % 400 == 0)
            {
                for (int i = 0; i < plant.InputNames.Count; i++)
                {
                    double initial = plant.Definition.Inputs[i].Initial;
                    plant.SetInput(i, initial * (1.0 + (0.1 * (((n / 400) + i) % 3))));
                }
            }

            plant.Step();
        }
    }

    private static void AssertSameOutputs(ScenarioPlant expected, ScenarioPlant actual)
    {
        for (int i = 0; i < expected.OutputNames.Count; i++)
        {
            Assert.Equal(BitConverter.DoubleToInt64Bits(expected.GetOutput(i)), BitConverter.DoubleToInt64Bits(actual.GetOutput(i)));
        }
    }

    private static string Read(string name) =>
        name == "caldeira" ? ScenarioFiles.ReadProduct("caldeira/scenario.json") : ScenarioFiles.ReadTest(name);
}
