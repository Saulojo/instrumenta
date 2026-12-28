using Instrumenta.Core.Scenarios;

namespace Instrumenta.IO.Tests;

/// <summary>Etapa 10: a imagem de I/O retomada continua como estava (D14).</summary>
public class PlantIoCheckpointTests
{
    [Fact]
    public void ARestoredImage_ContinuesLikeTheOriginal()
    {
        PlantIo original = Caldeira.Create(new IoSettings(WatchdogEnabled: true, WatchdogTimeoutSeconds: 1.0));
        original.WriteCounts(Caldeira.WaterValveCommand, 6912);
        original.ForceInputRegister(Caldeira.Pressure, 8.5);
        original.ForceDiscreteInput(Caldeira.LevelLowLow, true);
        original.SetRange(Caldeira.Level, 0.1, 0.9);
        original.SetFault(Caldeira.WaterValvePosition, TransmitterFault.High);
        Step(original, 60); // o watchdog já contou parte do tempo

        // Troca de formato pedida e ainda não aplicada: os comandos estão no formato antigo.
        original.UpdateSettings(original.Settings with { Format = AnalogFormat.Float32, WordOrder = WordOrder.LowWordFirst });
        PlantIo restored = Caldeira.Create();
        restored.Restore(original.Capture());

        AssertSame(original.Image.Snapshot(), restored.Image.Snapshot());
        Assert.Equal(original.GetForced(), restored.GetForced());
        Assert.Equal(original.RequestedSettings, restored.RequestedSettings);
        Assert.Equal((0.1, 0.9), restored.GetRange(Caldeira.Level));

        for (int n = 0; n < 200; n++)
        {
            original.Step();
            restored.Step();
            AssertSame(original.Image.Snapshot(), restored.Image.Snapshot());
        }

        // O watchdog disparou no mesmo passo nas duas (o laço acima compara a cada passo).
        Assert.True(restored.WatchdogTripped);
        Assert.Equal(original.Plant.StateHash(), restored.Plant.StateHash());
    }

    [Fact]
    public void AnInvalidCheckpoint_IsRefused()
    {
        PlantIo io = Caldeira.Create();
        PlantIoCheckpoint good = io.Capture();

        Assert.Throws<CheckpointMismatchException>(() => io.Restore(good with { Coils = [] }));
        Assert.Throws<CheckpointMismatchException>(() => io.Restore(good with { Settings = good.Settings with { WatchdogTimeoutSeconds = 0 } }));
    }

    private static void Step(PlantIo io, int steps)
    {
        for (int n = 0; n < steps; n++)
        {
            io.Step();
        }
    }

    private static void AssertSame(IoSnapshot expected, IoSnapshot actual)
    {
        Assert.Equal(expected.Coils, actual.Coils);
        Assert.Equal(expected.HoldingRegisters, actual.HoldingRegisters);
        Assert.Equal(expected.DiscreteInputs, actual.DiscreteInputs);
        Assert.Equal(expected.InputRegisters, actual.InputRegisters);
        Assert.Equal(expected.ForcedInputRegisters, actual.ForcedInputRegisters);
        Assert.Equal((expected.Format, expected.WordOrder, expected.StepCount, expected.WatchdogTripped), (actual.Format, actual.WordOrder, actual.StepCount, actual.WatchdogTripped));
    }
}
