using System.Diagnostics;
using System.Globalization;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Instrumenta.Contracts;

namespace Instrumenta.SimRun;

/// <summary>
/// <c>simrun carga-rede --servidor https://dominio --plantas 30 --minutos 30</c>: ensaio de carga contra um servidor
/// publicado (Etapa 9A), pela rede, como um usuário de verdade. Cria as plantas pela API, abre um mestre Modbus TCP
/// por planta na porta dela, aceita o pareamento pela API (D38), roda a malha a cada 100 ms e, no fim, junta as
/// métricas do laço (deriva e atraso do passo), a CPU e a memória da VM e o tempo de resposta do Modbus.
/// </summary>
/// <remarks>
/// As métricas do laço acumulam desde o início do serviço; para medir só o ensaio, reinicie o serviço antes (o
/// relatório avisa se o servidor já tinha passos). O mestre é o mesmo controle proporcional de <c>simrun carga</c>,
/// sobre as duas primeiras medições e os dois primeiros comandos analógicos do mapa, mais o heartbeat.
/// </remarks>
internal static class NetworkLoadCommand
{
    public const string Name = "carga-rede";

    public const string Usage =
        "  simrun carga-rede --servidor <https://dominio> [--modbus <host>] [--plantas 30] [--minutos 30] [--cenario caldeira] [--relatorio <rel.json>]";

    // Metas de tempo real da Etapa 9A (as da Etapa 5) e da Etapa 5 para a CPU, registrada sem reprovar.
    public const double MaxDrift = 0.001;
    public const double MaxP99LatenessMs = 5.0;

    private static readonly TimeSpan ScanPeriod = TimeSpan.FromMilliseconds(100);
    private static readonly TimeSpan RequestTimeout = TimeSpan.FromSeconds(2);
    private static readonly TimeSpan PairingTimeout = TimeSpan.FromSeconds(15);

    // Centenas de conexões abertas de uma vez, de uma rede doméstica, perdem SYNs no NAT do roteador e o connect
    // expira (visto com 300 plantas pela internet); o pareamento vai em lotes e cada conexão tem novas tentativas.
    private const int PairingConcurrency = 16;
    private const int ConnectAttempts = 3;
    private static readonly JsonSerializerOptions ReportJson = new() { WriteIndented = true };

    public static int Run(string[] args, TextWriter stdout, TextWriter stderr)
    {
        if (!TryParse(args, out NetworkLoadSettings? settings, out Uri? server, out string? error))
        {
            stderr.WriteLine(error ?? "Uso:");
            stderr.WriteLine(Usage);
            return SimRunApp.ExitUsage;
        }

        // Sem guardar cookies: cada planta é de um visitante diferente (Etapa 10), com o cookie dela.
        using var handler = new HttpClientHandler { UseCookies = false };
        using var http = new HttpClient(handler) { BaseAddress = server, Timeout = TimeSpan.FromSeconds(15) };
        NetworkLoadReport report;
        try
        {
            report = RunAsync(http, settings, stdout, CancellationToken.None).GetAwaiter().GetResult();
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or InvalidOperationException)
        {
            stderr.WriteLine($"Ensaio interrompido: {ex.Message}");
            return SimRunApp.ExitFailed;
        }

        Print(report, stdout);
        if (settings.ReportPath is not null)
        {
            File.WriteAllText(settings.ReportPath, JsonSerializer.Serialize(report, ReportJson), new UTF8Encoding(false));
            stdout.WriteLine($"Relatório gravado em {settings.ReportPath}.");
        }

        return report.AllMet ? SimRunApp.ExitOk : SimRunApp.ExitFailed;
    }

    /// <summary>
    /// Roda o ensaio com o cliente HTTP dado (os testes passam o do servidor em memória), que não pode guardar cookies.
    /// </summary>
    internal static async Task<NetworkLoadReport> RunAsync(HttpClient http, NetworkLoadSettings settings, TextWriter stdout, CancellationToken cancellationToken)
    {
        var warnings = new List<string>();
        LoopMetricsResponse loopBefore = await GetAsync<LoopMetricsResponse>(http, "/api/simulation/metrics", cancellationToken);
        HostMetricsResponse hostBefore = await GetAsync<HostMetricsResponse>(http, "/api/simulation/host", cancellationToken);
        if (loopBefore.Steps > 0 || loopBefore.PlantCount > 0)
        {
            warnings.Add(string.Create(
                CultureInfo.InvariantCulture,
                $"O servidor já tinha {loopBefore.PlantCount} plantas e {loopBefore.Steps} passos: o atraso do passo inclui o que veio antes do ensaio. Reinicie o serviço para medir só o ensaio."));
        }

        stdout.WriteLine(string.Create(
            CultureInfo.InvariantCulture,
            $"Servidor: {hostBefore.Os}, {hostBefore.Architecture}, {hostBefore.ProcessorCount} processadores. Criando {settings.Plants} plantas de '{settings.ScenarioId}' ..."));

        var plants = new List<LoadPlant>();
        try
        {
            for (int i = 0; i < settings.Plants; i++)
            {
                HttpResponseMessage created = await http.PostAsJsonAsync("/api/plants", new PlantCreateRequest(settings.ScenarioId, NoiseSeed: (ulong)(1000 + i)), cancellationToken);
                if (!created.IsSuccessStatusCode)
                {
                    string body = await created.Content.ReadAsStringAsync(cancellationToken);
                    throw new InvalidOperationException($"A planta {i + 1} não foi criada ({(int)created.StatusCode}: {body}).");
                }

                PlantSummary summary = (await created.Content.ReadFromJsonAsync<PlantSummary>(cancellationToken))!;
                string visitor = VisitorCookie(created);
                IoMapResponse map = await GetAsync<IoMapResponse>(http, $"/api/plants/{summary.Id}/io-map", cancellationToken, visitor);
                plants.Add(new LoadPlant(summary, MasterPlan.From(map), visitor));
            }

            stdout.WriteLine($"Pareando {plants.Count} mestres Modbus em {settings.ModbusHost} ...");
            using (var pairingSlots = new SemaphoreSlim(PairingConcurrency))
            {
                await Task.WhenAll(plants.Select(async p =>
                {
                    await pairingSlots.WaitAsync(cancellationToken);
                    try
                    {
                        await PairAsync(http, settings.ModbusHost, p, cancellationToken);
                    }
                    finally
                    {
                        pairingSlots.Release();
                    }
                }));
            }

            using var stop = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            long wallStart = Stopwatch.GetTimestamp();
            Task[] masters = [.. plants.Select(p => Task.Run(() => RunMasterAsync(settings.ModbusHost, p, stop.Token), CancellationToken.None))];

            TimeSpan duration = TimeSpan.FromMinutes(settings.Minutes);
            TimeSpan progressEvery = duration >= TimeSpan.FromMinutes(2) ? TimeSpan.FromSeconds(30) : TimeSpan.FromSeconds(5);
            long minAvailable = hostBefore.MachineMemoryAvailableBytes ?? long.MaxValue;
            long maxWorkingSet = hostBefore.ProcessWorkingSetBytes;
            stdout.WriteLine(string.Create(CultureInfo.InvariantCulture, $"Rodando por {duration.TotalMinutes:0.##} min ..."));
            while (Stopwatch.GetElapsedTime(wallStart) < duration)
            {
                TimeSpan left = duration - Stopwatch.GetElapsedTime(wallStart);
                await Task.Delay(left < progressEvery ? left : progressEvery, cancellationToken);
                HostMetricsResponse host = await GetAsync<HostMetricsResponse>(http, "/api/simulation/host", cancellationToken);
                LoopMetricsResponse loop = await GetAsync<LoopMetricsResponse>(http, "/api/simulation/metrics", cancellationToken);
                minAvailable = Math.Min(minAvailable, host.MachineMemoryAvailableBytes ?? long.MaxValue);
                maxWorkingSet = Math.Max(maxWorkingSet, host.ProcessWorkingSetBytes);
                double elapsed = Stopwatch.GetElapsedTime(wallStart).TotalSeconds;
                double cpu = (host.ProcessCpuSeconds - hostBefore.ProcessCpuSeconds) / (host.ProcessUptimeSeconds - hostBefore.ProcessUptimeSeconds);
                stdout.WriteLine(string.Create(
                    CultureInfo.InvariantCulture,
                    $"  t = {elapsed,5:0} s  atraso p99 = {loop.StepLateness.P99Ms:0.00} ms  CPU = {cpu * 100:0.0} % de um núcleo  memória do processo = {host.ProcessWorkingSetBytes / 1048576.0:0} MB  requisições = {plants.Sum(p => p.Stats.Requests)}  erros = {plants.Sum(p => p.Stats.Errors)}"));
            }

            await stop.CancelAsync();
            await Task.WhenAll(masters);
            double wallSeconds = Stopwatch.GetElapsedTime(wallStart).TotalSeconds;

            LoopMetricsResponse loopAfter = await GetAsync<LoopMetricsResponse>(http, "/api/simulation/metrics", cancellationToken);
            HostMetricsResponse hostAfter = await GetAsync<HostMetricsResponse>(http, "/api/simulation/host", cancellationToken);
            minAvailable = Math.Min(minAvailable, hostAfter.MachineMemoryAvailableBytes ?? long.MaxValue);
            maxWorkingSet = Math.Max(maxWorkingSet, hostAfter.ProcessWorkingSetBytes);
            double maxDrift = 0;
            foreach (LoadPlant plant in plants)
            {
                PlantStateResponse state = await GetAsync<PlantStateResponse>(http, $"/api/plants/{plant.Summary.Id}", cancellationToken, plant.Visitor);
                maxDrift = Math.Max(maxDrift, Math.Abs(state.RealTime.Drift));
            }

            double[] latencies = [.. plants.SelectMany(p => p.Stats.LatenciesMs)];
            Array.Sort(latencies);
            double cpuOfOneCore = (hostAfter.ProcessCpuSeconds - hostBefore.ProcessCpuSeconds) / (hostAfter.ProcessUptimeSeconds - hostBefore.ProcessUptimeSeconds);
            long errors = plants.Sum(p => p.Stats.Errors);
            return new NetworkLoadReport(
                DateTimeOffset.Now,
                http.BaseAddress?.ToString() ?? string.Empty,
                settings.ModbusHost,
                hostAfter.Os,
                hostAfter.Architecture,
                hostAfter.ProcessorCount,
                settings.ScenarioId,
                plants.Count,
                wallSeconds,
                plants.Sum(p => p.Stats.Scans),
                plants.Sum(p => p.Stats.Requests),
                plants.Sum(p => p.Stats.Timeouts),
                plants.Sum(p => p.Stats.ExceptionResponses),
                plants.Sum(p => p.Stats.ConnectionErrors),
                Percentile(latencies, 0.50),
                Percentile(latencies, 0.99),
                latencies.Length > 0 ? latencies[^1] : 0,
                maxDrift,
                loopAfter.StepLateness,
                loopAfter.DroppedCycles - loopBefore.DroppedCycles,
                loopAfter.Overruns - loopBefore.Overruns,
                cpuOfOneCore,
                maxWorkingSet / 1048576.0,
                hostAfter.MachineMemoryTotalBytes is long total && minAvailable != long.MaxValue ? (total - minAvailable) / 1048576.0 : null,
                hostAfter.MachineMemoryTotalBytes is long t ? t / 1048576.0 : null,
                warnings,
                maxDrift < MaxDrift,
                loopAfter.StepLateness.P99Ms < MaxP99LatenessMs,
                errors == 0);
        }
        finally
        {
            foreach (LoadPlant plant in plants)
            {
                // Encerra as plantas do ensaio mesmo se ele parou no meio.
                try
                {
                    using HttpResponseMessage ended = await SendAsync(http, HttpMethod.Delete, $"/api/plants/{plant.Summary.Id}", plant.Visitor, CancellationToken.None);
                }
                catch (HttpRequestException)
                {
                }
            }
        }
    }

    /// <summary>Conecta o mestre e aceita o pedido de pareamento do IP dele, como alguém faria na IHM.</summary>
    private static async Task PairAsync(HttpClient http, string modbusHost, LoadPlant plant, CancellationToken cancellationToken)
    {
        // A conexão fica segurada sem resposta até o aceite (D38); este mestre só serve para gerar o pedido.
        using ModbusTcpMaster pending = await ConnectWithRetryAsync(modbusHost, plant.Summary.ModbusPort, plant.Plan.UnitId, cancellationToken);
        long start = Stopwatch.GetTimestamp();
        while (true)
        {
            ModbusInfoResponse info = await GetAsync<ModbusInfoResponse>(http, $"/api/plants/{plant.Summary.Id}/modbus", cancellationToken, plant.Visitor);
            if (info.AuthorizedMasters.Count > 0)
            {
                return;
            }

            if (info.PendingRequests.Count > 0)
            {
                using HttpResponseMessage accepted = await SendAsync(
                    http, HttpMethod.Post, $"/api/plants/{plant.Summary.Id}/modbus/pairing/{info.PendingRequests[0].Id}/accept", plant.Visitor, cancellationToken);
                accepted.EnsureSuccessStatusCode();
                return;
            }

            if (Stopwatch.GetElapsedTime(start) > PairingTimeout)
            {
                throw new InvalidOperationException($"Nenhum pedido de pareamento na planta {plant.Summary.Id} em {PairingTimeout.TotalSeconds:0} s.");
            }

            await Task.Delay(100, cancellationToken);
        }
    }

    private static async Task<ModbusTcpMaster> ConnectWithRetryAsync(string host, int port, byte unitId, CancellationToken cancellationToken)
    {
        for (int attempt = 1; ; attempt++)
        {
            try
            {
                return await ModbusTcpMaster.ConnectAsync(host, port, unitId, cancellationToken);
            }
            catch (Exception ex) when (attempt < ConnectAttempts && ex is System.Net.Sockets.SocketException or IOException)
            {
                await Task.Delay(TimeSpan.FromSeconds(attempt), cancellationToken);
            }
        }
    }

    /// <summary>Uma varredura a cada 100 ms: lê as medições e escreve os comandos e o heartbeat.</summary>
    private static async Task RunMasterAsync(string modbusHost, LoadPlant plant, CancellationToken stop)
    {
        MasterPlan plan = plant.Plan;
        LoadStats stats = plant.Stats;
        ModbusTcpMaster? master = null;
        ushort heartbeat = 0;
        long next = Stopwatch.GetTimestamp();
        try
        {
            while (!stop.IsCancellationRequested)
            {
                try
                {
                    master ??= await ModbusTcpMaster.ConnectAsync(modbusHost, plant.Summary.ModbusPort, plan.UnitId, stop);

                    long t0 = Stopwatch.GetTimestamp();
                    ushort[] measurements = await master.ReadInputRegistersAsync(plan.ReadAddress, plan.ReadCount, RequestTimeout, stop);
                    stats.Record(Stopwatch.GetElapsedTime(t0));

                    t0 = Stopwatch.GetTimestamp();
                    await master.WriteMultipleRegistersAsync(plan.CommandAddress, plan.Commands(measurements), RequestTimeout, stop);
                    stats.Record(Stopwatch.GetElapsedTime(t0));

                    if (plan.HeartbeatAddress is ushort heartbeatAddress)
                    {
                        t0 = Stopwatch.GetTimestamp();
                        await master.WriteMultipleRegistersAsync(heartbeatAddress, [++heartbeat], RequestTimeout, stop);
                        stats.Record(Stopwatch.GetElapsedTime(t0));
                    }

                    stats.Scans++;
                }
                catch (OperationCanceledException) when (stop.IsCancellationRequested)
                {
                    break;
                }
                catch (Exception ex) when (ex is TimeoutException or ModbusExceptionResponse or IOException or System.Net.Sockets.SocketException or InvalidDataException)
                {
                    stats.CountError(ex);
                    master?.Dispose();
                    master = null;
                }

                // Grade fixa de 100 ms; depois de um atraso, recomeça do agora, sem rajada.
                next += (long)(ScanPeriod.TotalSeconds * Stopwatch.Frequency);
                long now = Stopwatch.GetTimestamp();
                if (next < now)
                {
                    next = now;
                }

                try
                {
                    await Task.Delay(TimeSpan.FromSeconds((double)(next - now) / Stopwatch.Frequency), stop);
                }
                catch (OperationCanceledException)
                {
                    break;
                }
            }
        }
        finally
        {
            master?.Dispose();
        }
    }

    private static async Task<T> GetAsync<T>(HttpClient http, string path, CancellationToken cancellationToken, string? visitor = null)
    {
        using HttpResponseMessage response = await SendAsync(http, HttpMethod.Get, path, visitor, cancellationToken);
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<T>(cancellationToken) ?? throw new InvalidOperationException($"Resposta vazia de {path}.");
    }

    private static async Task<HttpResponseMessage> SendAsync(HttpClient http, HttpMethod method, string path, string? visitor, CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(method, path);
        if (visitor is not null)
        {
            request.Headers.Add("Cookie", visitor);
        }

        return await http.SendAsync(request, cancellationToken);
    }

    /// <summary>O cookie que dá acesso à planta recém-criada (<c>nome=valor</c>).</summary>
    private static string VisitorCookie(HttpResponseMessage created) =>
        created.Headers.TryGetValues("Set-Cookie", out IEnumerable<string>? cookies)
            && cookies.FirstOrDefault(c => c.StartsWith("instrumenta.visitor=", StringComparison.Ordinal)) is string cookie
                ? cookie.Split(';')[0]
                : throw new InvalidOperationException("O servidor não devolveu o cookie de visitante; use a mesma versão do simrun e do servidor.");

    private static double Percentile(double[] sorted, double fraction) =>
        sorted.Length == 0 ? 0 : sorted[Math.Clamp((int)Math.Ceiling(fraction * sorted.Length) - 1, 0, sorted.Length - 1)];

    private static void Print(NetworkLoadReport r, TextWriter stdout)
    {
        string Mark(bool ok) => ok ? "OK" : "FALHOU";
        stdout.WriteLine();
        stdout.WriteLine($"Servidor: {r.Server} ({r.Os}, {r.Architecture}, {r.ProcessorCount} processadores); Modbus em {r.ModbusHost}");
        stdout.WriteLine(string.Create(CultureInfo.InvariantCulture, $"Plantas: {r.Plants} de '{r.Scenario}'; duração: {r.WallSeconds:0.0} s; varreduras: {r.MasterScans}; requisições Modbus: {r.ModbusRequests}"));
        stdout.WriteLine(string.Create(CultureInfo.InvariantCulture, $"Resposta Modbus: p50 {r.ModbusP50Ms:0.0} ms, p99 {r.ModbusP99Ms:0.0} ms, máx. {r.ModbusMaxMs:0.0} ms"));
        stdout.WriteLine($"Erros: {r.Timeouts} sem resposta, {r.ExceptionResponses} exceções Modbus, {r.ConnectionErrors} de conexão");
        stdout.WriteLine(string.Create(CultureInfo.InvariantCulture, $"Atraso do passo (desde o início do serviço): p50 {r.Lateness.P50Ms:0.00} ms, p99 {r.Lateness.P99Ms:0.00} ms, máx. {r.Lateness.MaxMs:0.00} ms; ciclos descartados no ensaio: {r.DroppedCycles}"));
        stdout.WriteLine(string.Create(CultureInfo.InvariantCulture, $"CPU do servidor: {r.CpuOfOneCore * 100:0.0} % de um núcleo; memória do processo (máx.): {r.ProcessWorkingSetMb:0} MB; memória da VM em uso (máx.): {r.MachineMemoryUsedMb:0} de {r.MachineMemoryTotalMb:0} MB"));
        foreach (string warning in r.Warnings)
        {
            stdout.WriteLine($"Aviso: {warning}");
        }

        stdout.WriteLine();
        stdout.WriteLine(string.Create(CultureInfo.InvariantCulture, $"[{Mark(r.DriftMet)}] deriva máxima {r.MaxDrift * 100:0.0000} % (meta < {MaxDrift * 100:0.0} %)"));
        stdout.WriteLine(string.Create(CultureInfo.InvariantCulture, $"[{Mark(r.LatenessMet)}] atraso do passo p99 {r.Lateness.P99Ms:0.00} ms (meta < {MaxP99LatenessMs:0} ms)"));
        stdout.WriteLine($"[{Mark(r.NoErrors)}] erros de comunicação: {r.Timeouts + r.ExceptionResponses + r.ConnectionErrors} (meta: nenhum)");
    }

    private static bool TryParse(
        string[] args,
        [System.Diagnostics.CodeAnalysis.NotNullWhen(true)] out NetworkLoadSettings? settings,
        [System.Diagnostics.CodeAnalysis.NotNullWhen(true)] out Uri? server,
        out string? error)
    {
        settings = null;
        server = null;
        if (!CommandArgs.TryParse(args, ["--servidor", "--modbus", "--plantas", "--minutos", "--cenario", "--relatorio"], out CommandArgs? parsed, out error))
        {
            return false;
        }

        if (parsed.Positional.Count > 0)
        {
            error = $"Argumento a mais: '{parsed.Positional[0]}'.";
            return false;
        }

        if (parsed.Get("--servidor") is not string serverText
            || !Uri.TryCreate(serverText, UriKind.Absolute, out server)
            || (server.Scheme != Uri.UriSchemeHttps && server.Scheme != Uri.UriSchemeHttp))
        {
            error = "--servidor: informe o endereço do site, por exemplo https://instrumenta.chilecentral.cloudapp.azure.com.";
            return false;
        }

        int plants = 30;
        if (parsed.Get("--plantas") is string plantsText
            && (!int.TryParse(plantsText, NumberStyles.None, CultureInfo.InvariantCulture, out plants) || plants < 1))
        {
            error = "--plantas: informe um inteiro maior que zero.";
            return false;
        }

        string minutesText = parsed.Get("--minutos") ?? "30";
        if (!double.TryParse(minutesText, NumberStyles.Float, CultureInfo.InvariantCulture, out double minutes) || !double.IsFinite(minutes) || minutes <= 0.0)
        {
            error = "--minutos: informe um número maior que zero.";
            return false;
        }

        settings = new NetworkLoadSettings(
            parsed.Get("--modbus") ?? server.Host,
            plants,
            minutes,
            parsed.Get("--cenario") ?? "caldeira",
            parsed.Get("--relatorio"));
        return true;
    }

    private sealed record LoadPlant(PlantSummary Summary, MasterPlan Plan, string Visitor)
    {
        public LoadStats Stats { get; } = new();
    }

    /// <summary>Contagens de um mestre; cada mestre só escreve nas suas.</summary>
    private sealed class LoadStats
    {
        public List<double> LatenciesMs { get; } = [];

        public long Scans { get; set; }

        public long Requests => LatenciesMs.Count;

        public long Timeouts { get; private set; }

        public long ExceptionResponses { get; private set; }

        public long ConnectionErrors { get; private set; }

        public long Errors => Timeouts + ExceptionResponses + ConnectionErrors;

        public void Record(TimeSpan elapsed) => LatenciesMs.Add(elapsed.TotalMilliseconds);

        public void CountError(Exception ex)
        {
            switch (ex)
            {
                case TimeoutException:
                    Timeouts++;
                    break;
                case ModbusExceptionResponse:
                    ExceptionResponses++;
                    break;
                default:
                    ConnectionErrors++;
                    break;
            }
        }
    }
}

/// <summary>Opções de <c>simrun carga-rede</c>.</summary>
/// <param name="ModbusHost">Endereço para os mestres Modbus (padrão: o host do site).</param>
/// <param name="Plants">Plantas e mestres.</param>
/// <param name="Minutes">Duração, em minutos de relógio.</param>
/// <param name="ScenarioId">Cenário das plantas.</param>
/// <param name="ReportPath">Relatório JSON, se pedido.</param>
internal sealed record NetworkLoadSettings(string ModbusHost, int Plants, double Minutes, string ScenarioId = "caldeira", string? ReportPath = null);

/// <summary>
/// O que o mestre do ensaio lê e escreve numa planta, tirado do mapa de I/O dela: o bloco de medições analógicas, os
/// dois primeiros comandos analógicos (contíguos) e o heartbeat.
/// </summary>
internal sealed record MasterPlan(byte UnitId, ushort ReadAddress, ushort ReadCount, ushort CommandAddress, ushort? HeartbeatAddress)
{
    private const double Gain = 1.0;

    public static MasterPlan From(IoMapResponse map)
    {
        IoMapRow[] reads = [.. map.Rows.Where(r => r is { Area: ModbusAreas.InputRegister, Kind: MonitorPointKinds.Analog }).OrderBy(r => r.Address)];
        IoMapRow[] commands = [.. map.Rows.Where(r => r is { Area: ModbusAreas.HoldingRegister, Kind: MonitorPointKinds.Analog }).OrderBy(r => r.Address)];
        IoMapRow? heartbeat = map.Rows.FirstOrDefault(r => r.Kind == MonitorPointKinds.Heartbeat);
        if (map.Format != AnalogFormats.Counts27648 || reads.Length < 2 || commands.Length < 2 || commands[1].Address != commands[0].Address + 1)
        {
            throw new InvalidOperationException($"O ensaio precisa do formato 0–27648 e de duas medições e dois comandos analógicos contíguos no mapa de '{map.ScenarioId}'.");
        }

        int last = reads[^1].Address + reads[^1].Length;
        return new MasterPlan((byte)map.UnitId, (ushort)reads[0].Address, (ushort)(last - reads[0].Address), (ushort)commands[0].Address, heartbeat is null ? null : (ushort)heartbeat.Address);
    }

    /// <summary>Controle proporcional de <c>simrun carga</c>: nível em 50 % e pressão em 62,5 % da faixa.</summary>
    public ushort[] Commands(ushort[] measurements)
    {
        short level = unchecked((short)measurements[0]);
        short pressure = unchecked((short)measurements[1]);
        return [Command(22748 + (Gain * (13824 - level))), Command(13824 + (Gain * (17280 - pressure)))];
    }

    private static ushort Command(double counts) => unchecked((ushort)(short)Math.Clamp(Math.Round(counts), 0, 27648));
}

/// <summary>Relatório de <c>simrun carga-rede</c>, gravado em JSON.</summary>
internal sealed record NetworkLoadReport(
    DateTimeOffset StartedAt,
    string Server,
    string ModbusHost,
    string Os,
    string Architecture,
    int ProcessorCount,
    string Scenario,
    int Plants,
    double WallSeconds,
    long MasterScans,
    long ModbusRequests,
    long Timeouts,
    long ExceptionResponses,
    long ConnectionErrors,
    double ModbusP50Ms,
    double ModbusP99Ms,
    double ModbusMaxMs,
    double MaxDrift,
    DurationStats Lateness,
    long DroppedCycles,
    long Overruns,
    double CpuOfOneCore,
    double ProcessWorkingSetMb,
    double? MachineMemoryUsedMb,
    double? MachineMemoryTotalMb,
    IReadOnlyList<string> Warnings,
    bool DriftMet,
    bool LatenessMet,
    bool NoErrors)
{
    public bool AllMet => DriftMet && LatenessMet && NoErrors;
}
