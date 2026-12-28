using System.Text;
using Instrumenta.Core.Scenarios;
using Instrumenta.IO;
using Instrumenta.Sessions.Modbus;
using Instrumenta.Sessions.RealTime;
using Instrumenta.Sessions.Recording;

namespace Instrumenta.Sessions.Tests;

/// <summary>Etapa 12: falhas injetadas numa planta em execução (D89) e na gravação (D96).</summary>
public sealed class PlantFaultTests : IDisposable
{
    private static readonly ScenarioCatalog Catalog = ProductScenarios.Catalog();
    private static readonly ScenarioDefinition Caldeira = Catalog.Scenarios.Single(s => s.Id == "caldeira").Definition;

    private readonly string _directory = Path.Combine(Path.GetTempPath(), "instrumenta-faults-" + Guid.NewGuid().ToString("N"));
    private readonly RealTimeLoop _loop = new(); // sem Start: o teste dá os passos
    private readonly InstanceManager _manager;

    public PlantFaultTests() =>
        _manager = new InstanceManager(Catalog, _loop, new InstanceManagerOptions
        {
            RecordingDirectory = _directory,
            Modbus = new ModbusEndpointOptions { BindAddress = "127.0.0.1", PortRangeStart = 15920, PortRangeEnd = 15939 },
        });

    public void Dispose()
    {
        _manager.Dispose();
        _loop.Dispose();
        if (Directory.Exists(_directory))
        {
            Directory.Delete(_directory, recursive: true);
        }
    }

    [Fact]
    public void AnAnnouncedFault_IsAnAlarm_AndAHiddenOneIsNot()
    {
        PlantInstance plant = Create();
        Assert.True(plant.InjectFault("LT-101", TransmitterFault.OpenSensor, null, announced: true, "Prof"));
        Assert.True(plant.InjectFault("PT-101", TransmitterFault.Stuck, null, announced: false, "Prof"));
        Step(plant, 5);

        using PlantSubscription subscription = plant.Subscribe();
        Assert.True(subscription.Reader.TryRead(out PlantSnapshot? snapshot));
        ActiveAlarmInfo alarm = Assert.Single(snapshot.Alarms.Active);
        Assert.Equal(("fault:LT-101", 2), (alarm.Signal, alarm.Priority));
        Assert.DoesNotContain(plant.AlarmSignals, s => s.StartsWith("fault:", StringComparison.Ordinal));

        // A tela mostra o que o mestre lê: 3,6 mA em 0–1,2 m.
        Assert.Equal(-0.03, snapshot.Outputs[0], 1e-9);
        Assert.Equal(snapshot.Outputs[0], plant.GetState().Outputs[0].Value);
        Assert.Equal((float)snapshot.Outputs[0], plant.History().Samples[^1].Outputs[0]);

        PlantEvent[] events = [.. plant.Events.All().Where(e => e.Kind == PlantEventKinds.FaultInjected)];
        Assert.Equal([false, true], events.Select(e => e.Restricted));

        Assert.True(plant.RemoveFault("LT-101", "Prof"));
        Assert.False(plant.RemoveFault("LT-101", "Prof"));
        Step(plant, 1);
        Assert.Equal("PT-101", Assert.Single(plant.Faults).Signal);
        using PlantSubscription after = plant.Subscribe();
        Assert.True(after.Reader.TryRead(out snapshot));
        Assert.Empty(snapshot.Alarms.Active);
    }

    [Fact]
    public void WhatCannotFail_IsRefused()
    {
        PlantInstance plant = Create();
        Assert.False(plant.InjectFault("FV-101_position", TransmitterFault.Stuck, null, true));
        Assert.False(plant.InjectFault("LT-999", TransmitterFault.Stuck, null, true));
        Assert.False(plant.InjectFault("LT-101", TransmitterFault.None, null, true));
        Assert.False(plant.InjectFault("LT-101", TransmitterFault.Stuck, -1, true));
        Assert.Empty(plant.Faults);
    }

    [Fact]
    public void AFaultThatEnds_LeavesTheListAndTheLogSaysSo()
    {
        PlantInstance plant = Create();
        Assert.True(plant.InjectFault("LT-101", TransmitterFault.Electronics, 0.5, announced: true, "Prof"));
        Step(plant, 50);
        Assert.Single(plant.Faults);
        Step(plant, 1);
        Assert.Empty(plant.Faults);
        Assert.Equal(PlantEventKinds.FaultEnded, plant.Events.All()[^1].Kind);
        Assert.False(plant.Events.All()[^1].Restricted);
    }

    [Fact]
    public void OnAPausedPlant_TheFaultAppearsAtOnce()
    {
        PlantInstance plant = Create();
        Step(plant, 10);
        Assert.True(plant.Pause());
        Assert.True(plant.InjectFault("LT-101", TransmitterFault.OpenSensor, null, announced: true));

        Assert.Equal(-691, AnalogCodec.FromRegister(plant.Io.Image.Snapshot().InputRegisters[0]));
        using PlantSubscription subscription = plant.Subscribe();
        Assert.True(subscription.Reader.TryRead(out PlantSnapshot? snapshot));
        Assert.Single(snapshot.Alarms.Active);
        Assert.Single(plant.Faults);
    }

    [Fact]
    public void AResumedPlant_KeepsItsFaults()
    {
        PlantInstance plant = Create();
        Assert.True(plant.InjectFault("LT-101", TransmitterFault.Drift, 60, announced: true, "Prof"));
        Step(plant, 1_000);
        Assert.True(_manager.End(plant.Id));
        PlantSavedState saved = PlantSavedState.FromJson(plant.FinalState!.ToJson());

        PlantInstance resumed = _manager.Create(new CreatePlantRequest("caldeira", Id: plant.Id, Resume: saved)).Instance!;
        Step(resumed, 1);
        Assert.Equal(plant.Faults, resumed.Faults);
        Assert.Equal(49.99, Assert.Single(resumed.Io.GetFaults()).RemainingSeconds!.Value, 1e-9);
    }

    /// <summary>Estados salvos antes da Etapa 12 não têm os campos novos, e o texto de uma planta sem falha não mudou.</summary>
    [Fact]
    public void AStateWithoutFaults_HasNoNewFields()
    {
        PlantInstance plant = Create();
        Step(plant, 10);
        string json = plant.CaptureState()!.ToJson();

        Assert.DoesNotContain("faultStates", json, StringComparison.Ordinal);
        Assert.EndsWith("\"watchdogTripped\":false}}", json, StringComparison.Ordinal);
        Assert.Equal(json, PlantSavedState.FromJson(json).ToJson());
    }

    [Fact]
    public void ARecordingWithFaults_SaysWhenTheyWereActive_AndReplays()
    {
        PlantInstance plant = Create(record: true);
        Step(plant, 105);
        Assert.True(plant.InjectFault("LT-101", TransmitterFault.Drift, 1.0, announced: false));
        Step(plant, 50);
        Assert.True(plant.InjectFault("PT-101", TransmitterFault.OpenSensor, null, announced: false));
        Step(plant, 245);
        string path = plant.RecordingPath!;
        Assert.True(_manager.End(plant.Id));
        string original = File.ReadAllText(path);

        string[] lines = [.. original.Split('\n', StringSplitOptions.RemoveEmptyEntries).SkipWhile(l => l.StartsWith('#'))];
        int level = Array.IndexOf(lines[0].Split(','), "LT-101_fault");
        int pressure = Array.IndexOf(lines[0].Split(','), "PT-101_fault");
        Dictionary<string, string[]> rows = lines.Skip(1).Select(l => l.Split(',')).ToDictionary(r => r[0]);
        Assert.Equal("None", rows["100"][level]);
        Assert.Equal("Drift", rows["106"][level]);
        Assert.Equal("Drift", rows["200"][level]);
        Assert.Equal("None", rows["206"][level]); // 1 s depois
        Assert.Equal("OpenSensor", rows["156"][pressure]);
        Assert.Equal("OpenSensor", rows["400"][pressure]);

        var replayed = new StringWriter { NewLine = "\n" };
        Replayer.Replay(new StringReader(original), Caldeira, replayed);
        Assert.Equal(original, replayed.ToString());
    }

    [Theory]
    [InlineData(PlantRecorder.FormatWithoutFaults)]
    [InlineData(PlantRecorder.FormatWithoutInitialState)]
    public void PreviousFormats_HaveNoFaultColumns_AndStillReplay(string format)
    {
        var io = new PlantIo(ScenarioPlant.Create(Caldeira));
        var text = new StringBuilder();
        var recorder = new PlantRecorder(io, new RecordingHeader("caldeira", 101, 0.01, 10, format), line => text.Append(line).Append('\n'));
        for (int n = 0; n < 200; n++)
        {
            io.Step();
            recorder.OnStepCompleted();
        }

        string original = text.ToString();
        Assert.DoesNotContain("_fault", original, StringComparison.Ordinal);
        var replayed = new StringWriter { NewLine = "\n" };
        Replayer.Replay(new StringReader(original), Caldeira, replayed);
        Assert.Equal(original, replayed.ToString());
    }

    private PlantInstance Create(bool record = false) =>
        Assert.IsType<PlantInstance>(_manager.Create(new CreatePlantRequest("caldeira", Record: record)).Instance);

    private static void Step(PlantInstance plant, int steps)
    {
        for (int n = 0; n < steps; n++)
        {
            ((IRealTimeStepper)plant).Step();
        }
    }
}
