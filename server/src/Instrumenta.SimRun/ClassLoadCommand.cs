using System.Diagnostics;
using System.Globalization;
using System.IO.Compression;
using System.Net;
using System.Net.Http.Json;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Instrumenta.Contracts;

namespace Instrumenta.SimRun;

/// <summary>
/// <c>simrun carga-turma --servidor http://127.0.0.1:5180 --correio pasta --alunos 30</c>: critérios 1, 2 e 4 da Etapa 12
/// contra um servidor de verdade. Cria as contas (lendo a confirmação dos e-mails que o servidor grava na pasta), a turma
/// e a atividade; cada aluno abre a planta, com a página e um mestre Modbus ligados, e o professor abre o painel.
/// </summary>
/// <remarks>
/// Mede: o atraso entre uma mudança numa planta (o aluno pausa e retoma) e a chegada dela ao painel; o tempo entre o
/// professor injetar em todas e cada mestre ler 3,6 mA; a CPU do servidor com tudo ligado; e o ZIP da turma. No fim,
/// exclui as contas, que levam a turma e as plantas. Precisa de um servidor com os limites de cadastro folgados.
/// </remarks>
internal static partial class ClassLoadCommand
{
    public const string Name = "carga-turma";

    public const string Usage =
        "  simrun carga-turma --servidor <http://host:porta> --correio <pasta dos .eml> [--modbus <host>] [--alunos 30] [--segundos 40] [--parcelas sim] [--gravacoes <pasta das gravações do servidor>] [--relatorio <rel.json>]";

    public const double MaxPanelDelayMs = 2000;
    public const double MaxInjectionDelayMs = 1000;
    public const double MaxCpuOfOneCore = 0.5;

    private const string Password = "uma frase de teste";
    private const int Injections = 5;

    /// <summary>LT-101 em 3,6 mA no formato 0–27648 (NAMUR NE 43).</summary>
    private const short OpenSensorCounts = -691;

    private static readonly TimeSpan ScanPeriod = TimeSpan.FromMilliseconds(50);
    private static readonly TimeSpan RequestTimeout = TimeSpan.FromSeconds(2);
    private static readonly TimeSpan WaitLimit = TimeSpan.FromSeconds(20);
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { AllowOutOfOrderMetadataProperties = true };
    private static readonly JsonSerializerOptions ReportJson = new() { WriteIndented = true };

    public static int Run(string[] args, TextWriter stdout, TextWriter stderr)
    {
        if (!CommandArgs.TryParse(args, ["--servidor", "--correio", "--modbus", "--alunos", "--segundos", "--parcelas", "--gravacoes", "--relatorio"], out CommandArgs? parsed, out string? error)
            || !Uri.TryCreate(parsed.Get("--servidor"), UriKind.Absolute, out Uri? server)
            || parsed.Get("--correio") is not string mail
            || !int.TryParse(parsed.Get("--alunos") ?? "30", NumberStyles.None, CultureInfo.InvariantCulture, out int students) || students < 1
            || !double.TryParse(parsed.Get("--segundos") ?? "40", NumberStyles.Float, CultureInfo.InvariantCulture, out double seconds) || !(seconds > 0))
        {
            stderr.WriteLine(error ?? "Uso:");
            stderr.WriteLine(Usage);
            return SimRunApp.ExitUsage;
        }

        ClassLoadReport report;
        try
        {
            report = RunAsync(server, parsed.Get("--modbus") ?? server.Host, mail, students, seconds, parsed.Get("--parcelas") is not null, parsed.Get("--gravacoes"), stdout).GetAwaiter().GetResult();
        }
        catch (Exception ex) when (ex is HttpRequestException or InvalidOperationException or TimeoutException or WebSocketException or IOException)
        {
            stderr.WriteLine($"Ensaio interrompido: {ex.Message}");
            return SimRunApp.ExitFailed;
        }

        Print(report, stdout);
        if (parsed.Get("--relatorio") is string path)
        {
            File.WriteAllText(path, JsonSerializer.Serialize(report, ReportJson) + "\n", new UTF8Encoding(false));
        }

        return report.AllMet ? SimRunApp.ExitOk : SimRunApp.ExitFailed;
    }

    private static async Task<ClassLoadReport> RunAsync(Uri server, string modbusHost, string mail, int count, double seconds, bool shares, string? recordings, TextWriter stdout)
    {
        string run = Guid.NewGuid().ToString("N")[..8];
        var people = new List<Person>();
        try
        {
            stdout.WriteLine($"Criando {count + 1} contas...");
            Person teacher = await SignUpAsync(server, mail, $"prof.{run}@exemplo.org", "Prof. Ensaio", people);
            Person[] students = await InBatchesAsync(Enumerable.Range(1, count), 6, n =>
                SignUpAsync(server, mail, $"aluno{n:00}.{run}@exemplo.org", $"Aluno {n:00}", people));

            ClassDetails school = await PostAsync<ClassDetails>(teacher, "/api/classes", new ClassRequest("Ensaio de carga", ""));
            foreach (Person student in students)
            {
                await PostAsync<RedeemedCode>(student, "/api/invites/redeem", new RedeemCodeRequest(school.Code));
            }

            school = await PostAsync<ClassDetails>(teacher, $"/api/classes/{school.Id}/activities", new ActivityRequest(
                "Ensaio", "caldeira", false, AnalogFormats.Counts27648, false, true, null, null, null));
            string activity = $"/api/classes/{school.Id}/activities/{school.Activities[0].Id}";

            // Todos abrem ao mesmo tempo, como no começo da aula.
            long opening = Stopwatch.GetTimestamp();
            Station[] stations = await Task.WhenAll(students.Select(async s =>
                new Station(s, await PostAsync<PlantSummary>(s, activity + "/open", null))));
            double openAllMs = Stopwatch.GetElapsedTime(opening).TotalMilliseconds;
            stdout.WriteLine(string.Create(CultureInfo.InvariantCulture, $"{count} plantas abertas em {openAllMs:0} ms. Ligando páginas, mestres e painel..."));

            if (shares)
            {
                await MeasureSharesAsync(server, modbusHost, teacher, stations, activity, stdout);
            }

            using var stop = new CancellationTokenSource();
            var tasks = new List<Task>();
            foreach (Station station in stations)
            {
                await station.OpenPageAsync(server, stop.Token);
                using HttpResponseMessage authorized = await station.Student.Http.PostAsJsonAsync(
                    $"/api/plants/{station.Plant.Id}/modbus/masters", new MasterAuthorizeRequest(await MasterAddressAsync(modbusHost, station)));
                authorized.EnsureSuccessStatusCode();
                tasks.Add(Task.Run(() => station.RunMasterAsync(modbusHost, stop.Token)));
                tasks.Add(Task.Run(() => station.DrainPageAsync(stop.Token)));
            }

            var panel = new Panel();
            tasks.Add(Task.Run(() => panel.RunAsync(server, teacher, activity + "/live", stop.Token)));
            await UntilAsync(() => panel.Latest is { } m && m.Groups.All(g => g.Masters.Count > 0), "o painel mostrar todos os mestres");

            // CPU e laço com tudo ligado: páginas, mestres, painel, gravações e, no meio, as mudanças medidas.
            HostMetricsResponse hostBefore = await GetAsync<HostMetricsResponse>(teacher, "/api/simulation/host");
            LoopMetricsResponse loopBefore = await GetAsync<LoopMetricsResponse>(teacher, "/api/simulation/metrics");
            long start = Stopwatch.GetTimestamp();
            panel.ResetIntervals();

            stdout.WriteLine("Medindo o atraso do painel...");
            var panelDelays = new List<double>();
            foreach (Station station in stations)
            {
                panelDelays.Add(await panel.MeasureAsync(station.Plant.Id, PlantStatuses.Paused, () => station.SendAsync(new PauseCommand())));
                panelDelays.Add(await panel.MeasureAsync(station.Plant.Id, PlantStatuses.Running, () => station.SendAsync(new ResumeCommand())));
                if (Stopwatch.GetElapsedTime(start).TotalSeconds > seconds)
                {
                    break; // a taxa do painel (1 s) já deu amostras bastantes
                }
            }

            stdout.WriteLine("Injetando em todas...");
            var injectionDelays = new List<double>();
            var removalDelays = new List<double>();
            for (int n = 0; n < Injections; n++)
            {
                injectionDelays.AddRange(await InjectAsync(InstrumentFaults.OpenSensor, value => value == OpenSensorCounts));
                removalDelays.AddRange(await InjectAsync(null, value => value > 0));
            }

            double left = seconds - Stopwatch.GetElapsedTime(start).TotalSeconds;
            if (left > 0)
            {
                await Task.Delay(TimeSpan.FromSeconds(left));
            }

            HostMetricsResponse hostAfter = await GetAsync<HostMetricsResponse>(teacher, "/api/simulation/host");
            LoopMetricsResponse loopAfter = await GetAsync<LoopMetricsResponse>(teacher, "/api/simulation/metrics");
            double wall = Stopwatch.GetElapsedTime(start).TotalSeconds;
            double cpu = (hostAfter.ProcessCpuSeconds - hostBefore.ProcessCpuSeconds) / (hostAfter.ProcessUptimeSeconds - hostBefore.ProcessUptimeSeconds);
            (int panelMessages, double panelMaxIntervalMs, double panelBytes) = panel.Intervals();

            long exporting = Stopwatch.GetTimestamp();
            using var zip = new MemoryStream(await teacher.Http.GetByteArrayAsync(activity + "/trials.zip"));
            double exportMs = Stopwatch.GetElapsedTime(exporting).TotalMilliseconds;
            using var archive = new ZipArchive(zip);
            string[] expected = [.. students.Select(s => s.Name + ".csv").Order(StringComparer.Ordinal)];
            bool filesMatch = archive.Entries.Select(e => e.FullName).Order(StringComparer.Ordinal).SequenceEqual(expected);
            double bytesPerHour = archive.Entries.Average(e => BytesPerSimulatedHour(e));

            await stop.CancelAsync();
            await Task.WhenAll(tasks);
            CompactionReport? compaction = recordings is null
                ? null
                : await MeasureCompactionAsync(server, modbusHost, teacher, students, stations, school.Id, activity, recordings, stdout);
            return new ClassLoadReport(
                DateTimeOffset.Now, server.ToString(), hostAfter.Os, hostAfter.Architecture, hostAfter.ProcessorCount,
                count, wall, openAllMs,
                Delays.Of(panelDelays), panelMessages, panelMaxIntervalMs, panelBytes,
                Delays.Of(injectionDelays), Delays.Of(removalDelays), Injections,
                cpu, hostAfter.ProcessWorkingSetBytes / 1048576.0, loopAfter.StepLateness, loopAfter.DroppedCycles - loopBefore.DroppedCycles,
                stations.Sum(s => s.Scans), stations.Sum(s => s.Errors),
                archive.Entries.Count, filesMatch, zip.Length / 1048576.0, exportMs, bytesPerHour / 1048576.0, compaction);

            async Task<double[]> InjectAsync(string? fault, Func<short, bool> reached)
            {
                long sent = Stopwatch.GetTimestamp();
                foreach (Station station in stations)
                {
                    station.Expect(reached);
                }

                InjectionResult result = await PostAsync<InjectionResult>(
                    teacher, activity + "/injections", new InjectionRequest(null, "LT-101", fault, null, false, null, null));
                if (result.Applied != stations.Length)
                {
                    throw new InvalidOperationException($"A injeção chegou a {result.Applied} de {stations.Length} plantas.");
                }

                if (tasks.Find(t => t.IsFaulted) is { } dead)
                {
                    throw new InvalidOperationException($"Uma página ou o painel do ensaio parou: {dead.Exception!.GetBaseException().Message}");
                }

                Task<long[]> all = Task.WhenAll(stations.Select(s => s.Reached));
                if (await Task.WhenAny(all, Task.Delay(WaitLimit)) != all)
                {
                    LoopMetricsResponse loop = await GetAsync<LoopMetricsResponse>(teacher, "/api/simulation/metrics");
                    throw new TimeoutException(string.Create(
                        CultureInfo.InvariantCulture,
                        $"{stations.Count(s => !s.Reached.IsCompleted)} mestres não leram a mudança em {WaitLimit.TotalSeconds:0} s; de {(fault is null ? "retirar" : "injetar")}; último LT-101 deles: {string.Join(" ", stations.Where(s => !s.Reached.IsCompleted).Select(s => $"{s.Last}/{s.Scans}"))}; {stations.Count(s => s.Errors > 0)} tinham caído ({stations.FirstOrDefault(s => s.LastError is not null)?.LastError}). Laço do servidor: atraso p99 {loop.StepLateness.P99Ms:0.00} ms, máx. {loop.StepLateness.MaxMs:0} ms, {loop.DroppedCycles} ciclos descartados."));
                }

                long[] seen = await all;
                await Task.Delay(300);
                return [.. seen.Select(t => Stopwatch.GetElapsedTime(sent, t).TotalMilliseconds)];
            }
        }
        finally
        {
            foreach (Person person in people)
            {
                try
                {
                    using HttpResponseMessage deleted = await person.Http.PostAsJsonAsync("/api/account/delete", new DeleteAccountRequest(Password));
                }
                catch (HttpRequestException)
                {
                }

                person.Http.Dispose();
            }
        }
    }

    /// <summary>
    /// Quanto da CPU do servidor é de cada parte: só as plantas, e depois ligando os mestres, o painel e as páginas.
    /// </summary>
    private static async Task MeasureSharesAsync(Uri server, string modbusHost, Person teacher, Station[] stations, string activity, TextWriter stdout)
    {
        using var stop = new CancellationTokenSource();
        var tasks = new List<Task>();
        await ReportAsync("só as plantas");
        foreach (Station station in stations)
        {
            using HttpResponseMessage authorized = await station.Student.Http.PostAsJsonAsync(
                $"/api/plants/{station.Plant.Id}/modbus/masters", new MasterAuthorizeRequest(await MasterAddressAsync(modbusHost, station)));
            authorized.EnsureSuccessStatusCode();
            tasks.Add(Task.Run(() => station.RunMasterAsync(modbusHost, stop.Token)));
        }

        await ReportAsync("+ mestres");
        var panel = new Panel();
        tasks.Add(Task.Run(() => panel.RunAsync(server, teacher, activity + "/live", stop.Token)));
        await ReportAsync("+ painel do professor");
        foreach (Station station in stations)
        {
            await station.OpenPageAsync(server, stop.Token);
            tasks.Add(Task.Run(() => station.DrainPageAsync(stop.Token)));
        }

        await ReportAsync("+ páginas dos alunos");
        await stop.CancelAsync();
        await Task.WhenAll(tasks);

        async Task ReportAsync(string what)
        {
            await Task.Delay(1000);
            HostMetricsResponse before = await GetAsync<HostMetricsResponse>(teacher, "/api/simulation/host");
            await Task.Delay(8000);
            HostMetricsResponse after = await GetAsync<HostMetricsResponse>(teacher, "/api/simulation/host");
            double cpu = (after.ProcessCpuSeconds - before.ProcessCpuSeconds) / (after.ProcessUptimeSeconds - before.ProcessUptimeSeconds);
            stdout.WriteLine(string.Create(CultureInfo.InvariantCulture, $"  {what,-24} {cpu * 100,5:0.0} % de um núcleo"));
        }
    }

    /// <summary>
    /// O IP com que o mestre chega ao servidor. Conecta uma vez e o lê do pedido de pareamento, como alguém faria na página.
    /// </summary>
    private static async Task<string> MasterAddressAsync(string modbusHost, Station station)
    {
        using ModbusTcpMaster pending = await ModbusTcpMaster.ConnectAsync(modbusHost, station.Plant.ModbusPort, 1, CancellationToken.None);
        for (int n = 0; n < 200; n++)
        {
            ModbusInfoResponse info = await GetAsync<ModbusInfoResponse>(station.Student, $"/api/plants/{station.Plant.Id}/modbus");
            if (info.AuthorizedMasters.Count > 0)
            {
                return info.AuthorizedMasters[0]; // a medida das parcelas já o autorizou
            }

            if (info.PendingRequests.Count > 0)
            {
                return info.PendingRequests[0].Address;
            }

            await Task.Delay(50);
        }

        throw new TimeoutException("Nenhum pedido de pareamento chegou.");
    }

    private static double BytesPerSimulatedHour(ZipArchiveEntry entry)
    {
        using var reader = new StreamReader(entry.Open());
        string text = reader.ReadToEnd();
        string[] rows = [.. text.Split('\n', StringSplitOptions.RemoveEmptyEntries).Where(l => char.IsAsciiDigit(l[0]))];
        double Time(string row) => double.Parse(row.Split(',')[1], CultureInfo.InvariantCulture);
        return rows.Sum(r => r.Length + 1.0) / (Time(rows[^1]) - Time(rows[0])) * 3600;
    }

    private static async Task<Person> SignUpAsync(Uri server, string mail, string email, string name, List<Person> people)
    {
        var cookies = new CookieContainer();
        var http = new HttpClient(new SocketsHttpHandler { CookieContainer = cookies }) { BaseAddress = server, Timeout = TimeSpan.FromSeconds(60) };
        var person = new Person(name, http, cookies);
        (await http.PostAsJsonAsync("/api/account/register", new RegisterRequest(email, name, Password))).EnsureSuccessStatusCode();
        ConfirmEmailRequest confirm = await ReadLinkAsync(mail, email);
        (await http.PostAsJsonAsync("/api/account/confirm-email", confirm)).EnsureSuccessStatusCode();
        (await http.PostAsJsonAsync("/api/account/login", new LoginRequest(email, Password))).EnsureSuccessStatusCode();
        lock (people)
        {
            people.Add(person);
        }

        return person;
    }

    private static async Task<ConfirmEmailRequest> ReadLinkAsync(string folder, string email)
    {
        for (var watch = Stopwatch.StartNew(); watch.Elapsed < WaitLimit;)
        {
            foreach (string file in Directory.Exists(folder) ? Directory.GetFiles(folder, "*.eml") : [])
            {
                string source;
                try
                {
                    source = await File.ReadAllTextAsync(file);
                }
                catch (IOException)
                {
                    continue; // ainda sendo gravado
                }

                if (source.Contains(email, StringComparison.OrdinalIgnoreCase) && Link().Match(Decode(source)) is { Success: true } match)
                {
                    return new ConfirmEmailRequest(Guid.Parse(match.Groups["id"].Value), match.Groups["code"].Value);
                }
            }

            await Task.Delay(50);
        }

        throw new TimeoutException($"O e-mail de confirmação de {email} não apareceu em {folder}.");
    }

    /// <summary>As duas codificações que o servidor usa no corpo: quoted-printable e base64.</summary>
    private static string Decode(string source)
    {
        string text = source.Replace("=\r\n", "", StringComparison.Ordinal).Replace("=\n", "", StringComparison.Ordinal)
            .Replace("=3D", "=", StringComparison.OrdinalIgnoreCase);
        foreach (Match block in Base64Block().Matches(source))
        {
            try
            {
                text += "\n" + Encoding.UTF8.GetString(Convert.FromBase64String(block.Value));
            }
            catch (FormatException)
            {
            }
        }

        return text;
    }

    private static async Task<TOut[]> InBatchesAsync<TIn, TOut>(IEnumerable<TIn> items, int atOnce, Func<TIn, Task<TOut>> action)
    {
        var results = new List<TOut>();
        foreach (TIn[] batch in items.Chunk(atOnce))
        {
            results.AddRange(await Task.WhenAll(batch.Select(action)));
        }

        return [.. results];
    }

    private static async Task UntilAsync(Func<bool> condition, string what)
    {
        for (var watch = Stopwatch.StartNew(); !condition();)
        {
            if (watch.Elapsed > WaitLimit)
            {
                throw new TimeoutException($"Tempo esgotado esperando {what}.");
            }

            await Task.Delay(20);
        }
    }

    private static async Task<T> GetAsync<T>(Person person, string path) =>
        await person.Http.GetFromJsonAsync<T>(path) ?? throw new InvalidOperationException($"Resposta vazia de {path}.");

    private static async Task<T> PostAsync<T>(Person person, string path, object? body)
    {
        using HttpResponseMessage response = await person.Http.PostAsJsonAsync(path, body);
        return response.IsSuccessStatusCode
            ? (await response.Content.ReadFromJsonAsync<T>())!
            : throw new InvalidOperationException($"POST {path}: {(int)response.StatusCode} {await response.Content.ReadAsStringAsync()}");
    }

    private static async Task<ClientWebSocket> ConnectAsync(Uri server, Person person, string path, CancellationToken cancellationToken)
    {
        var socket = new ClientWebSocket();
        socket.Options.SetRequestHeader("Cookie", person.Cookies.GetCookieHeader(server));
        await socket.ConnectAsync(new UriBuilder(server) { Scheme = server.Scheme == Uri.UriSchemeHttps ? "wss" : "ws", Path = path }.Uri, cancellationToken);
        return socket;
    }

    /// <summary>Buffer de uma conexão, que cresce só quando chega uma mensagem maior: o histórico, uma vez por página.</summary>
    private sealed class MessageReader(ClientWebSocket socket)
    {
        private byte[] _buffer = new byte[16 * 1024];

        /// <summary>A próxima mensagem, válida até a seguinte; nula quando o servidor fecha.</summary>
        public async Task<ReadOnlyMemory<byte>?> NextAsync(CancellationToken cancellationToken)
        {
            int length = 0;
            while (true)
            {
                if (length == _buffer.Length)
                {
                    Array.Resize(ref _buffer, 2 * _buffer.Length);
                }

                ValueWebSocketReceiveResult result = await socket.ReceiveAsync(_buffer.AsMemory(length), cancellationToken);
                length += result.Count;
                if (result.MessageType == WebSocketMessageType.Close)
                {
                    return null;
                }

                if (result.EndOfMessage)
                {
                    return _buffer.AsMemory(0, length);
                }
            }
        }
    }

    private sealed record Person(string Name, HttpClient Http, CookieContainer Cookies);

    /// <summary>Um aluno com a planta aberta: a página, que recebe tudo o que a IHM receberia, e o mestre Modbus.</summary>
    private sealed class Station(Person student, PlantSummary plant)
    {
        private readonly Lock _gate = new();
        private ClientWebSocket? _page;
        private Func<short, bool>? _expected;
        private TaskCompletionSource<long> _reached = new();

        public Person Student => student;

        public PlantSummary Plant => plant;

        public long Scans { get; private set; }

        public long Errors { get; private set; }

        public string? LastError { get; private set; }

        /// <summary>Última leitura de LT-101, em contagens.</summary>
        public short Last { get; private set; }

        /// <summary>Quando o mestre leu o valor de <see cref="Expect"/>.</summary>
        public Task<long> Reached => _reached.Task;

        public void Expect(Func<short, bool> value)
        {
            lock (_gate)
            {
                _reached = new TaskCompletionSource<long>(TaskCreationOptions.RunContinuationsAsynchronously);
                _expected = value;
            }
        }

        public async Task OpenPageAsync(Uri server, CancellationToken cancellationToken)
        {
            _page = await ConnectAsync(server, student, $"/api/plants/{plant.Id}/ws", cancellationToken);
            await SendAsync(new HelloMessage(PlantSocketProtocol.Version));
        }

        public Task SendAsync(ClientMessage message) =>
            _page!.SendAsync(JsonSerializer.SerializeToUtf8Bytes(message, Json), WebSocketMessageType.Text, true, CancellationToken.None);

        public async Task DrainPageAsync(CancellationToken stop)
        {
            var reader = new MessageReader(_page!);
            try
            {
                while (await reader.NextAsync(stop) is not null)
                {
                }
            }
            catch (Exception ex) when (ex is OperationCanceledException or WebSocketException)
            {
            }

            _page!.Dispose();
        }

        /// <summary>Lê as medições a cada 50 ms e, uma vez sim e outra não, escreve os comandos e o heartbeat.</summary>
        public async Task RunMasterAsync(string host, CancellationToken stop)
        {
            var plan = new MasterPlan(1, 0, 6, 0, 10);
            using ModbusTcpMaster master = await ModbusTcpMaster.ConnectAsync(host, plant.ModbusPort, plan.UnitId, stop);
            ushort heartbeat = 0;
            using var timer = new PeriodicTimer(ScanPeriod);
            try
            {
                while (await timer.WaitForNextTickAsync(stop))
                {
                    ushort[] measurements = await master.ReadInputRegistersAsync(plan.ReadAddress, plan.ReadCount, RequestTimeout, stop);
                    long now = Stopwatch.GetTimestamp();
                    Last = unchecked((short)measurements[0]);
                    lock (_gate)
                    {
                        if (_expected?.Invoke(unchecked((short)measurements[0])) == true)
                        {
                            _expected = null;
                            _reached.TrySetResult(now);
                        }
                    }

                    if (Scans++ % 2 == 0)
                    {
                        await master.WriteMultipleRegistersAsync(plan.CommandAddress, plan.Commands(measurements), RequestTimeout, stop);
                        await master.WriteMultipleRegistersAsync(plan.HeartbeatAddress!.Value, [++heartbeat], RequestTimeout, stop);
                    }
                }
            }
            catch (OperationCanceledException) when (stop.IsCancellationRequested)
            {
            }
            catch (Exception ex)
            {
                Errors++; // um mestre que cai reprova o ensaio
                LastError = $"{ex.GetType().Name}: {ex.Message}";
            }
        }
    }

    /// <summary>O painel do professor: guarda a última mensagem, o intervalo entre elas e espera por mudanças.</summary>
    private sealed class Panel
    {
        private readonly Lock _gate = new();
        private (Guid Plant, string Status, TaskCompletionSource<long> Seen)? _waiting;
        private long _last;
        private int _messages;
        private double _maxIntervalMs;
        private long _bytes;

        public ActivityLiveMessage? Latest { get; private set; }

        public void ResetIntervals()
        {
            lock (_gate)
            {
                (_messages, _maxIntervalMs, _bytes, _last) = (0, 0, 0, Stopwatch.GetTimestamp());
            }
        }

        public (int Messages, double MaxIntervalMs, double MeanBytes) Intervals()
        {
            lock (_gate)
            {
                return (_messages, _maxIntervalMs, _bytes / (double)Math.Max(1, _messages));
            }
        }

        /// <summary>Tempo entre mandar a mudança e o painel mostrar a planta na situação dada.</summary>
        public async Task<double> MeasureAsync(Guid plant, string status, Func<Task> change)
        {
            var seen = new TaskCompletionSource<long>(TaskCreationOptions.RunContinuationsAsynchronously);
            lock (_gate)
            {
                _waiting = (plant, status, seen);
            }

            // Num instante qualquer do ciclo de 1 s do painel, e não logo depois de uma mensagem.
            await Task.Delay(Random.Shared.Next(0, 500));
            long start = Stopwatch.GetTimestamp();
            await change();
            return Stopwatch.GetElapsedTime(start, await seen.Task.WaitAsync(WaitLimit)).TotalMilliseconds;
        }

        public async Task RunAsync(Uri server, Person teacher, string path, CancellationToken stop)
        {
            using ClientWebSocket socket = await ConnectAsync(server, teacher, path, stop);
            var reader = new MessageReader(socket);
            try
            {
                while (await reader.NextAsync(stop) is { } received)
                {
                    long now = Stopwatch.GetTimestamp();
                    ActivityLiveMessage message = JsonSerializer.Deserialize<ActivityLiveMessage>(received.Span, Json)!;
                    lock (_gate)
                    {
                        Latest = message;
                        _messages++;
                        _bytes += received.Length;
                        _maxIntervalMs = _last == 0 ? 0 : Math.Max(_maxIntervalMs, Stopwatch.GetElapsedTime(_last, now).TotalMilliseconds);
                        _last = now;
                        if (_waiting is var (plant, status, seen) && message.Groups.Any(g => g.PlantId == plant && g.Status == status))
                        {
                            _waiting = null;
                            seen.TrySetResult(now);
                        }
                    }
                }
            }
            catch (Exception ex) when (ex is OperationCanceledException or WebSocketException)
            {
            }
        }
    }

    private static void Print(ClassLoadReport r, TextWriter stdout)
    {
        static string Mark(bool ok) => ok ? "OK" : "FALHOU";
        void Line(FormattableString text) => stdout.WriteLine(text.ToString(CultureInfo.InvariantCulture));
        stdout.WriteLine();
        Line($"Servidor: {r.Server} ({r.Os}, {r.Architecture}, {r.ProcessorCount} processadores)");
        Line($"{r.Students} alunos, cada um com planta, página e mestre; {r.WallSeconds:0.0} s medidos; {r.MasterScans} varreduras, {r.MasterErrors} erros");
        Line($"Todos abriram a planta ao mesmo tempo em {r.OpenAllMs:0} ms");
        Line($"Painel: {r.PanelMessages} mensagens, intervalo máx. {r.PanelMaxIntervalMs:0} ms, {r.PanelMeanBytes / 1024:0.0} kB cada");
        Line($"Laço: atraso p99 {r.Lateness.P99Ms:0.00} ms, máx. {r.Lateness.MaxMs:0.00} ms; {r.DroppedCycles} ciclos descartados; memória do processo {r.ProcessWorkingSetMb:0} MB");
        Line($"ZIP: {r.ExportFiles} arquivos, {r.ExportMb:0.0} MB em {r.ExportMs:0} ms; gravação de {r.RecordingMbPerHour:0.0} MB por hora por planta");
        Line($"Retirar de todas: p50 {r.Removal.P50Ms:0} ms, máx. {r.Removal.MaxMs:0} ms");
        stdout.WriteLine();
        Line($"[{Mark(r.PanelMet)}] mudança numa planta até o painel: p50 {r.PanelDelay.P50Ms:0} ms, máx. {r.PanelDelay.MaxMs:0} ms em {r.PanelDelay.Count} medidas (meta <= {MaxPanelDelayMs:0} ms)");
        Line($"[{Mark(r.CpuMet)}] CPU do servidor: {r.CpuOfOneCore * 100:0.0} % de um núcleo (meta < {MaxCpuOfOneCore * 100:0} %)");
        Line($"[{Mark(r.InjectionMet)}] injeção em todas até o último mestre ler a falha: p50 {r.Injection.P50Ms:0} ms, máx. {r.Injection.MaxMs:0} ms em {r.InjectionRounds} rodadas de {r.Students} plantas (meta <= {MaxInjectionDelayMs:0} ms)");
        Line($"[{Mark(r.ExportMet)}] um arquivo por planta, com o nome do aluno");
        Line($"[{Mark(r.MasterErrors == 0)}] nenhum mestre caiu");
        if (r.Compaction is { } c)
        {
            Line($"Compactação (Etapa 12B): {c.Trials} ensaios da atividade em {c.Seconds:0.0} s, com outras {c.OtherPlants} plantas em uso; {c.Backlog} ensaios antigos no mesmo período");
            Line($"CPU do servidor: {c.CpuBefore * 100:0.0} % de um núcleo antes, {c.CpuDuring * 100:0.0} % durante; memória do processo {c.ProcessWorkingSetMb:0} MB");
            Line($"[{Mark(c.DiskMet)}] disco: de {c.CsvMb:0.0} para {c.DiskMb:0.0} MB, {c.DiskFraction * 100:0.0} % (meta <= {MaxDiskFraction * 100:0} %)");
            Line($"[{Mark(c.LatenessMet)}] atraso do passo p99: {c.LatenessBefore.P99Ms:0.00} ms antes, {c.LatenessDuring.P99Ms:0.00} ms durante (máx. {c.LatenessDuring.MaxMs:0.0} ms, {c.LatenessDuring.Count} passos; meta < {MaxLatenessMs:0} ms); {c.DroppedCycles} ciclos descartados");
            Line($"[{Mark(c.MasterErrors == 0)}] nenhum mestre das outras plantas caiu");
        }
    }

    [GeneratedRegex(@"confirm-email#id=(?<id>[0-9a-f-]{36})&(?:amp;)?code=(?<code>[\w-]+)")]
    private static partial Regex Link();

    [GeneratedRegex(@"(?:^[A-Za-z0-9+/]{4,}={0,2}\r?\n)+", RegexOptions.Multiline)]
    private static partial Regex Base64Block();
}

/// <summary>Resumo de uma série de atrasos.</summary>
internal sealed record Delays(int Count, double P50Ms, double P95Ms, double MaxMs)
{
    public static Delays Of(IEnumerable<double> values)
    {
        double[] sorted = [.. values.Order()];
        double At(double fraction) => Math.Round(sorted[Math.Clamp((int)Math.Ceiling(fraction * sorted.Length) - 1, 0, sorted.Length - 1)], 1);
        return new Delays(sorted.Length, At(0.5), At(0.95), At(1));
    }
}

/// <summary>Relatório de <c>simrun carga-turma</c>, gravado em JSON.</summary>
internal sealed record ClassLoadReport(
    DateTimeOffset StartedAt, string Server, string Os, string Architecture, int ProcessorCount,
    int Students, double WallSeconds, double OpenAllMs,
    Delays PanelDelay, int PanelMessages, double PanelMaxIntervalMs, double PanelMeanBytes,
    Delays Injection, Delays Removal, int InjectionRounds,
    double CpuOfOneCore, double ProcessWorkingSetMb, DurationStats Lateness, long DroppedCycles,
    long MasterScans, long MasterErrors,
    int ExportFiles, bool ExportFilesMatch, double ExportMb, double ExportMs, double RecordingMbPerHour,
    CompactionReport? Compaction = null)
{
    public bool PanelMet => PanelDelay.MaxMs <= ClassLoadCommand.MaxPanelDelayMs;

    public bool CpuMet => CpuOfOneCore < ClassLoadCommand.MaxCpuOfOneCore;

    public bool InjectionMet => Injection.MaxMs <= ClassLoadCommand.MaxInjectionDelayMs;

    public bool ExportMet => ExportFilesMatch && ExportFiles == Students;

    public bool AllMet => PanelMet && CpuMet && InjectionMet && ExportMet && MasterErrors == 0 && Compaction is not { AllMet: false };
}
