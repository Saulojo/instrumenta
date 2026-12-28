using System.Net;
using System.Net.Sockets;
using System.Runtime.CompilerServices;
using Instrumenta.Modbus.Tests;
using Instrumenta.Sessions.Modbus;
using Instrumenta.Sessions.RealTime;

namespace Instrumenta.Sessions.Tests;

/// <summary>
/// O Modbus das plantas em execução: uma porta por planta, liberada no fim, e o pareamento por IP (D07, D38).
/// </summary>
public sealed class PlantModbusTests : IDisposable
{
    private static readonly ScenarioCatalog Catalog = ProductScenarios.Catalog();
    private static readonly IPAddress Local = IPAddress.Loopback;
    private static readonly IPAddress Other = IPAddress.Parse("127.0.0.2");
    private static readonly TimeSpan Silence = TimeSpan.FromMilliseconds(300);

    // Leitura de LT-101 (input register 0).
    private static readonly byte[] ReadLevel = [0x04, 0x00, 0x00, 0x00, 0x01];

    private readonly ManualTimeProvider _time = new();
    private readonly RealTimeLoop _loop = new();
    private readonly List<IDisposable> _disposables = [];

    public void Dispose()
    {
        foreach (IDisposable disposable in Enumerable.Reverse(_disposables))
        {
            disposable.Dispose();
        }

        _loop.Dispose();
    }

    private InstanceManager CreateManager(ModbusEndpointOptions? modbus = null)
    {
        var manager = new InstanceManager(Catalog, _loop, new InstanceManagerOptions { Modbus = modbus ?? new ModbusEndpointOptions() }, _time);
        _disposables.Add(manager);
        return manager;
    }

    private static PlantInstance Created(CreatePlantResult result)
    {
        Assert.Equal(CreatePlantStatus.Created, result.Status);
        return result.Instance!;
    }

    private async Task<RawModbusClient> Connect(PlantInstance plant, IPAddress from)
    {
        RawModbusClient client = await RawModbusClient.ConnectAsync(new IPEndPoint(IPAddress.Loopback, plant.Modbus.Port), from);
        _disposables.Add(client);
        return client;
    }

    /// <summary>
    /// Critério 1, passo a passo: um mestre escreve "fechar" em FV-101 e a posição real começa a mudar no passo
    /// seguinte (o critério admite até 2); a leitura de LT-101 pelo Modbus é a da planta no mesmo passo.
    /// </summary>
    [Fact]
    public async Task AWriteToFV101_MovesTheValveWithinTwoSteps_AndTheLT101ReadingMatchesThePlant()
    {
        PlantInstance plant = Created(CreateManager().Create(new CreatePlantRequest("caldeira")));
        var stepper = (IRealTimeStepper)plant;
        plant.Modbus.Pairing.Authorize(Local);
        RawModbusClient master = await Connect(plant, Local);
        for (int i = 0; i < 5; i++)
        {
            stepper.Step();
        }

        double positionBefore = Output(plant.GetState(), "FV-101_position");
        short countsBefore = await ReadInputRegister(master, 4);

        // Holding register 0 = 0 contagens = 4 mA = válvula fechada. A escrita fica na imagem até o passo seguinte.
        Assert.Equal([0x06, 0x00, 0x00, 0x00, 0x00], await master.RequestAsync(1, 0x06, 0x00, 0x00, 0x00, 0x00));
        Assert.Equal(positionBefore, Output(plant.GetState(), "FV-101_position"));

        stepper.Step();

        PlantState after = plant.GetState();
        Assert.Equal(0.0, Input(after, "FV-101_command"));
        Assert.True(Output(after, "FV-101_position") < positionBefore, "A posição de FV-101 não mudou no passo seguinte à escrita.");
        Assert.True(await ReadInputRegister(master, 4) < countsBefore, "A posição publicada no input register 4 não mudou.");

        // LT-101: contagens no formato 0–27648 pela faixa 0–1,2 m, com no máximo 1 contagem de diferença.
        for (int i = 0; i < 50; i++)
        {
            stepper.Step();
        }

        double level = Output(plant.GetState(), "LT-101");
        short levelCounts = await ReadInputRegister(master, 0);
        Assert.InRange(levelCounts - (27648.0 * level / 1.2), -1.0, 1.0);
    }

    [Fact]
    public void PortAllocator_RotatesThroughTheRange_SkipsBusyPorts_AndReleases()
    {
        var ports = new PortAllocator(100, 103);

        Assert.Equal(100, ports.Allocate(_ => true));
        Assert.Equal(102, ports.Allocate(p => p != 101)); // 101 ocupada por outro programa
        ports.Release(100);
        Assert.Equal(103, ports.Allocate(_ => true)); // a busca continua depois da última entregue
        Assert.Equal(100, ports.Allocate(_ => true)); // e dá a volta
        Assert.Equal(101, ports.Allocate(_ => true));
        Assert.Null(ports.Allocate(_ => true));
        Assert.Equal(4, ports.InUseCount);
    }

    /// <summary>Etapa 10: a porta pedida vem primeiro; ocupada ou fora da faixa, vale o rodízio.</summary>
    [Fact]
    public void PortAllocator_GivesThePreferredPort_WhenItIsFree()
    {
        var ports = new PortAllocator(100, 103);

        Assert.Equal(102, ports.Allocate(_ => true, preferred: 102));
        Assert.Equal(100, ports.Allocate(_ => true, preferred: 102)); // em uso por outra planta
        Assert.Equal(101, ports.Allocate(p => p != 103, preferred: 103)); // ocupada por outro programa
        Assert.Equal(103, ports.Allocate(_ => true, preferred: 999)); // fora da faixa
        Assert.Null(ports.Allocate(_ => true, preferred: 102));
    }

    /// <summary>
    /// Uma porta recém-fechada pode levar um instante para ficar livre (visto no CI, no Linux): a planta que volta
    /// espera por ela, em vez de obrigar o mestre a mudar de porta.
    /// </summary>
    [Fact]
    public void PortAllocator_InsistsOnThePreferredPort_ForAMoment()
    {
        var ports = new PortAllocator(100, 103, TimeSpan.FromSeconds(30));
        int attempts = 0;

        Assert.Equal(102, ports.Allocate(p => p == 102 && ++attempts == 4, preferred: 102));
        Assert.Equal(4, attempts);

        ports = new PortAllocator(100, 103, TimeSpan.FromMilliseconds(60));
        Assert.Equal(100, ports.Allocate(p => p != 102, preferred: 102)); // continua ocupada: vale o rodízio
    }

    /// <summary>Cada planta escuta numa porta própria da faixa.</summary>
    [Fact]
    public void EachPlantListensOnItsOwnPortInTheRange()
    {
        InstanceManager manager = CreateManager();
        PlantInstance a = Created(manager.Create(new CreatePlantRequest("caldeira")));
        PlantInstance b = Created(manager.Create(new CreatePlantRequest("caldeira")));

        Assert.NotEqual(a.Modbus.Port, b.Modbus.Port);
        Assert.All([a, b], p => Assert.InRange(p.Modbus.Port, 15000, 15999));
        Assert.Equal(IPAddress.Loopback, a.Modbus.LocalEndPoint.Address);
        Assert.Equal(1, a.Modbus.UnitId);
        Assert.Equal(2, manager.ModbusPortsInUse);
    }

    /// <summary>
    /// Encerrar a planta fecha as conexões e devolve a porta: outro programa consegue escutar nela, e uma
    /// planta nova a reaproveita. A faixa tem uma porta só, para outros testes em paralelo não a tomarem.
    /// </summary>
    [Fact]
    public async Task EndingAPlant_ClosesItsConnections_AndReleasesThePort()
    {
        int port = FreePort();
        InstanceManager manager = CreateManager(new ModbusEndpointOptions { PortRangeStart = port, PortRangeEnd = port });
        PlantInstance plant = Created(manager.Create(new CreatePlantRequest("caldeira")));
        Assert.Equal(port, plant.Modbus.Port);
        Assert.Equal(CreatePlantStatus.ModbusPortsExhausted, manager.Create(new CreatePlantRequest("caldeira")).Status);

        plant.Modbus.Pairing.Authorize(Local);
        RawModbusClient master = await Connect(plant, Local);
        Assert.Equal([0x04, 0x02, 0x36, 0x00], await master.RequestAsync(1, ReadLevel));

        manager.End(plant.Id);

        Assert.True(await master.WasClosedByServerAsync());
        Assert.Equal(0, manager.ModbusPortsInUse);
        using (var other = new TcpListener(IPAddress.Loopback, port))
        {
            other.Start();
        }

        PlantInstance next = Created(manager.Create(new CreatePlantRequest("caldeira")));
        Assert.Equal(port, next.Modbus.Port);
    }

    [Fact]
    public void WithoutAFreePort_ThePlantIsNotCreated_AndNoRecordingIsLeftBehind()
    {
        // Faixa de uma porta só, ocupada por outro programa.
        using var blocker = new TcpListener(IPAddress.Loopback, 0);
        blocker.Start();
        int busy = ((IPEndPoint)blocker.LocalEndpoint).Port;
        string recordings = Path.Combine(Path.GetTempPath(), "instrumenta-ports-" + Guid.NewGuid().ToString("N"));
        var manager = new InstanceManager(
            Catalog,
            _loop,
            new InstanceManagerOptions { RecordingDirectory = recordings, Modbus = new ModbusEndpointOptions { PortRangeStart = busy, PortRangeEnd = busy } },
            _time);
        _disposables.Add(manager);

        CreatePlantResult result = manager.Create(new CreatePlantRequest("caldeira", Record: true));

        Assert.Equal(CreatePlantStatus.ModbusPortsExhausted, result.Status);
        Assert.Null(result.Instance);
        Assert.Equal(0, manager.Count);
        Assert.Equal(0, manager.ModbusPortsInUse);
        Assert.False(Directory.Exists(recordings) && Directory.EnumerateFiles(recordings).Any());
    }

    /// <summary>
    /// Critério 3: numa planta autorizada só para 127.0.0.1, uma conexão de 127.0.0.2 não é atendida, vira um
    /// pedido de pareamento e é fechada ao ser recusada; durante o tempo de recusa, nova conexão do mesmo IP é
    /// fechada na hora, sem novo pedido.
    /// </summary>
    [Fact]
    public async Task OnAPlantAuthorizedOnlyFor127001_AConnectionFrom127002IsRefused()
    {
        PlantInstance plant = Created(CreateManager().Create(new CreatePlantRequest("caldeira")));
        MasterPairing pairing = plant.Modbus.Pairing;
        Assert.True(pairing.Authorize(Local));

        RawModbusClient authorized = await Connect(plant, Local);
        Assert.Equal([0x04, 0x02, 0x36, 0x00], await authorized.RequestAsync(1, ReadLevel));

        RawModbusClient intruder = await Connect(plant, Other);
        await intruder.SendAsync(intruder.Frame(1, 0x06, 0x00, 0x00, 0x00, 0x00));
        Assert.Null(await intruder.ReceiveAsync(Silence));
        PairingRequestInfo request = Assert.Single(pairing.Pending);
        Assert.Equal(Other, request.Address);
        Assert.Equal(1, request.WaitingConnections);
        Assert.Equal(_time.GetUtcNow() + TimeSpan.FromSeconds(60), request.ExpiresUtc);

        Assert.True(pairing.Refuse(request.Id));

        Assert.True(await intruder.WasClosedByServerAsync());
        Assert.Equal([Local], pairing.Authorized);
        Assert.Empty(pairing.Pending);
        Assert.Null(plant.Modbus.Device.Writes.Get(IO.ModbusArea.HoldingRegister, 0));

        // Logo depois da recusa: fechada na hora, sem pedido.
        RawModbusClient retry = await Connect(plant, Other);
        Assert.True(await retry.WasClosedByServerAsync());
        Assert.Empty(pairing.Pending);

        // Passado o tempo da recusa, uma nova conexão volta a pedir pareamento.
        _time.Advance(TimeSpan.FromSeconds(60));
        RawModbusClient later = await Connect(plant, Other);
        await WaitUntil(() => pairing.Pending.Count == 1);

        // E o mestre autorizado continua atendido o tempo todo.
        Assert.Equal([0x04, 0x02, 0x36, 0x00], await authorized.RequestAsync(1, ReadLevel));
        Assert.False(await later.WasClosedByServerAsync(Silence));
    }

    /// <summary>Sem resposta em 60 s, as conexões seguradas são fechadas; a próxima conexão abre outro pedido.</summary>
    [Fact]
    public async Task APairingRequestWithoutAnswerFor60s_ClosesTheConnection()
    {
        InstanceManager manager = CreateManager();
        PlantInstance plant = Created(manager.Create(new CreatePlantRequest("caldeira")));
        RawModbusClient master = await Connect(plant, Other);
        await WaitUntil(() => plant.Modbus.Pairing.Pending.Count == 1);
        Guid first = plant.Modbus.Pairing.Pending[0].Id;

        _time.Advance(TimeSpan.FromSeconds(59));
        Assert.Equal(0, manager.ExpirePairingRequests());
        _time.Advance(TimeSpan.FromSeconds(1));
        Assert.Equal(1, manager.ExpirePairingRequests());

        Assert.True(await master.WasClosedByServerAsync());
        Assert.False(plant.Modbus.Pairing.Accept(first));

        RawModbusClient again = await Connect(plant, Other);
        await WaitUntil(() => plant.Modbus.Pairing.Pending.Count == 1);
        Assert.NotEqual(first, plant.Modbus.Pairing.Pending[0].Id);
    }

    /// <summary>
    /// Aceitar autoriza o IP: as conexões seguradas (duas do mesmo IP, um só pedido) passam a ser atendidas e
    /// contam como clientes da planta, que não expira; retirar a autorização as fecha.
    /// </summary>
    [Fact]
    public async Task AcceptingAuthorizesTheAddress_MastersKeepThePlantAlive_AndRevokingClosesThem()
    {
        InstanceManager manager = CreateManager();
        PlantInstance plant = Created(manager.Create(new CreatePlantRequest("caldeira")));
        MasterPairing pairing = plant.Modbus.Pairing;
        RawModbusClient first = await Connect(plant, Other);
        RawModbusClient second = await Connect(plant, Other);
        await WaitUntil(() => pairing.Pending.Count == 1 && pairing.Pending[0].WaitingConnections == 2);
        Assert.Equal(0, plant.ClientCount);

        Assert.True(pairing.Accept(pairing.Pending[0].Id));

        Assert.Equal([0x04, 0x02, 0x36, 0x00], await first.RequestAsync(1, ReadLevel));
        Assert.Equal([0x04, 0x02, 0x36, 0x00], await second.RequestAsync(1, ReadLevel));
        Assert.Equal([Other], pairing.Authorized);
        Assert.Equal(2, plant.ClientCount);
        Assert.All(plant.Modbus.Connections, c => Assert.True(c.Authorized));

        _time.Advance(TimeSpan.FromHours(1));
        Assert.Equal(0, manager.ExpireIdle());

        Assert.True(pairing.Revoke(Other));

        Assert.True(await first.WasClosedByServerAsync());
        Assert.True(await second.WasClosedByServerAsync());
        await WaitUntil(() => plant.ClientCount == 0);
        Assert.Empty(pairing.Authorized);
        Assert.False(pairing.Revoke(Other));

        // Sem autorização, a próxima conexão volta a pedir pareamento.
        RawModbusClient third = await Connect(plant, Other);
        await WaitUntil(() => pairing.Pending.Count == 1);
    }

    [Fact]
    public async Task PendingRequests_AreLimitedPerPlant()
    {
        PlantInstance plant = Created(CreateManager(new ModbusEndpointOptions { MaxPendingRequests = 1 }).Create(new CreatePlantRequest("caldeira")));
        RawModbusClient first = await Connect(plant, Other);
        await WaitUntil(() => plant.Modbus.Pairing.Pending.Count == 1);

        RawModbusClient second = await Connect(plant, IPAddress.Parse("127.0.0.3"));

        Assert.True(await second.WasClosedByServerAsync());
        Assert.False(await first.WasClosedByServerAsync(Silence));
    }

    [Fact]
    public async Task UnitId_CanChangeWhileRunning()
    {
        PlantInstance plant = Created(CreateManager(new ModbusEndpointOptions { DefaultUnitId = 7 }).Create(new CreatePlantRequest("caldeira")));
        plant.Modbus.Pairing.Authorize(Local);
        RawModbusClient master = await Connect(plant, Local);

        Assert.Equal([0x04, 0x02, 0x36, 0x00], await master.RequestAsync(7, ReadLevel));
        Assert.Equal([0x84, 0x0B], await master.RequestAsync(1, ReadLevel));

        plant.Modbus.UnitId = 1;

        Assert.Equal([0x04, 0x02, 0x36, 0x00], await master.RequestAsync(1, ReadLevel));
    }

    /// <summary>Encerrar uma planta com pedido pendente fecha a conexão segurada e não deixa cliente preso.</summary>
    [Fact]
    public async Task EndingAPlant_ClosesPendingConnections()
    {
        InstanceManager manager = CreateManager();
        PlantInstance plant = Created(manager.Create(new CreatePlantRequest("caldeira")));
        RawModbusClient master = await Connect(plant, Other);
        await WaitUntil(() => plant.Modbus.Pairing.Pending.Count == 1);

        manager.End(plant.Id);

        Assert.True(await master.WasClosedByServerAsync(), "O mestre pendente não viu a conexão fechar em 5 s.");
        await WaitUntil(() => plant.Modbus.Connections.Count == 0);
        Assert.Equal(0, plant.ClientCount);
    }

    private static async Task WaitUntil(Func<bool> condition, [CallerArgumentExpression(nameof(condition))] string? expression = null)
    {
        DateTime deadline = DateTime.UtcNow.AddSeconds(5);
        while (!condition())
        {
            Assert.True(DateTime.UtcNow < deadline, $"Não foi atingido em 5 s: {expression}");
            await Task.Delay(10, TestContext.Current.CancellationToken);
        }
    }

    /// <summary>Uma porta livre no momento (dada pelo sistema e liberada em seguida).</summary>
    private static int FreePort()
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        return ((IPEndPoint)listener.LocalEndpoint).Port;
    }

    private static double Input(PlantState state, string name) => state.Inputs.Single(s => s.Name == name).Value;

    private static double Output(PlantState state, string name) => state.Outputs.Single(s => s.Name == name).Value;

    private static async Task<short> ReadInputRegister(RawModbusClient master, byte address)
    {
        byte[] response = await master.RequestAsync(1, 0x04, 0x00, address, 0x00, 0x01);
        Assert.Equal(4, response.Length);
        return (short)((response[2] << 8) | response[3]);
    }
}
