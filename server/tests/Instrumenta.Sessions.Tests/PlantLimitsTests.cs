using Instrumenta.Sessions.Modbus;
using Instrumenta.Sessions.RealTime;

namespace Instrumenta.Sessions.Tests;

/// <summary>Limites por dono e por endereço e prazo das plantas de visitante (Etapa 10, RNF06).</summary>
public sealed class PlantLimitsTests : IDisposable
{
    private static readonly ScenarioCatalog Catalog = ProductScenarios.Catalog();

    private readonly Clock _time = new();
    private readonly RealTimeLoop _loop = new();
    private readonly InstanceManager _manager;

    public PlantLimitsTests() => _manager = new InstanceManager(
        Catalog,
        _loop,
        new InstanceManagerOptions { Modbus = new ModbusEndpointOptions { BindAddress = "127.0.0.1", PortRangeStart = 15960, PortRangeEnd = 15979 } },
        _time);

    public void Dispose()
    {
        _manager.Dispose();
        _loop.Dispose();
    }

    private sealed class Clock : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = new(2027, 1, 4, 12, 0, 0, TimeSpan.Zero);

        public override DateTimeOffset GetUtcNow() => Now;
    }

    private CreatePlantResult Create(string owner, string address) => _manager.Create(new CreatePlantRequest(
        "caldeira", OwnerId: owner, Limits: new PlantLimits(1, address, 2, TimeSpan.FromMinutes(60))));

    [Fact]
    public void EachOwnerAndAddress_HasItsLimit()
    {
        PlantInstance first = Create("a", "1.1.1.1").Instance!;
        Assert.Equal(CreatePlantStatus.OwnerLimitReached, Create("a", "2.2.2.2").Status);
        Assert.Equal(CreatePlantStatus.Created, Create("b", "1.1.1.1").Status);
        Assert.Equal(CreatePlantStatus.AddressLimitReached, Create("c", "1.1.1.1").Status);
        Assert.Equal(CreatePlantStatus.Created, Create("c", "2.2.2.2").Status);

        _manager.End(first.Id);
        Assert.Equal(CreatePlantStatus.Created, Create("a", "1.1.1.1").Status);
    }

    private PlantInstance CreateSaved(string owner = "a") => _manager.Create(new CreatePlantRequest(
        "caldeira", OwnerId: owner, Saved: true)).Instance!;

    private void After(double minutes, params PlantInstance[] ended)
    {
        _time.Now += TimeSpan.FromMinutes(minutes);
        Assert.Equal(ended.Length, _manager.ExpireIdle());
        Assert.All(ended, p => Assert.Equal(EndReason.Expired, p.EndReason));
    }

    /// <summary>Sem página e sem mestre, a planta salva sai em 5 minutos; voltar antes disso recomeça a conta.</summary>
    [Fact]
    public void ASavedPlant_LeftAlone_GoesInFiveMinutes()
    {
        PlantInstance plant = CreateSaved();
        IDisposable page = plant.AttachClient();
        After(10);
        page.Dispose();
        After(4);
        plant.AttachClient().Dispose(); // recarregou a página
        After(4);
        After(1, plant);
    }

    /// <summary>Página aberta e esquecida: 30 minutos desde o último comando.</summary>
    [Fact]
    public void ASavedPlant_WithAForgottenPage_GoesInHalfAnHour()
    {
        PlantInstance plant = CreateSaved();
        using IDisposable page = plant.AttachClient();
        After(29);
        plant.Touch();
        After(29);
        After(1, plant);
    }

    /// <summary>Com um mestre conectado, nunca, mesmo sem página; quando ele sai, valem os 5 minutos.</summary>
    [Fact]
    public void ASavedPlant_WithAMaster_StaysForAsLongAsItIsConnected()
    {
        PlantInstance plant = CreateSaved();
        IDisposable page = plant.AttachClient();
        IDisposable master = plant.AttachMaster();
        After(600);
        page.Dispose();
        After(600);
        master.Dispose();
        master.Dispose();
        Assert.Equal((0, 0), plant.Usage);
        After(4);
        After(1, plant);
    }

    /// <summary>Para abrir outra, sai a do mesmo dono parada há mais tempo; as em uso e as de visitante ficam.</summary>
    [Fact]
    public void MakingRoom_EndsTheLongestIdle_AndNeverOneInUse()
    {
        PlantInstance visitor = Create("a", "1.1.1.1").Instance!;
        PlantInstance someoneElses = CreateSaved("b");
        PlantInstance watched = CreateSaved();
        using IDisposable page = watched.AttachClient();
        PlantInstance controlled = CreateSaved();
        using IDisposable master = controlled.AttachMaster();
        PlantInstance older = CreateSaved();
        _time.Now += TimeSpan.FromMinutes(1);
        PlantInstance newer = CreateSaved();

        Assert.True(_manager.EndLongestIdle("a"));
        Assert.Equal(InstanceStatus.Ended, older.Status);
        Assert.True(_manager.EndLongestIdle("a"));
        Assert.Equal(InstanceStatus.Ended, newer.Status);
        Assert.False(_manager.EndLongestIdle("a"));
        Assert.All([visitor, someoneElses, watched, controlled], p => Assert.Equal(InstanceStatus.Running, p.Status));
    }

    /// <summary>O prazo vale mesmo com alguém usando; sem uso, a planta expira antes, pelo tempo parado.</summary>
    [Fact]
    public void ThePlantEnds_AtItsTimeLimit_EvenInUse()
    {
        PlantInstance used = Create("a", "1.1.1.1").Instance!;
        PlantInstance idle = Create("b", "1.1.1.1").Instance!;
        using IDisposable client = used.AttachClient();
        Assert.Equal(_time.Now.AddMinutes(60), used.ExpiresUtc);

        _time.Now += TimeSpan.FromMinutes(31);
        Assert.Equal(1, _manager.ExpireIdle());
        Assert.Equal(EndReason.Expired, idle.EndReason);

        _time.Now += TimeSpan.FromMinutes(28);
        Assert.Equal(0, _manager.ExpireIdle());
        _time.Now += TimeSpan.FromMinutes(1);
        Assert.Equal(1, _manager.ExpireIdle());
        Assert.Equal(EndReason.TimeLimit, used.EndReason);
    }
}
