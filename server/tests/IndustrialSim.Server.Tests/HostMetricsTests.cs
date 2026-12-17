using System.Net.Http.Json;
using IndustrialSim.Contracts;

namespace IndustrialSim.Server.Tests;

/// <summary>CPU e memória do processo e da máquina, lidas de fora pelo ensaio de carga (Etapa 9A).</summary>
public class HostMetricsTests
{
    private static CancellationToken Cancel => TestContext.Current.CancellationToken;

    [Fact]
    public void ParseMemInfo_ReadsTotalAndAvailable()
    {
        const string text = """
            MemTotal:       12006532 kB
            MemFree:          402100 kB
            MemAvailable:   11873456 kB
            Buffers:           65432 kB
            """;

        (long? total, long? available) = HostMetrics.ParseMemInfo(text);

        Assert.Equal(12006532L * 1024, total);
        Assert.Equal(11873456L * 1024, available);
    }

    [Fact]
    public void ParseMemInfo_WithoutTheFields_GivesNull()
    {
        Assert.Equal((null, null), HostMetrics.ParseMemInfo("SwapTotal: 0 kB\nlinha sem dois-pontos\n"));
    }

    [Fact]
    public async Task Endpoint_DescribesTheProcessAndTheMachine()
    {
        using var factory = new SimulationFactory();
        using HttpClient client = factory.CreateClient();

        HostMetricsResponse? first = await client.GetFromJsonAsync<HostMetricsResponse>("/api/simulation/host", Cancel);
        HostMetricsResponse? second = await client.GetFromJsonAsync<HostMetricsResponse>("/api/simulation/host", Cancel);

        Assert.NotNull(first);
        Assert.NotNull(second);
        Assert.Equal(Environment.ProcessorCount, first.ProcessorCount);
        Assert.False(string.IsNullOrWhiteSpace(first.Os));
        Assert.False(string.IsNullOrWhiteSpace(first.Architecture));
        Assert.True(first.ProcessCpuSeconds > 0);
        Assert.True(second.ProcessCpuSeconds >= first.ProcessCpuSeconds);
        Assert.True(first.ProcessWorkingSetBytes > 0);
        Assert.True(first.ProcessUptimeSeconds > 0);
        Assert.NotNull(first.MachineMemoryTotalBytes);
        Assert.InRange(first.MachineMemoryAvailableBytes ?? -1, 0, first.MachineMemoryTotalBytes.Value);
    }
}
