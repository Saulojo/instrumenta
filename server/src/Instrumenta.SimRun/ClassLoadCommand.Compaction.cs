using System.Diagnostics;
using System.IO.Compression;
using System.Net.Http.Json;
using Instrumenta.Contracts;

namespace Instrumenta.SimRun;

/// <summary>
/// Etapa 12B: o professor encerra a atividade e os ensaios dela são compactados, enquanto os mesmos alunos usam as plantas
/// de outra. Mede o disco e o atraso do passo só nesse intervalo. Precisa ler a pasta das gravações, então roda na mesma
/// máquina do servidor.
/// </summary>
internal static partial class ClassLoadCommand
{
    public const double MaxDiskFraction = 0.4;
    public const double MaxLatenessMs = 5.0;

    private static readonly TimeSpan BaselineWindow = TimeSpan.FromSeconds(10);

    /// <summary>Inclui os 2 minutos em que o servidor recém-iniciado ainda não compacta (D99).</summary>
    private static readonly TimeSpan CompactionLimit = TimeSpan.FromMinutes(20);

    private static async Task<CompactionReport> MeasureCompactionAsync(
        Uri server, string modbusHost, Person teacher, Person[] students, Station[] finished, Guid school, string activity, string recordings, TextWriter stdout)
    {
        stdout.WriteLine($"Abrindo outras {students.Length} plantas...");
        ClassDetails details = await PostAsync<ClassDetails>(teacher, $"/api/classes/{school}/activities", new ActivityRequest(
            "Outra", "caldeira", false, AnalogFormats.Counts27648, false, true, null, null, null));
        string other = $"/api/classes/{school}/activities/{details.Activities.Single(a => a.Name == "Outra").Id}";
        Station[] others = await Task.WhenAll(students.Select(async s => new Station(s, await PostAsync<PlantSummary>(s, other + "/open", null))));

        using var stop = new CancellationTokenSource();
        var tasks = new List<Task>();
        foreach (Station station in others)
        {
            await station.OpenPageAsync(server, stop.Token);
            using HttpResponseMessage authorized = await station.Student.Http.PostAsJsonAsync(
                $"/api/plants/{station.Plant.Id}/modbus/masters", new MasterAuthorizeRequest(await MasterAddressAsync(modbusHost, station)));
            authorized.EnsureSuccessStatusCode();
            tasks.Add(Task.Run(() => station.RunMasterAsync(modbusHost, stop.Token)));
            tasks.Add(Task.Run(() => station.DrainPageAsync(stop.Token)));
        }

        Sample first = await SampleAsync();
        await Task.Delay(BaselineWindow);
        Sample closing = await SampleAsync();

        // Os antigos entram na fila quando o servidor sobe; os da atividade, quando ela encerra.
        string[] finishedIds = [.. finished.Select(s => s.Plant.Id.ToString("N"))];
        string[] otherIds = [.. others.Select(s => s.Plant.Id.ToString("N"))];
        int backlog = Pending().Count(name => !finishedIds.Any(name.StartsWith));
        stdout.WriteLine("Encerrando a atividade e esperando a compactação...");
        long start = Stopwatch.GetTimestamp();
        using (HttpResponseMessage closed = await teacher.Http.PostAsync(activity + "/close", null))
        {
            closed.EnsureSuccessStatusCode();
        }

        while (Pending().Length > 0)
        {
            if (Stopwatch.GetElapsedTime(start) > CompactionLimit)
            {
                throw new TimeoutException($"{Pending().Length} ensaios por compactar depois de {CompactionLimit.TotalMinutes:0} minutos.");
            }

            await Task.Delay(50);
        }

        double seconds = Stopwatch.GetElapsedTime(start).TotalSeconds;
        Sample end = await SampleAsync();
        await stop.CancelAsync();
        await Task.WhenAll(tasks);

        // O ZIP leva o CSV descompactado: o tamanho original sem confiar no que o compactado diz de si.
        string zip = Path.GetTempFileName();
        try
        {
            await using (FileStream file = File.Create(zip))
            await using (Stream body = await teacher.Http.GetStreamAsync(activity + "/trials.zip?all=true"))
            {
                await body.CopyToAsync(file);
            }

            using ZipArchive archive = ZipFile.OpenRead(zip);
            FileInfo[] onDisk = [.. new DirectoryInfo(recordings).GetFiles("*.csv.gz").Where(f => finishedIds.Any(f.Name.StartsWith))];
            if (archive.Entries.Count != onDisk.Length)
            {
                throw new InvalidOperationException($"O ZIP tem {archive.Entries.Count} ensaios e o disco, {onDisk.Length}.");
            }

            return new CompactionReport(
                onDisk.Length, others.Length, backlog, seconds,
                archive.Entries.Sum(e => e.Length) / 1048576.0, onDisk.Sum(f => f.Length) / 1048576.0,
                Between(first, closing), Between(closing, end), Cpu(first, closing), Cpu(closing, end),
                end.Host.ProcessWorkingSetBytes / 1048576.0, end.Loop.DroppedCycles - closing.Loop.DroppedCycles, others.Sum(s => s.Errors));
        }
        finally
        {
            File.Delete(zip);
        }

        // O que falta compactar: tudo o que não é das plantas ainda em uso.
        string[] Pending() => [.. Directory.EnumerateFiles(recordings)
            .Select(p => Path.GetFileName(p))
            .Where(name => !name.EndsWith(".csv.gz", StringComparison.Ordinal) && !otherIds.Any(name.StartsWith))];

        async Task<Sample> SampleAsync() => new(
            await GetAsync<LoopLatenessResponse>(teacher, "/api/simulation/lateness"),
            await GetAsync<LoopMetricsResponse>(teacher, "/api/simulation/metrics"),
            await GetAsync<HostMetricsResponse>(teacher, "/api/simulation/host"));

        static double Cpu(Sample from, Sample to) =>
            (to.Host.ProcessCpuSeconds - from.Host.ProcessCpuSeconds) / (to.Host.ProcessUptimeSeconds - from.Host.ProcessUptimeSeconds);

        static WindowLateness Between(Sample from, Sample to) => WindowLateness.Between(from.Lateness, to.Lateness);
    }

    private sealed record Sample(LoopLatenessResponse Lateness, LoopMetricsResponse Loop, HostMetricsResponse Host);
}

/// <summary>Atraso do passo num intervalo; os valores são o limite superior da classe do histograma.</summary>
internal sealed record WindowLateness(long Count, double P99Ms, double MaxMs)
{
    public static WindowLateness Between(LoopLatenessResponse from, LoopLatenessResponse to)
    {
        long[] counts = [.. to.Counts.Select((n, i) => n - (i < from.Counts.Count ? from.Counts[i] : 0))];
        long total = counts.Sum();
        if (total == 0)
        {
            return new WindowLateness(0, 0, 0);
        }

        long rank = (long)Math.Ceiling(0.99 * total);
        int p99 = 0;
        for (long seen = counts[0]; seen < rank; seen += counts[p99])
        {
            p99++;
        }

        double Upper(int bucket) => Math.Round((bucket + 1) * to.BucketMs, 6);
        return new WindowLateness(total, Upper(p99), Upper(Array.FindLastIndex(counts, n => n > 0)));
    }
}

/// <summary>Compactação medida por <c>simrun carga-turma --gravacoes</c>.</summary>
/// <param name="Backlog">Ensaios de antes, compactados no mesmo período.</param>
/// <param name="CsvMb">Os ensaios da atividade em CSV.</param>
/// <param name="DiskMb">Os mesmos, no disco.</param>
internal sealed record CompactionReport(
    int Trials, int OtherPlants, int Backlog, double Seconds,
    double CsvMb, double DiskMb,
    WindowLateness LatenessBefore, WindowLateness LatenessDuring, double CpuBefore, double CpuDuring,
    double ProcessWorkingSetMb, long DroppedCycles, long MasterErrors)
{
    public double DiskFraction => DiskMb / CsvMb;

    public bool DiskMet => DiskFraction <= ClassLoadCommand.MaxDiskFraction;

    public bool LatenessMet => LatenessDuring.P99Ms < ClassLoadCommand.MaxLatenessMs;

    public bool AllMet => DiskMet && LatenessMet && MasterErrors == 0;
}
