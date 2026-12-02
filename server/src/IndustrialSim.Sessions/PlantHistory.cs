namespace IndustrialSim.Sessions;

/// <summary>Uma amostra do histórico: entradas e saídas externas em SI (D06), em <c>float</c> para caber na memória.</summary>
/// <param name="Time">Tempo simulado desde o último reinício, em segundos.</param>
/// <param name="Inputs">Entradas externas, na ordem do cenário.</param>
/// <param name="Outputs">Saídas externas, na ordem do cenário.</param>
public sealed record HistorySample(double Time, float[] Inputs, float[] Outputs);

/// <summary>Histórico de uma planta num reinício (<paramref name="Run"/>), da amostra mais antiga à mais nova.</summary>
public sealed record HistorySnapshot(int Run, IReadOnlyList<HistorySample> Samples);

/// <summary>
/// Histórico da sessão de uma planta, em memória (D47): os últimos <see cref="RecentSeconds"/> em todas as
/// amostras publicadas (20 Hz) e o resto reduzido a uma amostra a cada <see cref="CoarsePeriodSeconds"/>, até
/// <see cref="MaxCoarseSamples"/> (as mais antigas saem). Reiniciar a planta o zera (D41). Não é seguro para
/// várias threads: a planta o usa sob a trava dela.
/// </summary>
public sealed class PlantHistory
{
    /// <summary>Janela recente, com todas as amostras (a mesma da faixa de tendências da IHM).</summary>
    public const double DefaultRecentSeconds = 120;

    /// <summary>Intervalo das amostras mais antigas que a janela recente.</summary>
    public const double DefaultCoarsePeriodSeconds = 1;

    /// <summary>
    /// Amostras reduzidas guardadas no máximo: 12 h a 1 Hz. Com os 20 sinais da caldeira em <c>float</c>, cerca de
    /// 3,5 MB por planta (RNF07).
    /// </summary>
    public const int DefaultMaxCoarseSamples = 12 * 3600;

    private readonly Queue<HistorySample> _recent = new();
    private readonly Queue<HistorySample> _coarse = new();
    private double _lastCoarseTime = double.NegativeInfinity;

    public PlantHistory(
        double recentSeconds = DefaultRecentSeconds,
        double coarsePeriodSeconds = DefaultCoarsePeriodSeconds,
        int maxCoarseSamples = DefaultMaxCoarseSamples)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(recentSeconds);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(coarsePeriodSeconds);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(maxCoarseSamples);
        RecentSeconds = recentSeconds;
        CoarsePeriodSeconds = coarsePeriodSeconds;
        MaxCoarseSamples = maxCoarseSamples;
    }

    public double RecentSeconds { get; }

    public double CoarsePeriodSeconds { get; }

    public int MaxCoarseSamples { get; }

    /// <summary>Amostras guardadas.</summary>
    public int Count => _recent.Count + _coarse.Count;

    /// <summary>
    /// Guarda uma amostra. Amostras fora de ordem (tempo menor ou igual ao da última) são ignoradas: a planta só
    /// volta no tempo ao reiniciar, e o reinício chama <see cref="Clear"/>.
    /// </summary>
    public void Add(double time, IReadOnlyList<double> inputs, IReadOnlyList<double> outputs)
    {
        if (time <= LastTime)
        {
            return;
        }

        _recent.Enqueue(new HistorySample(time, ToFloats(inputs), ToFloats(outputs)));
        LastTime = time;

        // O que sai da janela recente fica só se estiver a um período da última amostra reduzida.
        while (_recent.TryPeek(out HistorySample? oldest) && oldest.Time < time - RecentSeconds)
        {
            _recent.Dequeue();
            if (oldest.Time >= _lastCoarseTime + CoarsePeriodSeconds - 1e-9)
            {
                _coarse.Enqueue(oldest);
                _lastCoarseTime = oldest.Time;
                if (_coarse.Count > MaxCoarseSamples)
                {
                    _coarse.Dequeue();
                }
            }
        }
    }

    /// <summary>Tempo da última amostra guardada.</summary>
    public double LastTime { get; private set; } = double.NegativeInfinity;

    /// <summary>Esquece tudo (reinício da planta).</summary>
    public void Clear()
    {
        _recent.Clear();
        _coarse.Clear();
        _lastCoarseTime = double.NegativeInfinity;
        LastTime = double.NegativeInfinity;
    }

    /// <summary>Cópia das amostras, da mais antiga à mais nova (as amostras em si não mudam depois de guardadas).</summary>
    public IReadOnlyList<HistorySample> Samples() => [.. _coarse, .. _recent];

    private static float[] ToFloats(IReadOnlyList<double> values)
    {
        var result = new float[values.Count];
        for (int i = 0; i < result.Length; i++)
        {
            result[i] = (float)values[i];
        }

        return result;
    }
}
