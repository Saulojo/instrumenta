using Instrumenta.Core.Scenarios;
using Instrumenta.IO;
using Instrumenta.Sessions.Modbus;
using Instrumenta.Sessions.RealTime;
using Instrumenta.Sessions.Recording;

namespace Instrumenta.Sessions.Tests;

/// <summary>Etapa 10: encerrar uma planta guardando o estado e retomá-la com o mesmo identificador (D14).</summary>
public sealed class ResumeTests : IDisposable
{
    private static readonly ScenarioCatalog Catalog = ProductScenarios.Catalog();

    private readonly string _directory = Path.Combine(Path.GetTempPath(), "instrumenta-resume-" + Guid.NewGuid().ToString("N"));
    private readonly RealTimeLoop _loop = new(); // sem Start: o teste dá os passos
    private readonly InstanceManager _manager;

    public ResumeTests() =>
        _manager = new InstanceManager(Catalog, _loop, new InstanceManagerOptions
        {
            RecordingDirectory = _directory,

            // Faixa só destes testes: os outros, em paralelo, não tomam a porta devolvida.
            Modbus = new ModbusEndpointOptions { BindAddress = "127.0.0.1", PortRangeStart = 15940, PortRangeEnd = 15959 },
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
    public void AResumedPlant_HasTheSavedHashSettingsAndPort_AndContinuesBitForBit()
    {
        PlantInstance plant = Create(new CreatePlantRequest("caldeira", NoiseSeed: 42, Record: true));
        PlantInstance twin = Create(new CreatePlantRequest("caldeira", NoiseSeed: 42));
        foreach (PlantInstance p in new[] { plant, twin })
        {
            Assert.Equal(SettingsUpdateResult.Applied, p.UpdateSettings(new PlantSettingsUpdate(
                Format: AnalogFormat.Counts10000, UnitId: 17, MasterPolicy: MasterPolicy.Single)));
            Assert.True(p.SetDisturbance("FV-103_command", 0.7));
            Assert.True(p.Force(ModbusArea.InputRegister, "PT-101", 9.0));
            Step(p, 1_500);
        }

        int port = plant.Modbus.Port;
        Assert.Null(plant.FinalState);
        Assert.True(_manager.End(plant.Id));
        PlantSavedState saved = Assert.IsType<PlantSavedState>(plant.FinalState);

        // Passa pelo texto que vai ao banco.
        PlantSavedState read = PlantSavedState.FromJson(saved.ToJson());
        PlantInstance resumed = Create(new CreatePlantRequest("caldeira", Record: true, Id: plant.Id, PreferredPort: port, Resume: read));

        Assert.Equal(plant.Id, resumed.Id);
        Assert.Equal(port, resumed.Modbus.Port);
        Assert.Equal(42UL, resumed.NoiseSeed);
        Assert.Equal(saved.StateHash, resumed.CaptureState()!.StateHash);
        Assert.Equal(saved.ToJson(), resumed.CaptureState()!.ToJson());
        Assert.Equal(17, resumed.Settings.UnitId);
        Assert.Equal(MasterPolicy.Single, resumed.Settings.MasterPolicy);
        Assert.Equal(AnalogFormat.Counts10000, resumed.Settings.Io.Format);
        Assert.Equal("PT-101", Assert.Single(resumed.Io.GetForced()).Signal);

        Step(twin, 2_000);
        Step(resumed, 2_000);
        Assert.Equal(twin.GetState().Outputs, resumed.GetState().Outputs);
        Assert.Equal(twin.CaptureState()!.ToJson(), resumed.CaptureState()!.ToJson());
    }

    [Fact]
    public void EachSessionOfAPlant_IsRecordedInItsOwnFile_AndBothReplay()
    {
        PlantInstance first = Create(new CreatePlantRequest("caldeira", Record: true));
        Step(first, 300);
        _manager.End(first.Id);
        PlantInstance second = Create(new CreatePlantRequest("caldeira", Record: true, Id: first.Id, Resume: first.FinalState));
        Step(second, 300);
        Assert.True(second.Restart());
        Step(second, 100);
        _manager.End(second.Id);

        string[] files = [.. Directory.GetFiles(_directory).Select(f => Path.GetFileName(f)).Order(StringComparer.Ordinal)];
        Assert.Equal([$"{first.Id:N}-1.csv", $"{first.Id:N}-2.csv", $"{first.Id:N}.csv"], files);
        foreach (string file in files)
        {
            string original = File.ReadAllText(Path.Combine(_directory, file));
            var copy = new StringWriter { NewLine = "\n" };
            Replayer.Replay(new StringReader(original), Catalog.Scenarios.Single(s => s.Id == "caldeira").Definition, copy);
            Assert.Equal(original, copy.ToString());
        }
    }

    [Fact]
    public void APausedPlant_ResumesPaused_WithItsAlarms()
    {
        PlantInstance plant = Create(new CreatePlantRequest("caldeira"));
        plant.UpdateSettings(new PlantSettingsUpdate(WatchdogEnabled: true, WatchdogTimeoutSeconds: 0.5));
        Step(plant, 100);
        Assert.True(plant.Pause());
        _manager.End(plant.Id);

        PlantInstance resumed = Create(new CreatePlantRequest("caldeira", Resume: plant.FinalState));
        using PlantSubscription subscription = resumed.Subscribe();

        Assert.Equal(InstanceStatus.Paused, resumed.Status);
        Assert.True(subscription.Reader.TryRead(out PlantSnapshot? snapshot));
        Assert.Contains(snapshot.Alarms.Active, a => a.Signal == "watchdog");
        Step(resumed, 50);
        Assert.Equal(100, resumed.GetState().StepCount);
        Assert.True(resumed.Resume());
    }

    [Fact]
    public void ThePreferredPortInUse_GivesAnother_AndARunningIdIsNotDuplicated()
    {
        PlantInstance a = Create(new CreatePlantRequest("caldeira"));
        PlantInstance b = Create(new CreatePlantRequest("caldeira", PreferredPort: a.Modbus.Port));
        Assert.NotEqual(a.Modbus.Port, b.Modbus.Port);

        CreatePlantResult again = _manager.Create(new CreatePlantRequest("caldeira", Id: a.Id));
        Assert.Equal(CreatePlantStatus.AlreadyRunning, again.Status);
        Assert.Same(a, again.Instance);
        Assert.Equal(2, _manager.Count);
    }

    [Fact]
    public void AStateThatDoesNotFit_IsRefused_AndNothingIsCreated()
    {
        PlantInstance plant = Create(new CreatePlantRequest("caldeira"));
        Step(plant, 10);
        _manager.End(plant.Id);
        PlantSavedState saved = plant.FinalState!;

        PlantSavedState[] bad =
        [
            saved with { ScenarioId = "outro" },
            saved with { StateHash = "0000000000000000" },
            saved with { Io = saved.Io with { Coils = [] } },
        ];
        foreach (PlantSavedState state in bad)
        {
            Assert.Equal(CreatePlantStatus.StateMismatch, _manager.Create(new CreatePlantRequest("caldeira", Resume: state)).Status);
        }

        Assert.Equal(0, _manager.Count);
        Assert.Equal(0, _manager.ModbusPortsInUse);
        Assert.Throws<CheckpointMismatchException>(() => PlantSavedState.FromJson("{}"));
        Assert.Throws<CheckpointMismatchException>(() => PlantSavedState.FromJson((saved with { Version = 99 }).ToJson()));
    }

    private PlantInstance Create(CreatePlantRequest request)
    {
        CreatePlantResult result = _manager.Create(request);
        Assert.Equal(CreatePlantStatus.Created, result.Status);
        return result.Instance!;
    }

    private static void Step(PlantInstance plant, int steps)
    {
        for (int n = 0; n < steps; n++)
        {
            ((IRealTimeStepper)plant).Step();
        }
    }
}
