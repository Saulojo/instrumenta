namespace IndustrialSim.Sessions.Tests;

/// <summary>Etapa D2 (D47): histórico da sessão em memória, recente em todas as amostras e o resto a 1 Hz.</summary>
public sealed class PlantHistoryTests
{
    private static readonly double[] Inputs = [1, 0.5];
    private static readonly double[] Outputs = [0.6, 1e6, 2];

    [Fact]
    public void KeepsEverySampleOfTheRecentWindow_AndOnePerPeriodBeforeIt()
    {
        var history = new PlantHistory(recentSeconds: 10, coarsePeriodSeconds: 1);
        for (int i = 1; i <= 600; i++)
        {
            history.Add(i * 0.05, Inputs, Outputs); // 30 s a 20 Hz
        }

        IReadOnlyList<HistorySample> samples = history.Samples();
        double[] recent = [.. samples.Where(s => s.Time >= 20).Select(s => s.Time)];
        double[] coarse = [.. samples.Where(s => s.Time < 20).Select(s => s.Time)];

        Assert.Equal(201, recent.Length); // 20 s a 30 s, a 20 Hz
        Assert.Equal(20, coarse.Length); // 0,05 s, 1,05 s… a 1 Hz
        Assert.All(coarse.Zip(coarse.Skip(1)), pair => Assert.Equal(1.0, pair.Second - pair.First, 6));
        Assert.Equal(samples.Select(s => s.Time).Order(), samples.Select(s => s.Time));
        Assert.Equal([0.6f, 1e6f, 2f], samples[^1].Outputs);
        Assert.Equal([1f, 0.5f], samples[^1].Inputs);
    }

    [Fact]
    public void DropsTheOldestCoarseSamples_PastTheLimit()
    {
        var history = new PlantHistory(recentSeconds: 1, coarsePeriodSeconds: 1, maxCoarseSamples: 5);
        for (int i = 1; i <= 20 * 20; i++)
        {
            history.Add(i * 0.05, Inputs, Outputs);
        }

        IReadOnlyList<HistorySample> samples = history.Samples();
        Assert.Equal(5, samples.Count(s => s.Time < 19));
        Assert.True(samples[0].Time > 13);
    }

    [Fact]
    public void IgnoresSamplesOutOfOrder_AndClearForgetsEverything()
    {
        var history = new PlantHistory();
        history.Add(1, Inputs, Outputs);
        history.Add(1, Inputs, Outputs);
        history.Add(0.5, Inputs, Outputs);
        Assert.Equal(1, history.Count);

        history.Clear();
        Assert.Equal(0, history.Count);
        history.Add(0.05, Inputs, Outputs);
        Assert.Equal(0.05, Assert.Single(history.Samples()).Time);
    }
}
