using Instrumenta.Contracts;

namespace Instrumenta.SimRun.Tests;

/// <summary>Atraso do passo só no intervalo entre duas leituras (critério 3 da Etapa 12B).</summary>
public class WindowLatenessTests
{
    [Fact]
    public void Between_IgnoresWhatCameBefore()
    {
        // Antes, 1.000 passos muito atrasados; no intervalo, 99 em até 0,01 ms e um em até 0,04 ms.
        var before = new LoopLatenessResponse(0.01, [0, 0, 0, 0, 1_000]);
        Assert.Equal(new WindowLateness(100, 0.01, 0.04), WindowLateness.Between(before, new LoopLatenessResponse(0.01, [99, 0, 0, 1, 1_000])));
        Assert.Equal(new WindowLateness(100, 0.04, 0.07), WindowLateness.Between(before, new LoopLatenessResponse(0.01, [98, 0, 0, 1, 1_000, 0, 1])));
        Assert.Equal(new WindowLateness(0, 0, 0), WindowLateness.Between(before, before));
        Assert.Equal(new WindowLateness(1, 0.01, 0.01), WindowLateness.Between(new LoopLatenessResponse(0.01, []), new LoopLatenessResponse(0.01, [1])));
    }
}
