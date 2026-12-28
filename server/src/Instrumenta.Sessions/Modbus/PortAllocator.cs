using System.Diagnostics;

namespace Instrumenta.Sessions.Modbus;

/// <summary>
/// Portas Modbus da faixa das plantas: cada planta em execução fica com uma, devolvida quando ela termina.
/// </summary>
/// <remarks>
/// A busca começa depois da última porta entregue e dá a volta na faixa, para que a porta de uma planta que
/// acabou de terminar não vá logo para outra planta: o mestre da planta antiga, se reconectar, não cai na nova
/// (e, se cair, ainda passa pelo pareamento). Uma porta ocupada por outro programa é pulada.
/// </remarks>
internal sealed class PortAllocator
{
    private static readonly TimeSpan RetryInterval = TimeSpan.FromMilliseconds(25);

    private readonly Lock _gate = new();
    private readonly HashSet<int> _inUse = [];
    private readonly int _start;
    private readonly int _end;
    private readonly TimeSpan _preferredWait;
    private int _next;

    /// <param name="start">Primeira porta da faixa.</param>
    /// <param name="end">Última porta da faixa.</param>
    /// <param name="preferredWait">Quanto insistir na porta preferida (<see cref="ModbusEndpointOptions.PreferredPortWait"/>).</param>
    public PortAllocator(int start, int end, TimeSpan preferredWait = default)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(end, start);
        _start = start;
        _end = end;
        _next = start;
        _preferredWait = preferredWait;
    }

    public int InUseCount
    {
        get
        {
            lock (_gate)
            {
                return _inUse.Count;
            }
        }
    }

    /// <summary>
    /// Entrega a primeira porta livre em que <paramref name="tryBind"/> conseguir escutar; nula se nenhuma da
    /// faixa servir.
    /// </summary>
    /// <param name="tryBind">Tenta escutar na porta.</param>
    /// <param name="preferred">
    /// Porta que a planta tinha antes de hibernar (D14): é a primeira a ser tentada, para o mestre não precisar ser
    /// reconfigurado. Nula, ocupada ou fora da faixa, vale o rodízio.
    /// </param>
    public int? Allocate(Func<int, bool> tryBind, int? preferred = null)
    {
        ArgumentNullException.ThrowIfNull(tryBind);
        lock (_gate)
        {
            if (preferred is int wanted && wanted >= _start && wanted <= _end && !_inUse.Contains(wanted) && TryBindPreferred(wanted, tryBind))
            {
                _inUse.Add(wanted);
                return wanted;
            }

            int size = _end - _start + 1;
            for (int i = 0; i < size; i++)
            {
                int port = _start + ((_next - _start + i) % size);
                if (_inUse.Contains(port) || !tryBind(port))
                {
                    continue;
                }

                _inUse.Add(port);
                _next = port == _end ? _start : port + 1;
                return port;
            }

            return null;
        }
    }

    // Quem chama segura as travas da criação de plantas; por isso a espera é curta. Só acontece se outro programa, e
    // não outra planta, estiver com a porta. Conta o tempo real: é o sistema que está sendo esperado.
    private bool TryBindPreferred(int port, Func<int, bool> tryBind)
    {
        long start = Stopwatch.GetTimestamp();
        while (!tryBind(port))
        {
            if (Stopwatch.GetElapsedTime(start) >= _preferredWait)
            {
                return false;
            }

            Thread.Sleep(RetryInterval);
        }

        return true;
    }

    public void Release(int port)
    {
        lock (_gate)
        {
            _inUse.Remove(port);
        }
    }
}
