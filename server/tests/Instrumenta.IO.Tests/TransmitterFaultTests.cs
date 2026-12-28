using Instrumenta.Core.Scenarios;

namespace Instrumenta.IO.Tests;

/// <summary>Etapa 12: falhas de transmissor (D89), pelo que o mestre lê e pelo que a IHM mostra.</summary>
public class TransmitterFaultTests
{
    [Fact]
    public void Drift_MovesTheReadingOnePercentOfTheRangePerMinute()
    {
        PlantIo io = Caldeira.Create();
        io.SetFault(Caldeira.Level, TransmitterFault.Drift);
        Step(io, 6_000); // 1 min

        // 1% de 0–1,2 m.
        Assert.Equal(0.012, Reading(io, "LT-101") - io.Plant.GetOutput("LT-101"), 1e-12);
        double expected = 27648 * Reading(io, "LT-101") / 1.2;
        Assert.InRange(io.Image.Snapshot().Counts(Caldeira.Level), expected - 1, expected + 1);

        Step(io, 24_000);
        Assert.Equal(0.060, Reading(io, "LT-101") - io.Plant.GetOutput("LT-101"), 1e-12);
    }

    [Fact]
    public void Stuck_HoldsTheLastReading_WhileTheProcessMoves()
    {
        PlantIo io = Caldeira.Create();
        io.WriteCounts(Caldeira.WaterValveCommand, 0);
        Step(io, 100);
        double held = io.Plant.GetOutput("LT-101");
        io.SetFault(Caldeira.Level, TransmitterFault.Stuck);
        io.Step();
        short counts = io.Image.Snapshot().Counts(Caldeira.Level);
        Step(io, 2_000);

        Assert.Equal(held, Reading(io, "LT-101"));
        Assert.Equal(counts, io.Image.Snapshot().Counts(Caldeira.Level));
        Assert.True(io.Plant.GetOutput("LT-101") < held - 0.005);

        // O bloco de diagnóstico continua com o valor do processo.
        Assert.Equal((float)io.Plant.GetOutput("LT-101"), io.Image.Snapshot().Float(Caldeira.Diagnostics));
    }

    [Fact]
    public void AFaultWithDuration_EndsAfterThatSimulatedTime()
    {
        PlantIo io = Caldeira.Create();
        io.SetFault(Caldeira.Level, TransmitterFault.OpenSensor, durationSeconds: 1.0);
        long before = io.FaultVersion;
        for (int n = 0; n < 100; n++)
        {
            io.Step();
            Assert.Equal(-691, io.Image.Snapshot().Counts(Caldeira.Level));
        }

        Assert.Equal(before + 1, io.FaultVersion);
        io.Step();
        Assert.NotEqual(-691, io.Image.Snapshot().Counts(Caldeira.Level));
        Assert.Empty(io.GetFaults());
        Assert.Equal(before + 2, io.FaultVersion);
    }

    [Fact]
    public void OnlyTransmittersCanFail()
    {
        PlantIo io = Caldeira.Create();
        Assert.Throws<ArgumentException>(() => io.SetFault(Caldeira.WaterValvePosition, TransmitterFault.Stuck));
        Assert.Throws<ArgumentOutOfRangeException>(() => io.SetFault(Caldeira.Level, TransmitterFault.Stuck, durationSeconds: 0));
        Assert.Equal(["LT-101", "PT-101", "FT-101", "FT-102"], io.Map.InputRegisters.Where(p => p.IsTransmitter).Select(p => p.Signal));
    }

    [Theory]
    [InlineData(TransmitterFault.Drift)]
    [InlineData(TransmitterFault.Stuck)]
    public void ARestoredFault_ContinuesFromWhereItWas(TransmitterFault fault)
    {
        PlantIo original = Caldeira.Create();
        Step(original, 50);
        original.SetFault(Caldeira.Pressure, fault, durationSeconds: 5.0);
        Step(original, 200);
        PlantIo restored = Caldeira.Create();
        restored.Restore(original.Capture());

        for (int n = 0; n < 400; n++) // a falha acaba no meio
        {
            original.Step();
            restored.Step();
            Assert.Equal(original.Image.Snapshot().InputRegisters, restored.Image.Snapshot().InputRegisters);
        }

        Assert.Empty(restored.GetFaults());
    }

    [Fact]
    public void AFaultRequestedJustBeforeTheCapture_IsNotLost()
    {
        PlantIo original = Caldeira.Create();
        original.SetFault(Caldeira.Level, TransmitterFault.Electronics);
        PlantIo restored = Caldeira.Create();
        restored.Restore(original.Capture());

        Assert.Equal(TransmitterFault.Electronics, Assert.Single(restored.GetFaults()).Fault);
    }

    private static void Step(PlantIo io, int steps)
    {
        for (int n = 0; n < steps; n++)
        {
            io.Step();
        }
    }

    private static double Reading(PlantIo io, string output)
    {
        var readings = new double[io.Plant.OutputNames.Count];
        io.CopyReadings(readings);
        return readings[io.Plant.OutputIndex(output)];
    }
}
