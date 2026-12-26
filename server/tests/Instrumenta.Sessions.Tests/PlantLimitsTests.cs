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
