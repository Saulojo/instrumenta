using System.Buffers;
using System.Buffers.Binary;
using System.Diagnostics;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Logging;

namespace Instrumenta.Sessions.Recording;

/// <summary>Compactação dos ensaios terminados (seção <c>Simulation:Instances:RecordingCompaction</c>, D98 e D99).</summary>
public sealed record RecordingCompactionOptions
{
    /// <summary>
    /// Espera ao subir. Maior que os 60 s em que o <c>atualizar.sh</c> ainda pode voltar sozinho à versão anterior, que
    /// não abre os compactados.
    /// </summary>
    public TimeSpan StartDelay { get; init; } = TimeSpan.FromMinutes(2);

    /// <summary>Quanto de um núcleo a compactação pode usar, de 0 (sem incluir) a 1.</summary>
    public double MaxCpuFraction { get; init; } = 0.25;

    internal void Validate()
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(StartDelay, TimeSpan.Zero, nameof(StartDelay));
        if (!(MaxCpuFraction is > 0 and <= 1))
        {
            throw new ArgumentOutOfRangeException(nameof(MaxCpuFraction), MaxCpuFraction, "Deve ser maior que 0 e no máximo 1.");
        }
    }
}

/// <summary>Um ensaio aberto para leitura.</summary>
/// <param name="Stream">O CSV, já descompactado; quem abriu fecha.</param>
/// <param name="Length">Tamanho do CSV ao abrir.</param>
public sealed record RecordingContent(Stream Stream, long Length);

/// <summary>
/// Pasta das gravações de ensaio. O ensaio em andamento é um CSV; terminado, vira <c>.csv.gz</c> em segundo plano, um por
/// vez (D98). Quem usa a pasta passa sempre o nome do CSV e não precisa saber em qual das formas ele está.
/// </summary>
/// <remarks>
/// O CSV vale enquanto existir: só é apagado depois que o compactado, conferido, está com o nome definitivo. Uma queda no
/// meio deixa o CSV e, no máximo, um <c>.tmp</c>, descartado ao subir. Por isso, quem não acha o CSV acha o compactado.
/// </remarks>
public sealed partial class RecordingStore
{
    internal const string CompressedSuffix = ".gz";
    internal const string TemporarySuffix = ".gz.tmp";

    private const int BlockSize = 64 * 1024;
    private static readonly TimeSpan StopTimeout = TimeSpan.FromSeconds(5);

    private readonly RecordingCompactionOptions _options;
    private readonly ILogger _logger;

    // Protege as coleções abaixo e as trocas e exclusões de arquivos; nunca fica fechada durante uma compactação.
    private readonly Lock _gate = new();
    private readonly HashSet<string> _open = new(StringComparer.Ordinal);
    private readonly HashSet<string> _deleteOnClose = new(StringComparer.Ordinal);
    private readonly Queue<string> _queue = new();
    private readonly SemaphoreSlim _signal = new(0);
    private readonly CancellationTokenSource _stop = new();
    private (string Name, bool Deleted)? _compacting;
    private Thread? _worker;

    public RecordingStore(string directory, RecordingCompactionOptions options, ILogger logger)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(directory);
        ArgumentNullException.ThrowIfNull(options);
        ArgumentNullException.ThrowIfNull(logger);
        options.Validate();
        Directory = directory;
        _options = options;
        _logger = logger;
    }

    public string Directory { get; }

    /// <summary>Maior CSV compactado: o fim do gzip guarda o tamanho em 32 bits (RFC 1952, ISIZE; D100).</summary>
    internal long LargestCsv { get; init; } = uint.MaxValue;

    /// <summary>Se o ensaio existe, compactado ou não.</summary>
    /// <param name="fileName">Nome do CSV.</param>
    public bool Exists(string fileName) => File.Exists(PathOf(fileName)) || File.Exists(PathOf(fileName) + CompressedSuffix);

    /// <summary>Tamanho do CSV, mesmo que esteja compactado; 0 se o ensaio não existe.</summary>
    public long Length(string fileName)
    {
        RecordingContent? content = Open(fileName);
        content?.Stream.Dispose();
        return content?.Length ?? 0;
    }

    /// <summary>
    /// Abre um ensaio para leitura, compactado ou não; se ainda está sendo gravado, o que já foi descarregado no disco.
    /// Nulo se não existe.
    /// </summary>
    public RecordingContent? Open(string fileName)
    {
        string path = PathOf(fileName);
        if (OpenShared(path) is { } csv)
        {
            return new RecordingContent(csv, csv.Length);
        }

        if (OpenShared(path + CompressedSuffix) is not { } compressed)
        {
            return null;
        }

        try
        {
            long length = UncompressedLength(compressed);
            return new RecordingContent(new GZipStream(compressed, CompressionMode.Decompress), length);
        }
        catch
        {
            compressed.Dispose();
            throw;
        }
    }

    /// <summary>Apaga um ensaio, nas duas formas.</summary>
    public void Delete(string fileName)
    {
        lock (_gate)
        {
            DeleteLocked(fileName);
        }
    }

    /// <summary>Apaga todos os ensaios de uma planta.</summary>
    public void DeletePlant(Guid plantId)
    {
        lock (_gate)
        {
            string prefix = plantId.ToString("N");
            IEnumerable<string> onDisk = System.IO.Directory.Exists(Directory)
                ? System.IO.Directory.EnumerateFiles(Directory, prefix + "*").Select(CsvName).OfType<string>()
                : [];
            foreach (string name in onDisk.Concat(_open.Where(n => n.StartsWith(prefix, StringComparison.Ordinal))).ToHashSet(StringComparer.Ordinal))
            {
                DeleteLocked(name);
            }
        }
    }

    /// <summary>
    /// Passa a compactar os ensaios terminados: os que já estão na pasta e os que terminarem. Uma thread própria, porque o
    /// trabalho é longo e cheio de pausas.
    /// </summary>
    public void StartCompaction()
    {
        lock (_gate)
        {
            if (_worker is not null || _stop.IsCancellationRequested)
            {
                return;
            }

            _worker = new Thread(Run) { IsBackground = true, Name = "compactacao-ensaios", Priority = ThreadPriority.BelowNormal };
            _worker.Start();
        }
    }

    /// <summary>Para a compactação; a que está no meio é abandonada e recomeça quando o servidor subir de novo.</summary>
    public void StopCompaction()
    {
        _stop.Cancel();
        Thread? worker;
        lock (_gate)
        {
            worker = _worker;
        }

        worker?.Join(StopTimeout);
    }

    /// <summary>
    /// Cria o próximo arquivo de gravação de uma planta: <c>{id}.csv</c>, <c>{id}-1.csv</c>… Pula os que já existem,
    /// compactados ou não.
    /// </summary>
    /// <param name="number">Primeiro número a tentar; na volta, o próximo.</param>
    internal RecordingFile Create(Guid plantId, ref int number)
    {
        lock (_gate)
        {
            string name;
            do
            {
                name = number == 0 ? $"{plantId:N}.csv" : string.Create(System.Globalization.CultureInfo.InvariantCulture, $"{plantId:N}-{number}.csv");
                number++;
            }
            while (_open.Contains(name) || Exists(name));

            var file = new RecordingFile(PathOf(name), _logger, () => OnClosed(name));
            _open.Add(name);
            return file;
        }
    }

    private string PathOf(string fileName) => Path.Combine(Directory, fileName);

    /// <summary>O gravador fechou o arquivo: daqui em diante ele não muda mais.</summary>
    private void OnClosed(string name)
    {
        lock (_gate)
        {
            _open.Remove(name);
            if (_deleteOnClose.Remove(name))
            {
                DeleteLocked(name);
                return;
            }

            _queue.Enqueue(name);
        }

        _signal.Release();
    }

    private void DeleteLocked(string name)
    {
        if (_compacting is { } current && current.Name == name)
        {
            _compacting = (name, true);
        }

        if (_open.Contains(name))
        {
            _deleteOnClose.Add(name); // no Windows, um arquivo aberto para escrita não pode ser apagado
        }

        foreach (string suffix in new[] { "", TemporarySuffix, CompressedSuffix })
        {
            TryDelete(PathOf(name) + suffix);
        }
    }

    private void TryDelete(string path)
    {
        try
        {
            File.Delete(path);
        }
        catch (DirectoryNotFoundException)
        {
            // Nada foi gravado ainda.
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            SessionsLog.RecordingNotDeleted(_logger, ex, path);
        }
    }

    private void Run()
    {
        CancellationToken stop = _stop.Token;
        try
        {
            DeleteTemporaries();
            if (stop.WaitHandle.WaitOne(_options.StartDelay))
            {
                return;
            }

            EnqueueExisting();
            while (true)
            {
                _signal.Wait(stop);
                string name;
                lock (_gate)
                {
                    name = _queue.Dequeue();
                    if (_open.Contains(name))
                    {
                        continue; // o nome foi reaproveitado depois de uma exclusão; volta à fila quando fechar
                    }

                    _compacting = (name, false);
                }

                try
                {
                    Compact(name, stop);
                }
                catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or InvalidDataException)
                {
                    // O CSV continua valendo; tenta de novo quando o servidor subir.
                    SessionsLog.CompactionFailed(_logger, ex, PathOf(name));
                }
                finally
                {
                    lock (_gate)
                    {
                        _compacting = null;
                    }
                }
            }
        }
        catch (OperationCanceledException)
        {
            // O servidor está parando.
        }
        catch (Exception ex)
        {
            // Uma exceção solta numa thread derrubaria o servidor, com todas as plantas.
            SessionsLog.CompactionStopped(_logger, ex);
        }
    }

    /// <summary>Sobras de uma queda no meio de uma compactação.</summary>
    private void DeleteTemporaries()
    {
        foreach (string path in Files().Where(p => p.EndsWith(TemporarySuffix, StringComparison.Ordinal)))
        {
            TryDelete(path);
        }
    }

    /// <summary>Ensaios de antes da atualização e os que terminaram pouco antes de o servidor parar, do mais antigo ao mais novo.</summary>
    private void EnqueueExisting()
    {
        FileInfo[] files = [.. Files().Where(p => p.EndsWith(".csv", StringComparison.Ordinal)).Select(p => new FileInfo(p)).OrderBy(f => f.LastWriteTimeUtc)];
        int added = 0;
        lock (_gate)
        {
            foreach (FileInfo file in files.Where(f => !_open.Contains(f.Name)))
            {
                _queue.Enqueue(file.Name); // repetido, o segundo não acha mais o CSV
                added++;
            }
        }

        if (added > 0)
        {
            SessionsLog.CompactionPending(_logger, added);
            _signal.Release(added);
        }
    }

    private string[] Files() =>
        System.IO.Directory.Exists(Directory) ? [.. System.IO.Directory.EnumerateFiles(Directory).Where(p => CsvName(p) is not null)] : [];

    /// <summary>Compacta um ensaio terminado e apaga o CSV, se ninguém o excluiu neste meio-tempo.</summary>
    private void Compact(string name, CancellationToken stop)
    {
        string path = PathOf(name);
        string compressedPath = path + CompressedSuffix;
        string temporaryPath = path + TemporarySuffix;
        using FileStream? source = OpenShared(path);
        if (source is null)
        {
            return;
        }

        long length = source.Length;
        if (length == 0)
        {
            return; // uma queda antes do cabeçalho: não há o que compactar
        }

        if (length > LargestCsv)
        {
            SessionsLog.RecordingTooLarge(_logger, path, length);
            return;
        }

        long started = Stopwatch.GetTimestamp();
        var pace = new Pace(_options.MaxCpuFraction, stop);
        if (OpenShared(compressedPath) is { } existing)
        {
            // Uma queda entre o nome definitivo e a exclusão do CSV, ou uma volta de versão sem descompactar (D101).
            bool same;
            using (existing)
            {
                same = Hash(source, pace).AsSpan().SequenceEqual(HashCompressed(existing, pace));
            }

            if (same)
            {
                source.Dispose();
                Commit(name, () => { });
            }
            else
            {
                SessionsLog.RecordingConflict(_logger, path, compressedPath);
            }

            return;
        }

        try
        {
            using (var target = new FileStream(temporaryPath, FileMode.Create, FileAccess.ReadWrite, FileShare.Read | FileShare.Delete, BlockSize))
            {
                byte[] original = Compress(source, target, pace);
                target.Flush(flushToDisk: true);
                target.Position = 0;
                if (!original.AsSpan().SequenceEqual(HashCompressed(target, pace)) || UncompressedLength(target) != length)
                {
                    throw new InvalidDataException("O ensaio compactado não confere com o original.");
                }
            }

            source.Dispose();
            long compressedLength = 0;
            bool done = Commit(name, () =>
            {
                File.SetLastWriteTimeUtc(temporaryPath, File.GetLastWriteTimeUtc(path));
                compressedLength = new FileInfo(temporaryPath).Length;
                File.Move(temporaryPath, compressedPath);
            });
            if (done)
            {
                SessionsLog.RecordingCompacted(_logger, name, length, compressedLength, Math.Round(Stopwatch.GetElapsedTime(started).TotalMilliseconds));
            }
        }
        finally
        {
            TryDelete(temporaryPath); // só resta se algo acima não terminou
        }
    }

    /// <summary>
    /// Põe o compactado no lugar do CSV, sob a trava das exclusões. Se o ensaio foi excluído durante a compactação, não faz
    /// nada: o CSV com este nome já não é o que foi lido.
    /// </summary>
    private bool Commit(string name, Action publish)
    {
        lock (_gate)
        {
            if (_compacting is not { Deleted: false })
            {
                return false;
            }

            // Primeiro o nome definitivo, depois a exclusão; os dois vão ao disco nesta ordem.
            publish();
            TryDelete(PathOf(name));
            return true;
        }
    }

    private static byte[] Compress(FileStream source, FileStream target, Pace pace)
    {
        using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        using var gzip = new GZipStream(target, CompressionLevel.Optimal, leaveOpen: true);
        Read(source, pace, block =>
        {
            hash.AppendData(block);
            gzip.Write(block);
        });
        return hash.GetHashAndReset();
    }

    private static byte[] HashCompressed(FileStream compressed, Pace pace)
    {
        using var csv = new GZipStream(compressed, CompressionMode.Decompress, leaveOpen: true);
        return Hash(csv, pace);
    }

    private static byte[] Hash(Stream stream, Pace pace)
    {
        using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        Read(stream, pace, hash.AppendData);
        return hash.GetHashAndReset();
    }

    private static void Read(Stream stream, Pace pace, ReadOnlySpanAction action)
    {
        byte[] buffer = ArrayPool<byte>.Shared.Rent(BlockSize);
        try
        {
            pace.Begin();
            for (int read; (read = stream.Read(buffer, 0, BlockSize)) > 0;)
            {
                action(buffer.AsSpan(0, read));
                pace.Rest();
            }
        }
        finally
        {
            ArrayPool<byte>.Shared.Return(buffer);
        }
    }

    private delegate void ReadOnlySpanAction(ReadOnlySpan<byte> block);

    /// <summary>Tamanho original, nos 4 últimos bytes do gzip (RFC 1952, seção 2.3.1: ISIZE). Mantém a posição.</summary>
    private static long UncompressedLength(FileStream compressed)
    {
        Span<byte> size = stackalloc byte[sizeof(uint)];
        if (compressed.Length < size.Length)
        {
            throw new InvalidDataException($"Ensaio compactado incompleto: {compressed.Name}.");
        }

        long position = compressed.Position;
        compressed.Position = compressed.Length - size.Length;
        compressed.ReadExactly(size);
        compressed.Position = position;
        return BinaryPrimitives.ReadUInt32LittleEndian(size);
    }

    /// <summary>Abre sem impedir que outros escrevam ou apaguem; nulo se não existe.</summary>
    private static FileStream? OpenShared(string path)
    {
        try
        {
            return new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, BlockSize);
        }
        catch (Exception ex) when (ex is FileNotFoundException or DirectoryNotFoundException)
        {
            return null;
        }
    }

    /// <summary>Nome do CSV de um arquivo da pasta, em qualquer das formas; nulo se não for um ensaio.</summary>
    private static string? CsvName(string path)
    {
        Match match = RecordingName().Match(Path.GetFileName(path));
        return match.Success ? match.Groups["csv"].Value : null;
    }

    [GeneratedRegex(@"^(?<csv>[0-9a-f]{32}(-[0-9]+)?\.csv)(\.gz(\.tmp)?)?$", RegexOptions.CultureInvariant)]
    private static partial Regex RecordingName();

    /// <summary>
    /// Mantém o trabalho abaixo de uma fração de um núcleo: a cada poucos milissegundos de trabalho, uma pausa proporcional.
    /// </summary>
    private sealed class Pace(double fraction, CancellationToken stop)
    {
        private const double MinimumRestMs = 5.0;

        private long _since;
        private double _owedMs;

        public void Begin() => _since = Stopwatch.GetTimestamp();

        public void Rest()
        {
            stop.ThrowIfCancellationRequested();
            _owedMs += Stopwatch.GetElapsedTime(_since).TotalMilliseconds * (1.0 / fraction - 1.0);
            if (_owedMs >= MinimumRestMs)
            {
                Begin();
                stop.WaitHandle.WaitOne(TimeSpan.FromMilliseconds(Math.Ceiling(_owedMs)));
                _owedMs = Math.Max(0.0, _owedMs - Stopwatch.GetElapsedTime(_since).TotalMilliseconds);
            }

            Begin();
        }
    }
}
