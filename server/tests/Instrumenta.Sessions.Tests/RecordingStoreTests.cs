using System.Diagnostics;
using System.Globalization;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;
using Instrumenta.Sessions.Modbus;
using Instrumenta.Sessions.RealTime;
using Instrumenta.Sessions.Recording;
using Microsoft.Extensions.Logging.Abstractions;

namespace Instrumenta.Sessions.Tests;

/// <summary>Etapa 12B: os ensaios terminados são compactados sem que nenhum se perca, mude ou fique em dobro (D98 a D101).</summary>
public sealed class RecordingStoreTests : IDisposable
{
    private static readonly ScenarioCatalog Catalog = ProductScenarios.Catalog();
    private static readonly RecordingCompactionOptions AtOnce = new() { StartDelay = TimeSpan.Zero, MaxCpuFraction = 1.0 };

    /// <summary>Tão devagar que o teste age no meio da compactação.</summary>
    private static readonly RecordingCompactionOptions Slow = AtOnce with { MaxCpuFraction = 0.0001 };

    private readonly string _directory = Path.Combine(Path.GetTempPath(), "instrumenta-store-" + Guid.NewGuid().ToString("N"));
    private readonly List<RecordingStore> _stores = [];

    public RecordingStoreTests() => Directory.CreateDirectory(_directory);

    public void Dispose()
    {
        _stores.ForEach(s => s.StopCompaction());
        Directory.Delete(_directory, recursive: true);
    }

    [Fact]
    public void AFinishedTrial_IsCompacted_AndReadsAndReplaysTheSame()
    {
        using var loop = new RealTimeLoop(); // sem Start: o teste dá os passos
        using var manager = new InstanceManager(Catalog, loop, new InstanceManagerOptions
        {
            RecordingDirectory = _directory,
            RecordingCompaction = AtOnce,
            Modbus = new ModbusEndpointOptions { BindAddress = "127.0.0.1", PortRangeStart = 15920, PortRangeEnd = 15939 },
        });
        manager.RecordingStore.StartCompaction();
        PlantInstance plant = manager.Create(new CreatePlantRequest("caldeira", Record: true)).Instance!;
        string name = $"{plant.Id:N}.csv";
        Step(plant, 500);

        // O gravador ainda está com o primeiro; ao reiniciar, ele termina e o segundo continua em CSV.
        Assert.True(File.Exists(Path.Combine(_directory, name)));
        plant.Restart();
        WaitUntil(() => Names().SequenceEqual([$"{plant.Id:N}-1.csv", name + ".gz"]));
        Step(plant, 50);
        manager.End(plant.Id);
        WaitUntil(() => Names().SequenceEqual([$"{plant.Id:N}-1.csv.gz", name + ".gz"]));

        // O nome de um ensaio novo não repete o de um compactado.
        PlantInstance resumed = manager.Create(new CreatePlantRequest("caldeira", Record: true, Id: plant.Id, Resume: plant.FinalState)).Instance!;
        Assert.Equal($"{plant.Id:N}-2.csv", Path.GetFileName(resumed.RecordingPath));
        Step(resumed, 50);
        WaitUntil(() => Read(manager.RecordingStore, $"{plant.Id:N}-2.csv").AsSpan().StartsWith("#format="u8)); // o gravador escreve em paralelo
        manager.End(resumed.Id);

        for (int n = 0; n < 3; n++)
        {
            string trial = n == 0 ? name : string.Create(CultureInfo.InvariantCulture, $"{plant.Id:N}-{n}.csv");
            string csv = Encoding.UTF8.GetString(Read(manager.RecordingStore, trial));
            Assert.Equal(csv.Length, manager.RecordingStore.Length(trial));
            var copy = new StringWriter { NewLine = "\n" };
            Assert.True(Catalog.TryGet("caldeira", out ScenarioEntry? scenario));
            Replayer.Replay(new StringReader(csv), scenario.Definition, copy);
            Assert.Equal(csv, copy.ToString());
        }
    }

    [Fact]
    public void TrialsFromBefore_AreCompacted_WithTheSameBytesAndDate()
    {
        string[] names = [NewName(), NewName("-12")];
        string empty = NewName();
        byte[][] originals = [Write(names[0], 300_000), Write(names[1], 1)];
        Write(empty, 0);
        var date = new DateTime(2026, 12, 1, 10, 0, 0, DateTimeKind.Utc);
        File.SetLastWriteTimeUtc(PathOf(names[0]), date);
        File.WriteAllText(PathOf("leia-me.csv"), "não é um ensaio");

        RecordingStore store = Start(AtOnce);

        WaitUntil(() => names.All(n => !File.Exists(PathOf(n))));
        for (int i = 0; i < names.Length; i++)
        {
            Assert.Equal(SHA256.HashData(originals[i]), SHA256.HashData(Read(store, names[i])));
            Assert.Equal(originals[i].Length, store.Length(names[i]));
            Assert.True(store.Exists(names[i]));
        }

        Assert.Equal(date, File.GetLastWriteTimeUtc(PathOf(names[0] + ".gz")));
        Assert.True(File.Exists(PathOf("leia-me.csv")));
        Assert.Empty(Read(store, empty));
        Assert.False(store.Exists(NewName()));
        Assert.Null(store.Open(NewName()));
        Assert.Equal(0, store.Length(NewName()));
    }

    /// <summary>O que uma queda pode deixar no disco, em cada ponto da compactação.</summary>
    [Fact]
    public void AfterACrash_NoTrialIsLostOrDoubled()
    {
        string writing = NewName(), renamed = NewName(), done = NewName();
        byte[] first = Write(writing, 200_000);
        File.WriteAllBytes(PathOf(writing + ".gz.tmp"), Gzip(first)[..5_000]); // no meio da escrita
        byte[] second = Write(renamed, 200_000);
        File.WriteAllBytes(PathOf(renamed + ".gz"), Gzip(second)); // antes de apagar o CSV
        byte[] third = Content(200_000);
        File.WriteAllBytes(PathOf(done + ".gz"), Gzip(third)); // depois

        RecordingStore store = Start(AtOnce);

        string[] expected = [.. new[] { writing, renamed, done }.Select(n => n + ".gz").Order(StringComparer.Ordinal)];
        WaitUntil(() => Names().SequenceEqual(expected));
        Assert.Equal(first, Read(store, writing));
        Assert.Equal(second, Read(store, renamed));
        Assert.Equal(third, Read(store, done));
    }

    [Fact]
    public void StoppedInTheMiddle_KeepsTheCsv_AndTheNextStartFinishes()
    {
        string name = NewName();
        byte[] original = Write(name, 2_000_000);
        RecordingStore interrupted = Start(Slow);
        WaitUntil(() => File.Exists(PathOf(name + ".gz.tmp")));
        Assert.Equal(original, Read(interrupted, name)); // durante a compactação, quem baixa recebe o CSV
        interrupted.StopCompaction();
        Assert.Equal([name], Names());

        RecordingStore store = Start(AtOnce);
        WaitUntil(() => Names().SequenceEqual([name + ".gz"]));
        Assert.Equal(original, Read(store, name));
    }

    /// <summary>Uma versão antiga, que não vê os compactados, reaproveitou o nome (D101).</summary>
    [Fact]
    public void ADifferentTrialWithTheSameName_IsKept()
    {
        string name = NewName(), other = NewName();
        byte[] old = Content(50_000);
        File.WriteAllBytes(PathOf(name + ".gz"), Gzip(old));
        byte[] newer = Write(name, 60_000);
        File.SetLastWriteTimeUtc(PathOf(name), DateTime.UtcNow.AddHours(-1));
        Write(other, 10); // depois deste na fila

        RecordingStore store = Start(AtOnce);

        WaitUntil(() => File.Exists(PathOf(other + ".gz")) && !File.Exists(PathOf(other)));
        Assert.Equal(newer, Read(store, name));
        Assert.Equal(old, Gunzip(File.ReadAllBytes(PathOf(name + ".gz"))));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void DeletedInTheMiddleOfTheCompaction_LeavesNothing(bool wholePlant)
    {
        Guid plant = Guid.NewGuid();
        string name = $"{plant:N}.csv", kept = NewName();
        Write(name, 2_000_000);
        File.WriteAllBytes(PathOf(kept + ".gz"), Gzip(Content(10)));
        if (wholePlant)
        {
            File.WriteAllBytes(PathOf($"{plant:N}-1.csv.gz"), Gzip(Content(10)));
        }

        RecordingStore store = Start(Slow);
        WaitUntil(() => File.Exists(PathOf(name + ".gz.tmp")));
        if (wholePlant)
        {
            store.DeletePlant(plant);
        }
        else
        {
            store.Delete(name);
        }

        Assert.Equal([kept + ".gz"], Names());

        // O nome pode voltar a ser usado: a compactação antiga não pode tocar no arquivo novo.
        int number = 0;
        RecordingFile file = store.Create(plant, ref number);
        file.WriteLine("novo");
        store.StopCompaction();
        Assert.True(file.Complete(TimeSpan.FromSeconds(5)));
        Assert.Equal("novo\n", Encoding.UTF8.GetString(Read(store, name)));
        Assert.DoesNotContain(Names(), n => n.EndsWith(".tmp", StringComparison.Ordinal));
    }

    /// <summary>A exclusão pode cair em qualquer ponto da compactação, até na troca dos nomes: não sobra nada nem há aviso.</summary>
    [Fact]
    public void DeletedAtAnyMoment_LeavesNothing_AndIsNotReportedAsAFailure()
    {
        var logger = new WarningLogger();
        var store = new RecordingStore(_directory, AtOnce, logger);
        _stores.Add(store);
        store.StartCompaction();
        var random = new Random(12);
        for (int n = 0; n < 300; n++)
        {
            var plant = Guid.NewGuid();
            int number = 0;
            RecordingFile file = store.Create(plant, ref number);
            file.WriteLine(new string('x', 2_000));
            Assert.True(file.Complete(TimeSpan.FromSeconds(5)));
            Thread.SpinWait(random.Next(0, 60_000));
            store.DeletePlant(plant);
        }

        string last = NewName();
        int next = 0;
        RecordingFile kept = store.Create(Guid.Parse(last[..32]), ref next);
        Assert.True(kept.Complete(TimeSpan.FromSeconds(5)));
        store.StopCompaction();
        Assert.Equal([last], Names().Select(name => name.Replace(".gz", "", StringComparison.Ordinal)));
        Assert.Empty(logger.Warnings);
    }

    [Fact]
    public void DeletedWhileBeingRecorded_IsNotCompactedLater()
    {
        RecordingStore store = Start(AtOnce);
        Guid plant = Guid.NewGuid();
        int number = 0;
        RecordingFile file = store.Create(plant, ref number);
        file.WriteLine("linha");
        store.DeletePlant(plant);
        Assert.True(file.Complete(TimeSpan.FromSeconds(5)));
        Assert.Empty(Names());
    }

    [Fact]
    public void ATrialTooLargeForTheGzipSize_StaysAsCsv()
    {
        string large = NewName(), small = NewName();
        byte[] original = Write(large, 1_001);
        File.SetLastWriteTimeUtc(PathOf(large), DateTime.UtcNow.AddHours(-1));
        Write(small, 1_000);
        var store = new RecordingStore(_directory, AtOnce, NullLogger.Instance) { LargestCsv = 1_000 };
        _stores.Add(store);
        store.StartCompaction();
        WaitUntil(() => File.Exists(PathOf(small + ".gz")) && !File.Exists(PathOf(small)));
        Assert.Equal(original, Read(store, large));
        Assert.False(File.Exists(PathOf(large + ".gz")));
    }

    /// <summary>D99: enquanto a atualização ainda pode voltar sozinha, nada é compactado.</summary>
    [Fact]
    public void BeforeTheStartDelay_NothingIsCompacted()
    {
        Assert.True(new RecordingCompactionOptions().StartDelay > TimeSpan.FromSeconds(60));
        string name = NewName();
        Write(name, 100);
        RecordingStore store = Start(AtOnce with { StartDelay = TimeSpan.FromMinutes(10) });
        Thread.Sleep(300);
        Assert.Equal([name], Names());
        var watch = Stopwatch.StartNew();
        store.StopCompaction();
        Assert.True(watch.Elapsed < TimeSpan.FromSeconds(4)); // a espera não segura a parada do servidor
    }

    [Theory]
    [InlineData(0.0)]
    [InlineData(1.1)]
    [InlineData(double.NaN)]
    public void AnInvalidPace_IsRefused(double fraction) =>
        Assert.Throws<ArgumentOutOfRangeException>(() => new RecordingStore(_directory, new RecordingCompactionOptions { MaxCpuFraction = fraction }, NullLogger.Instance));

    private RecordingStore Start(RecordingCompactionOptions options)
    {
        var store = new RecordingStore(_directory, options, NullLogger.Instance);
        _stores.Add(store);
        store.StartCompaction();
        return store;
    }

    private static string NewName(string suffix = "") => $"{Guid.NewGuid():N}{suffix}.csv";

    private string PathOf(string name) => Path.Combine(_directory, name);

    private string[] Names() => [.. Directory.GetFiles(_directory).Select(p => Path.GetFileName(p)).Order(StringComparer.Ordinal)];

    private byte[] Write(string name, int length)
    {
        byte[] content = Content(length);
        File.WriteAllBytes(PathOf(name), content);
        return content;
    }

    private static byte[] Content(int length)
    {
        var random = new Random(length);
        return [.. Enumerable.Range(0, length).Select(_ => (byte)"0123456789.,\n"[random.Next(13)])];
    }

    private static byte[] Read(RecordingStore store, string name)
    {
        using Stream stream = store.Open(name)!.Stream;
        using var bytes = new MemoryStream();
        stream.CopyTo(bytes);
        return bytes.ToArray();
    }

    private static byte[] Gzip(byte[] content)
    {
        using var bytes = new MemoryStream();
        using (var gzip = new GZipStream(bytes, CompressionLevel.Optimal))
        {
            gzip.Write(content);
        }

        return bytes.ToArray();
    }

    private static byte[] Gunzip(byte[] content)
    {
        using var gzip = new GZipStream(new MemoryStream(content), CompressionMode.Decompress);
        using var bytes = new MemoryStream();
        gzip.CopyTo(bytes);
        return bytes.ToArray();
    }

    private static void WaitUntil(Func<bool> done)
    {
        for (var watch = Stopwatch.StartNew(); !done(); Thread.Sleep(10))
        {
            Assert.True(watch.Elapsed < TimeSpan.FromSeconds(10), "A compactação não chegou ao ponto esperado em 10 s.");
        }
    }

    private static void Step(PlantInstance plant, int steps)
    {
        for (int n = 0; n < steps; n++)
        {
            ((IRealTimeStepper)plant).Step();
        }
    }
}
