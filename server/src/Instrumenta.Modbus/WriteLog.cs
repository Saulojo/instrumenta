using Instrumenta.IO;

namespace Instrumenta.Modbus;

/// <summary>Quem escreve: o mestre e a conexão por onde a escrita veio.</summary>
/// <param name="Author">IP do mestre.</param>
/// <param name="ConnectionId">Conexão; 0 se não se sabe, e então a escrita não conta para conflitos.</param>
/// <param name="Port">Porta de origem, para distinguir dois mestres do mesmo IP.</param>
public readonly record struct WriteSource(string Author, long ConnectionId = 0, int Port = 0)
{
    public static implicit operator WriteSource(string author) => new(author);
}

/// <summary>Última escrita num endereço: quem escreveu e quando.</summary>
/// <param name="Source">Mestre e conexão.</param>
/// <param name="TimeUtc">Horário da escrita.</param>
public readonly record struct WriteRecord(WriteSource Source, DateTimeOffset TimeUtc)
{
    /// <summary>Autor da escrita: o IP do mestre Modbus.</summary>
    public string Author => Source.Author;
}

/// <summary>Um endereço escrito, com a sua última escrita.</summary>
/// <param name="Area">Coil ou holding register.</param>
/// <param name="Address">Endereço em base 0.</param>
/// <param name="Write">Última escrita.</param>
public sealed record WriteEntry(ModbusArea Area, int Address, WriteRecord Write);

/// <summary>Dois ou mais mestres escrevendo no mesmo endereço ao mesmo tempo (D84).</summary>
/// <param name="Area">Coil ou holding register.</param>
/// <param name="Address">Endereço em base 0.</param>
/// <param name="Sources">Conexões que disputam o endereço, na ordem em que apareceram.</param>
/// <param name="SinceUtc">Início da disputa.</param>
/// <param name="LastUtc">Última escrita em disputa.</param>
public sealed record WriteConflict(
    ModbusArea Area, int Address, IReadOnlyList<WriteSource> Sources, DateTimeOffset SinceUtc, DateTimeOffset LastUtc)
{
    /// <summary>Nomes dos mestres para a tela: o IP, com a porta de origem quando dois têm o mesmo.</summary>
    public IReadOnlyList<string> Writers =>
        [.. Sources.Select(s => Sources.Count(o => o.Author == s.Author) > 1
            ? string.Create(System.Globalization.CultureInfo.InvariantCulture, $"{s.Author}:{s.Port}")
            : s.Author)];
}

/// <summary>
/// Autor e horário da última escrita em cada coil e holding register de uma planta, para o monitor de
/// registradores (Etapa 8), e os conflitos entre mestres (Etapa 11). Dimensionado como a imagem de I/O; thread-safe.
/// </summary>
public sealed class WriteLog
{
    /// <summary>Escritas de duas conexões com menos deste tempo entre elas são um conflito.</summary>
    public static readonly TimeSpan ConflictWindow = TimeSpan.FromSeconds(1);

    /// <summary>Por quanto tempo um conflito continua ativo depois da última escrita em disputa.</summary>
    public static readonly TimeSpan ConflictHold = TimeSpan.FromSeconds(5);

    private readonly Lock _gate = new();
    private readonly WriteRecord?[] _coils;
    private readonly WriteRecord?[] _holdingRegisters;
    private readonly Dictionary<(ModbusArea Area, int Address), WriteConflict> _conflicts = [];

    public WriteLog(int coilCount, int holdingRegisterCount)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(coilCount);
        ArgumentOutOfRangeException.ThrowIfNegative(holdingRegisterCount);
        _coils = new WriteRecord?[coilCount];
        _holdingRegisters = new WriteRecord?[holdingRegisterCount];
    }

    /// <summary>
    /// Holding register do heartbeat, que não entra nos conflitos: dois mestres que dividem as malhas podem mandar, cada
    /// um, o seu (D84). Nulo se a planta não tem.
    /// </summary>
    public int? HeartbeatRegister { get; init; }

    /// <summary>
    /// Uma escrita deu início a conflitos (um por endereço). Chamado na thread da conexão que escreveu, fora da trava.
    /// </summary>
    public event Action<IReadOnlyList<WriteConflict>>? ConflictsStarted;

    /// <summary>Registra a escrita de <paramref name="count"/> endereços a partir de <paramref name="start"/>.</summary>
    public void Record(ModbusArea area, int start, int count, WriteSource source, DateTimeOffset timeUtc)
    {
        ArgumentException.ThrowIfNullOrEmpty(source.Author);
        WriteRecord?[] records = Area(area);
        ArgumentOutOfRangeException.ThrowIfNegative(start);
        ArgumentOutOfRangeException.ThrowIfNegative(count);
        ArgumentOutOfRangeException.ThrowIfGreaterThan(count, records.Length - start);

        List<WriteConflict>? started = null;
        lock (_gate)
        {
            for (int address = start; address < start + count; address++)
            {
                if (records[address] is WriteRecord previous && IsConflict(area, address, previous, source, timeUtc)
                    && AddConflict(area, address, previous.Source, source, timeUtc) is { } conflict)
                {
                    (started ??= []).Add(conflict);
                }

                records[address] = new WriteRecord(source, timeUtc);
            }
        }

        if (started is not null)
        {
            ConflictsStarted?.Invoke(started);
        }
    }

    /// <summary>
    /// A conexão fechou: as escritas dela continuam no registro, mas não disputam com as seguintes. Um mestre que
    /// reconecta não entra em conflito com ele mesmo.
    /// </summary>
    public void ConnectionClosed(long connectionId)
    {
        lock (_gate)
        {
            Forget(_coils, connectionId);
            Forget(_holdingRegisters, connectionId);
        }
    }

    /// <summary>Conflitos ativos, em ordem de área e endereço.</summary>
    public IReadOnlyList<WriteConflict> Conflicts(DateTimeOffset nowUtc)
    {
        lock (_gate)
        {
            if (_conflicts.Count == 0)
            {
                return [];
            }

            foreach (((ModbusArea, int) key, WriteConflict conflict) in _conflicts)
            {
                if (nowUtc - conflict.LastUtc >= ConflictHold)
                {
                    _conflicts.Remove(key);
                }
            }

            return [.. _conflicts.Values.OrderBy(c => c.Area).ThenBy(c => c.Address)];
        }
    }

    /// <summary>Última escrita no endereço; nula se ninguém escreveu nele ou se ele não existe.</summary>
    public WriteRecord? Get(ModbusArea area, int address)
    {
        WriteRecord?[] records = Area(area);
        if (address < 0 || address >= records.Length)
        {
            return null;
        }

        lock (_gate)
        {
            return records[address];
        }
    }

    /// <summary>Os endereços já escritos: coils e depois holding registers, em ordem de endereço.</summary>
    public IReadOnlyList<WriteEntry> Entries()
    {
        var entries = new List<WriteEntry>();
        lock (_gate)
        {
            Collect(ModbusArea.Coil, _coils, entries);
            Collect(ModbusArea.HoldingRegister, _holdingRegisters, entries);
        }

        return entries;
    }

    private bool IsConflict(ModbusArea area, int address, WriteRecord previous, WriteSource source, DateTimeOffset timeUtc) =>
        previous.Source.ConnectionId != 0
        && source.ConnectionId != 0
        && previous.Source.ConnectionId != source.ConnectionId
        && timeUtc - previous.TimeUtc < ConflictWindow
        && !(area == ModbusArea.HoldingRegister && address == HeartbeatRegister);

    /// <summary>Abre ou prolonga o conflito do endereço; devolve-o só se acabou de começar.</summary>
    private WriteConflict? AddConflict(ModbusArea area, int address, WriteSource first, WriteSource second, DateTimeOffset timeUtc)
    {
        if (_conflicts.TryGetValue((area, address), out WriteConflict? active) && timeUtc - active.LastUtc < ConflictHold)
        {
            IReadOnlyList<WriteSource> sources = active.Sources;
            foreach (WriteSource source in (ReadOnlySpan<WriteSource>)[first, second])
            {
                sources = sources.Contains(source) ? sources : [.. sources, source];
            }

            _conflicts[(area, address)] = active with { Sources = sources, LastUtc = timeUtc };
            return null;
        }

        var conflict = new WriteConflict(area, address, [first, second], timeUtc, timeUtc);
        _conflicts[(area, address)] = conflict;
        return conflict;
    }

    private static void Forget(WriteRecord?[] records, long connectionId)
    {
        for (int address = 0; address < records.Length; address++)
        {
            if (records[address] is WriteRecord record && record.Source.ConnectionId == connectionId)
            {
                records[address] = record with { Source = record.Source with { ConnectionId = 0 } };
            }
        }
    }

    private static void Collect(ModbusArea area, WriteRecord?[] records, List<WriteEntry> entries)
    {
        for (int address = 0; address < records.Length; address++)
        {
            if (records[address] is WriteRecord record)
            {
                entries.Add(new WriteEntry(area, address, record));
            }
        }
    }

    private WriteRecord?[] Area(ModbusArea area) => area switch
    {
        ModbusArea.Coil => _coils,
        ModbusArea.HoldingRegister => _holdingRegisters,
        _ => throw new ArgumentOutOfRangeException(nameof(area), area, "Só coils e holding registers são escritos pelo mestre."),
    };
}
