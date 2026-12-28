using System.Net;
using Instrumenta.IO;

namespace Instrumenta.Modbus.Tests;

/// <summary>Etapa 11 (D84): duas conexões que escrevem o mesmo endereço com menos de 1 s entre elas estão em conflito.</summary>
public sealed class WriteConflictTests
{
    private static readonly DateTimeOffset Start = new(2026, 12, 28, 12, 0, 0, TimeSpan.Zero);
    private static readonly WriteSource First = new("10.0.0.1", 1, 50001);
    private static readonly WriteSource Second = new("10.0.0.2", 2, 50002);

    private readonly WriteLog _log = new(1, 11) { HeartbeatRegister = 10 };
    private readonly List<WriteConflict> _started = [];

    public WriteConflictTests() => _log.ConflictsStarted += _started.AddRange;

    private void Write(WriteSource source, double seconds, int address = 0, int count = 1, ModbusArea area = ModbusArea.HoldingRegister) =>
        _log.Record(area, address, count, source, Start.AddSeconds(seconds));

    private IReadOnlyList<WriteConflict> Active(double seconds) => _log.Conflicts(Start.AddSeconds(seconds));

    [Theory]
    [InlineData(0.0, true)]
    [InlineData(0.999, true)]
    [InlineData(1.0, false)]
    [InlineData(5.0, false)]
    public void TheWindow_IsOneSecond(double gap, bool conflict)
    {
        Write(First, 0);
        Write(Second, gap);
        Assert.Equal(conflict, _started.Count == 1);
        Assert.Equal(conflict, Active(gap).Count == 1);
    }

    [Fact]
    public void OneMasterAlone_OrOnOtherRegisters_OrTheHeartbeat_IsNoConflict()
    {
        for (int n = 0; n < 20; n++)
        {
            Write(First, 0.1 * n, address: 0);
            Write(Second, 0.1 * n, address: 1);
            Write(First, 0.1 * n, address: 10);
            Write(Second, 0.1 * n, address: 10);
        }

        Assert.Empty(_started);
        Assert.Empty(Active(2));
    }

    [Fact]
    public void ALastingConflict_StartsOnce_AndEndsAfterTheHold()
    {
        for (int n = 0; n < 100; n++)
        {
            Write(n % 2 == 0 ? First : Second, 0.1 * n);
        }

        WriteConflict conflict = Assert.Single(Active(10));
        Assert.Single(_started);
        Assert.Equal(["10.0.0.1", "10.0.0.2"], conflict.Writers);
        Assert.Equal((Start.AddSeconds(0.1), Start.AddSeconds(9.9)), (conflict.SinceUtc, conflict.LastUtc));
        Assert.Single(Active(14.8));
        Assert.Empty(Active(14.9));

        Write(First, 20);
        Write(Second, 20.1);
        Assert.Equal(2, _started.Count);
    }

    /// <summary>Dois mestres atrás do mesmo IP também são percebidos, e a porta os distingue.</summary>
    [Fact]
    public void TwoConnectionsFromOneAddress_AreToldApartByPort()
    {
        Write(First, 0);
        Write(First with { ConnectionId = 3, Port = 50003 }, 0.5);
        Assert.Equal(["10.0.0.1:50001", "10.0.0.1:50003"], Assert.Single(Active(1)).Writers);
        Write(Second, 0.6);
        Assert.Equal(["10.0.0.1:50001", "10.0.0.1:50003", "10.0.0.2"], Assert.Single(Active(1)).Writers);
        Assert.Single(_started);
    }

    [Fact]
    public void AMasterThatReconnects_DoesNotFightItself()
    {
        Write(First, 0);
        _log.ConnectionClosed(1);
        Write(First with { ConnectionId = 4, Port = 50009 }, 0.2);
        Assert.Empty(_started);
        Assert.Equal("10.0.0.1", _log.Get(ModbusArea.HoldingRegister, 0)?.Author);
    }

    [Fact]
    public void ABlockWrite_ConflictsOnlyWhereItOverlaps()
    {
        Write(First, 0, address: 0, count: 2);
        Write(Second, 0.1, address: 1, count: 3);
        Write(First, 0.1, address: 0, area: ModbusArea.Coil);
        Write(Second, 0.2, address: 0, area: ModbusArea.Coil);
        Assert.Equal([(ModbusArea.Coil, 0), (ModbusArea.HoldingRegister, 1)], Active(1).Select(c => (c.Area, c.Address)).Order());
    }

    /// <summary>Pelo TCP: o servidor identifica a conexão de cada escrita e esquece a que fechou.</summary>
    [Fact]
    public async Task TheServer_TellsConnectionsApart()
    {
        var device = new ModbusDevice(new IoImage(1, 6, 11, 110), heartbeatRegister: 10);
        using var server = new ModbusTcpServer(device, new TestGate(GateMode.Allow));
        server.Start(new IPEndPoint(IPAddress.Loopback, 0));
        using RawModbusClient one = await RawModbusClient.ConnectAsync(server.LocalEndPoint!);
        await one.RequestAsync(1, 0x06, 0x00, 0x00, 0x00, 0x01);
        using (RawModbusClient two = await RawModbusClient.ConnectAsync(server.LocalEndPoint!))
        {
            await two.RequestAsync(1, 0x06, 0x00, 0x00, 0x00, 0x02);
            await two.RequestAsync(1, 0x06, 0x00, 0x01, 0x00, 0x02);
            Assert.Equal(
                [$"127.0.0.1:{one.LocalEndPoint.Port}", $"127.0.0.1:{two.LocalEndPoint.Port}"],
                Assert.Single(device.Writes.Conflicts(DateTimeOffset.UtcNow)).Writers);
        }

        for (int n = 0; n < 500 && server.Connections.Count > 1; n++)
        {
            await Task.Delay(10, TestContext.Current.CancellationToken);
        }

        await one.RequestAsync(1, 0x06, 0x00, 0x01, 0x00, 0x03);
        Assert.Single(device.Writes.Conflicts(DateTimeOffset.UtcNow));
    }
}
