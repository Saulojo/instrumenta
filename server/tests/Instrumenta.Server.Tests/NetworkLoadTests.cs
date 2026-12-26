extern alias simrun;

using Instrumenta.Contracts;
using Instrumenta.Sessions;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using simrun::Instrumenta.SimRun;

namespace Instrumenta.Server.Tests;

/// <summary>
/// Ensaio de carga pela rede (<c>simrun carga-rede</c>, Etapa 9A) contra o servidor inteiro em memória, com mestres
/// Modbus de verdade em loopback: cria as plantas, pareia pela API, roda a malha e encerra tudo no fim. As metas de
/// tempo real são do ensaio na VM e não são cobradas aqui (o CI divide a máquina com outros testes).
/// </summary>
public class NetworkLoadTests(ITestOutputHelper output)
{
    private static CancellationToken Cancel => TestContext.Current.CancellationToken;

    [Fact]
    public async Task ShortRun_PairsEveryMaster_RunsTheLoop_AndEndsThePlants()
    {
        using var factory = new SimulationFactory();
        using HttpClient client = factory.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = false });
        client.DefaultRequestHeaders.Remove("Cookie"); // cada planta do ensaio é de um visitante
        using var log = new StringWriter();

        NetworkLoadReport report = await NetworkLoadCommand.RunAsync(
            client,
            new NetworkLoadSettings("127.0.0.1", Plants: 3, Minutes: 3.0 / 60.0),
            log,
            Cancel);
        output.WriteLine(log.ToString());

        Assert.Equal(3, report.Plants);
        Assert.Equal("caldeira", report.Scenario);
        Assert.Equal(0, report.Timeouts + report.ExceptionResponses + report.ConnectionErrors);
        Assert.True(report.NoErrors);

        // 3 mestres × cerca de 30 varreduras × 3 requisições (medições, comandos e heartbeat). O mínimo só garante que
        // a malha rodou: com a máquina ocupada pelos outros testes, o CI no Windows já fez 28 varreduras no total.
        Assert.InRange(report.MasterScans, 3 * 3, 3 * 40);
        // No fim do ensaio, um mestre pode ter a leitura medida e a varredura cancelada antes de terminar:
        // até 2 requisições a mais por mestre (visto no CI em ARM64: 277 requisições para 92 varreduras).
        Assert.InRange(report.ModbusRequests, report.MasterScans * 3, report.MasterScans * 3 + 2 * report.Plants);
        Assert.True(report.ModbusP99Ms > 0);
        Assert.True(report.CpuOfOneCore > 0);
        Assert.NotNull(report.MachineMemoryTotalMb);

        // Servidor novo: nenhum passo antes do ensaio, então nenhum aviso sobre métricas acumuladas.
        Assert.Empty(report.Warnings);

        // As plantas do ensaio foram encerradas.
        Assert.Equal(0, factory.Services.GetRequiredService<InstanceManager>().Count);
    }

    [Fact]
    public void MasterPlan_FromTheBoilerMap_ReadsTheMeasurements_AndWritesTheValvesAndHeartbeat()
    {
        var map = new IoMapResponse(
            Guid.NewGuid(),
            "caldeira",
            AnalogFormats.Counts27648,
            WordOrders.HighWordFirst,
            1,
            15000,
            [
                Row(ModbusAreas.InputRegister, 0, MonitorPointKinds.Analog),
                Row(ModbusAreas.InputRegister, 1, MonitorPointKinds.Analog),
                Row(ModbusAreas.InputRegister, 3, MonitorPointKinds.Analog),
                Row(ModbusAreas.InputRegister, 20, MonitorPointKinds.Diagnostic, length: 2),
                Row(ModbusAreas.HoldingRegister, 0, MonitorPointKinds.Analog),
                Row(ModbusAreas.HoldingRegister, 1, MonitorPointKinds.Analog),
                Row(ModbusAreas.HoldingRegister, 10, MonitorPointKinds.Heartbeat),
            ]);

        MasterPlan plan = MasterPlan.From(map);

        Assert.Equal(new MasterPlan(1, 0, 4, 0, 10), plan);

        // Nível e pressão no ponto de ajuste: válvula de água no valor de equilíbrio e combustível no meio da faixa.
        Assert.Equal([22748, 13824], plan.Commands([13824, 17280]));

        // Medições fora da faixa: comandos limitados a 0–27648.
        Assert.Equal([27648, 0], plan.Commands([0, unchecked((ushort)32511)]));
    }

    private static IoMapRow Row(string area, int address, string kind, int length = 1) =>
        new(area, address, address, length, "s", kind, "read", "int16", null, null, string.Empty, null, null);
}
