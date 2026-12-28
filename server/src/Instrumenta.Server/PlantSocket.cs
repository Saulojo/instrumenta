using System.Buffers;
using System.Diagnostics;
using System.Net;
using System.Net.WebSockets;
using System.Text.Json;
using Instrumenta.Contracts;
using Instrumenta.Core.Scenarios;
using Instrumenta.IO;
using Instrumenta.Modbus;
using Instrumenta.Sessions;
using Instrumenta.Sessions.Modbus;

namespace Instrumenta.Server;

/// <summary>Configuração do WebSocket da planta (seção <c>Simulation:Socket</c> do appsettings).</summary>
public sealed record PlantSocketOptions
{
    /// <summary>
    /// Endereço do servidor que a IHM mostra para o mestre Modbus conectar; vazio para usar o host da página.
    /// </summary>
    public string? PublicAddress { get; init; }

    /// <summary>Prazo para o cliente mandar o <see cref="HelloMessage"/> depois de abrir o WebSocket.</summary>
    public TimeSpan HelloTimeout { get; init; } = TimeSpan.FromSeconds(10);

    /// <summary>Intervalo dos pings do WebSocket, para notar conexões mortas.</summary>
    public TimeSpan KeepAliveInterval { get; init; } = TimeSpan.FromSeconds(5);

    /// <summary>
    /// Sem resposta a um ping por este tempo, a conexão é dada como morta: é o que tira da presença quem perdeu a rede
    /// sem fechar a página.
    /// </summary>
    public TimeSpan KeepAliveTimeout { get; init; } = TimeSpan.FromSeconds(10);
}

/// <summary>
/// WebSocket da planta (D05): <c>/api/plants/{id}/ws</c>. Fala o protocolo de <see cref="PlantSocketProtocol"/>.
/// </summary>
internal static class PlantSocketEndpoint
{
    public static void MapPlantSocket(this RouteGroupBuilder plants) => plants.Map("/{id:guid}/ws", HandleAsync);

    private static async Task HandleAsync(
        HttpContext context,
        Guid id,
        PlantDirectory directory,
        PlantSocketOptions options,
        ILogger<PlantSocketSession> logger,
        TimeProvider time)
    {
        if (!context.WebSockets.IsWebSocketRequest)
        {
            context.Response.StatusCode = StatusCodes.Status400BadRequest;
            return;
        }

        using WebSocket socket = await context.WebSockets.AcceptWebSocketAsync(
            new WebSocketAcceptContext { KeepAliveInterval = options.KeepAliveInterval, KeepAliveTimeout = options.KeepAliveTimeout });

        Caller caller = Caller.Of(context);
        var session = new PlantSocketSession(socket, id, cancel => directory.OpenPageAsync(caller, id, cancel), options, logger, caller, time);
        await session.RunAsync(context.RequestAborted);
    }
}

/// <summary>
/// Uma conexão da IHM com uma planta: confere a versão, manda o <see cref="WelcomeMessage"/>, repassa o estado da
/// planta a cada período e os eventos quando mudam, e executa os comandos do cliente.
/// </summary>
/// <remarks>
/// Duas tarefas por conexão: a que envia (acordada pelo laço da planta a cada estado publicado) e a que recebe.
/// Os envios passam por uma trava, porque o WebSocket aceita um envio por vez. Enquanto a conexão existe, ela
/// conta como cliente da planta, que então não expira.
/// <para>
/// A cada estado, a tarefa que envia confere o que mudou e manda só isso: Modbus, configurações e forçados
/// (comparando a mensagem serializada com a anterior), alarmes (pela versão), o log a cada
/// <see cref="LogEverySnapshots"/> estados e, se o cliente ligou o monitor, o monitor a cada
/// <see cref="MonitorPeriod"/> de relógio (D44). O monitor segue o relógio, e não a contagem de estados: num
/// servidor atrasado, o laço recupera passos em rajada e a fila de 1 posição descarta estados.
/// </para>
/// </remarks>
internal sealed partial class PlantSocketSession(
    WebSocket socket,
    Guid plantId,
    Func<CancellationToken, Task<PlantResult>> open,
    PlantSocketOptions options,
    ILogger<PlantSocketSession> logger,
    Caller caller,
    TimeProvider time)
{
    /// <summary>Maior mensagem aceita do cliente.</summary>
    public const int MaxClientMessageBytes = 4096;

    /// <summary>Intervalo do monitor: 10 Hz.</summary>
    public static readonly TimeSpan MonitorPeriod = TimeSpan.FromMilliseconds(100);

    /// <summary>Folga no intervalo do monitor, para o estado que chega um pouco antes dos 100 ms não ser pulado.</summary>
    private static readonly TimeSpan MonitorSlack = TimeSpan.FromMilliseconds(10);

    /// <summary>Eventos novos do log a cada 5 estados: 4 vezes por segundo, no máximo.</summary>
    public const int LogEverySnapshots = 5;

    private int _monitorEnabled;
    private int _monitorReset;
    private bool _observer;

    internal static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { AllowOutOfOrderMetadataProperties = true };

    /// <summary>Autor das ações desta conexão no log.</summary>
    private readonly string? _author = caller.Author;

    /// <summary>Quem está nesta página, para a presença: a conta, ou o visitante deste navegador.</summary>
    private readonly string _person = caller.AccountId is Guid account ? Caller.AccountKey(account) : caller.VisitorKey ?? "";

    private readonly SemaphoreSlim _sendLock = new(1, 1);
    private readonly Stopwatch _elapsed = Stopwatch.StartNew();
    private long _bytesSent;

    public async Task RunAsync(CancellationToken aborted)
    {
        HelloMessage? hello = await ReceiveHelloAsync(aborted);
        if (hello is null)
        {
            return;
        }

        if (hello.ProtocolVersion != PlantSocketProtocol.Version)
        {
            LogIncompatible(logger, plantId, hello.ProtocolVersion, PlantSocketProtocol.Version);
            await SendAsync(new IncompatibleMessage(PlantSocketProtocol.Version, hello.ProtocolVersion), aborted);
            await CloseAsync(WebSocketCloseStatus.PolicyViolation, "incompatible", aborted);
            await WaitForCloseAsync(aborted);
            return;
        }

        // Uma planta salva que estava hibernada é retomada aqui.
        PlantResult opened = await open(aborted);
        if (opened.Plant is not { } plant)
        {
            await SendFatalAsync(opened.Error!, aborted);
            return;
        }

        // O professor que observa não mantém a planta acordada (D91).
        _observer = !caller.CanUse(plant);
        using IDisposable? client = _observer ? null : plant.AttachClient();
        using IDisposable page = plant.Presence.Enter(_person, caller.Name, _observer);
        using PlantSubscription subscription = plant.Subscribe();
        using var stop = CancellationTokenSource.CreateLinkedTokenSource(aborted);
        LogOpened(logger, plantId);

        await SendAsync(Welcome(plant), stop.Token);
        await SendAsync(History(plant.History()), stop.Token);
        Task receiving = ReceiveCommandsAsync(plant, stop);
        try
        {
            await SendStatesAsync(plant, subscription, stop.Token);
            if (!stop.IsCancellationRequested && socket.State == WebSocketState.Open)
            {
                // A assinatura terminou: a planta foi encerrada.
                if (plant.EndReason == EndReason.Shutdown && plant.Saved)
                {
                    // O servidor vai reiniciar: a página tenta reconectar, e a planta salva volta de onde parou.
                    await CloseAsync(WebSocketCloseStatus.EndpointUnavailable, "restarting", stop.Token);
                }
                else
                {
                    await SendFatalAsync(
                        plant.EndReason != EndReason.TimeLimit ? SocketErrorCodes.PlantEnded
                            : plant.Activity is null ? SocketErrorCodes.VisitorTimeOver
                            : SocketErrorCodes.ActivityClosed,
                        stop.Token);
                }
            }
        }
        catch (Exception ex) when (ex is OperationCanceledException or WebSocketException or IOException)
        {
            // O cliente fechou ou caiu.
        }
        finally
        {
            await stop.CancelAsync();
            await receiving.ConfigureAwait(ConfigureAwaitOptions.SuppressThrowing);
            double seconds = _elapsed.Elapsed.TotalSeconds;
            LogClosed(logger, plantId, _bytesSent, seconds, seconds > 0 ? _bytesSent * 8 / 1000.0 / seconds : 0.0);
        }
    }

    private async Task<HelloMessage?> ReceiveHelloAsync(CancellationToken aborted)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(aborted);
        timeout.CancelAfter(options.HelloTimeout);
        ClientMessage? message;
        try
        {
            message = await ReceiveAsync(timeout.Token);
        }
        catch (Exception ex) when (ex is OperationCanceledException or WebSocketException or IOException)
        {
            if (!aborted.IsCancellationRequested && socket.State == WebSocketState.Open)
            {
                await SendFatalAsync(SocketErrorCodes.HelloExpected, aborted);
            }

            return null;
        }
        catch (JsonException)
        {
            await SendFatalAsync(SocketErrorCodes.HelloExpected, aborted);
            return null;
        }

        if (message is HelloMessage hello)
        {
            return hello;
        }

        if (socket.State == WebSocketState.Open)
        {
            await SendFatalAsync(SocketErrorCodes.HelloExpected, aborted);
        }

        return null;
    }

    private async Task SendStatesAsync(PlantInstance plant, PlantSubscription subscription, CancellationToken cancel)
    {
        long alarmsVersion = -1;
        byte[]? modbus = null;
        byte[]? settings = null;
        byte[]? forced = null;
        byte[]? conflicts = null;
        byte[]? faults = null;
        IReadOnlyList<PresentPerson>? present = null;
        long logSequence = -1;
        long count = 0;
        var monitor = new MonitorFeed(plant);
        var sinceMonitor = new Stopwatch();
        await foreach (PlantSnapshot snapshot in subscription.Reader.ReadAllAsync(cancel))
        {
            // A pessoa pode ter saído ou sido removida da planta com a página aberta (D82).
            if (!HasAccess(plant))
            {
                await SendFatalAsync(SocketErrorCodes.AccessRemoved, cancel);
                return;
            }

            count++;
            await SendAsync(State(snapshot), cancel);

            if (snapshot.Alarms.Version != alarmsVersion)
            {
                alarmsVersion = snapshot.Alarms.Version;
                await SendAsync(Alarms(snapshot.Alarms), cancel);
            }

            // Pedidos, conexões, configurações e forçados não passam pelo laço: confere a cada estado e manda só
            // quando muda.
            modbus = await SendIfChangedAsync(ContractMapping.ModbusStatus(plant.Modbus), modbus, cancel);
            settings = await SendIfChangedAsync(
                new SettingsMessage(ContractMapping.Settings(plant.Settings), PlantInstance.MaxWatchdogTimeoutSeconds, plant.Activity?.DiagnosticsLocked == true),
                settings,
                cancel);
            forced = await SendIfChangedAsync(ContractMapping.Forced(plant.Io.GetForced()), forced, cancel);

            faults = await SendIfChangedAsync(new FaultsMessage(ContractMapping.Faults(plant, _observer)), faults, cancel);
            conflicts = await SendIfChangedAsync(ContractMapping.Conflicts(plant), conflicts, cancel);
            if (plant.Presence.People is { } people && !ReferenceEquals(people, present))
            {
                present = people;
                await SendAsync(new PresenceMessage([.. people.Select(p => new PresentPersonInfo(Caller.AccountOf(p.Key), p.Name, p.Key == _person, p.Observing))]), cancel);
            }

            if (logSequence < 0)
            {
                IReadOnlyList<PlantEvent> all = plant.Events.All();
                logSequence = all.Count > 0 ? all[^1].Sequence : 0;
                await SendAsync(LogOf(all, reset: true), cancel);
            }
            else if (count % LogEverySnapshots == 0)
            {
                IReadOnlyList<PlantEvent> fresh = plant.Events.Since(logSequence);
                if (fresh.Count > 0)
                {
                    logSequence = fresh[^1].Sequence;
                    if (LogOf(fresh, reset: false) is { Entries.Count: > 0 } log)
                    {
                        await SendAsync(log, cancel);
                    }
                }
            }

            if (Volatile.Read(ref _monitorEnabled) != 0)
            {
                bool reset = Interlocked.Exchange(ref _monitorReset, 0) != 0;
                if (reset)
                {
                    monitor.Reset();
                }

                if (reset || !sinceMonitor.IsRunning || sinceMonitor.Elapsed >= MonitorPeriod - MonitorSlack)
                {
                    sinceMonitor.Restart();
                    (MonitorLayoutMessage? layout, MonitorMessage values) = monitor.Next();
                    if (layout is not null)
                    {
                        await SendAsync(layout, cancel);
                    }

                    await SendAsync(values, cancel);
                }
            }
        }
    }

    /// <summary>Manda a mensagem se ela mudou desde a última enviada; devolve a versão serializada atual.</summary>
    private async Task<byte[]> SendIfChangedAsync(ServerMessage message, byte[]? previous, CancellationToken cancel)
    {
        byte[] bytes = Serialize(message);
        if (previous is null || !bytes.AsSpan().SequenceEqual(previous))
        {
            await SendBytesAsync(bytes, cancel);
        }

        return bytes;
    }

    private async Task ReceiveCommandsAsync(PlantInstance plant, CancellationTokenSource stop)
    {
        try
        {
            while (!stop.IsCancellationRequested)
            {
                ClientMessage? message;
                try
                {
                    message = await ReceiveAsync(stop.Token);
                }
                catch (JsonException)
                {
                    await SendAsync(new SocketErrorMessage(SocketErrorCodes.InvalidMessage, Fatal: false), stop.Token);
                    continue;
                }

                if (message is null)
                {
                    break; // o cliente fechou
                }

                if (!HasAccess(plant))
                {
                    continue; // não executa; a tarefa que envia avisa e fecha
                }

                if (!_observer)
                {
                    plant.Touch();
                }

                string? error = _observer && message is not SubscribeMonitorCommand ? SocketErrorCodes.Observing : Execute(plant, message);
                if (error is not null)
                {
                    await SendAsync(new SocketErrorMessage(error, Fatal: false), stop.Token);
                }
            }
        }
        catch (Exception ex) when (ex is OperationCanceledException or WebSocketException or IOException)
        {
        }
        finally
        {
            await stop.CancelAsync();
        }
    }

    /// <summary>Quem observava e virou aluno (ou o contrário) reconecta com o outro papel.</summary>
    private bool HasAccess(PlantInstance plant) => _observer ? caller.CanObserve(plant) : caller.CanUse(plant);

    /// <summary>Eventos para esta conexão: uma falha sem aviso só aparece para quem observa (D89).</summary>
    private LogMessage LogOf(IReadOnlyList<PlantEvent> events, bool reset) =>
        new([.. events.Where(e => _observer || !e.Restricted).Select(ContractMapping.LogEntry)], reset);

    /// <summary>Executa um comando; devolve o código de erro, ou nulo se deu certo.</summary>
    private string? Execute(PlantInstance plant, ClientMessage message) => message switch
    {
        SetDisturbanceCommand c when plant.Scenario.Definition.Hmi?.Disturbances.Any(d => d.Input == c.Input) != true =>
            SocketErrorCodes.DisturbanceNotFound,
        SetDisturbanceCommand c => plant.SetDisturbance(c.Input, c.Value, _author) ? null : SocketErrorCodes.PlantNotRunning,
        RestartCommand => plant.Restart(_author) ? null : SocketErrorCodes.PlantNotRunning,
        AcceptPairingCommand c => plant.Modbus.Pairing.Accept(c.RequestId, _author) ? null : SocketErrorCodes.PairingRequestNotFound,
        RefusePairingCommand c => plant.Modbus.Pairing.Refuse(c.RequestId, _author) ? null : SocketErrorCodes.PairingRequestNotFound,
        RevokeMasterCommand c => IPAddress.TryParse(c.Address, out IPAddress? address) && plant.Modbus.Pairing.Revoke(address, _author)
            ? null
            : SocketErrorCodes.MasterNotFound,
        UpdateSettingsCommand c => UpdateSettings(plant, c),
        ForceInputCommand c => SettingText.TryParseArea(c.Area, out ModbusArea area) && plant.Force(area, c.Signal, c.Value, _author)
            ? null
            : SocketErrorCodes.InputNotFound,
        ReleaseInputCommand c => SettingText.TryParseArea(c.Area, out ModbusArea area) && plant.Release(area, c.Signal, _author)
            ? null
            : SocketErrorCodes.InputNotFound,
        PauseCommand => plant.Pause(_author) ? null : SocketErrorCodes.PlantNotRunning,
        ResumeCommand => plant.Resume(_author) ? null : SocketErrorCodes.PlantNotPaused,
        SubscribeMonitorCommand c => SubscribeMonitor(c.Enabled),
        _ => SocketErrorCodes.InvalidMessage,
    };

    private string? UpdateSettings(PlantInstance plant, UpdateSettingsCommand command)
    {
        if (ContractMapping.Update(command) is not { } update)
        {
            return SocketErrorCodes.InvalidSettings;
        }

        return plant.UpdateSettings(update, _author) switch
        {
            SettingsUpdateResult.Applied => null,
            SettingsUpdateResult.SeveralMastersAuthorized => SocketErrorCodes.SeveralMastersAuthorized,
            SettingsUpdateResult.PlantNotRunning => SocketErrorCodes.PlantNotRunning,
            SettingsUpdateResult.DiagnosticsLocked => SocketErrorCodes.DiagnosticsLocked,
            _ => SocketErrorCodes.InvalidSettings,
        };
    }

    /// <summary>Liga ou desliga o monitor desta conexão; ao ligar, as linhas e os valores vão no próximo estado.</summary>
    private string? SubscribeMonitor(bool enabled)
    {
        if (enabled)
        {
            Volatile.Write(ref _monitorReset, 1);
        }

        Volatile.Write(ref _monitorEnabled, enabled ? 1 : 0);
        return null;
    }

    /// <summary>Lê uma mensagem de texto inteira; nulo quando o cliente fecha. Lança <see cref="JsonException"/>.</summary>
    private async Task<ClientMessage?> ReceiveAsync(CancellationToken cancel)
    {
        byte[] buffer = ArrayPool<byte>.Shared.Rent(MaxClientMessageBytes);
        try
        {
            int length = 0;
            while (true)
            {
                if (length == MaxClientMessageBytes)
                {
                    await CloseAsync(WebSocketCloseStatus.MessageTooBig, "too-big", cancel);
                    return null;
                }

                ValueWebSocketReceiveResult result = await socket.ReceiveAsync(buffer.AsMemory(length, MaxClientMessageBytes - length), cancel);
                if (result.MessageType == WebSocketMessageType.Close)
                {
                    await CloseAsync(WebSocketCloseStatus.NormalClosure, null, cancel);
                    return null;
                }

                length += result.Count;
                if (result.EndOfMessage)
                {
                    break;
                }
            }

            return JsonSerializer.Deserialize<ClientMessage>(buffer.AsSpan(0, length), Json)
                ?? throw new JsonException("Mensagem nula.");
        }
        finally
        {
            ArrayPool<byte>.Shared.Return(buffer);
        }
    }

    private Task SendAsync(ServerMessage message, CancellationToken cancel) => SendBytesAsync(Serialize(message), cancel);

    private async Task SendBytesAsync(byte[] bytes, CancellationToken cancel)
    {
        await _sendLock.WaitAsync(cancel);
        try
        {
            await socket.SendAsync(bytes, WebSocketMessageType.Text, endOfMessage: true, cancel);
            _bytesSent += bytes.Length;
        }
        finally
        {
            _sendLock.Release();
        }
    }

    private async Task SendFatalAsync(string code, CancellationToken cancel)
    {
        try
        {
            await SendAsync(new SocketErrorMessage(code, Fatal: true), cancel);
            await CloseAsync(WebSocketCloseStatus.NormalClosure, code, cancel);
            await WaitForCloseAsync(cancel);
        }
        catch (Exception ex) when (ex is OperationCanceledException or WebSocketException or IOException or ObjectDisposedException)
        {
        }
    }

    /// <summary>
    /// Depois de mandar o fechamento, espera o do cliente (o aperto de mão do WebSocket), descartando o que
    /// chegar antes, por até 2 s. Sem isso, o cliente veria a conexão cair em vez de fechar.
    /// </summary>
    private async Task WaitForCloseAsync(CancellationToken cancel)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        timeout.CancelAfter(TimeSpan.FromSeconds(2));
        byte[] buffer = ArrayPool<byte>.Shared.Rent(MaxClientMessageBytes);
        try
        {
            while (socket.State == WebSocketState.CloseSent)
            {
                ValueWebSocketReceiveResult result = await socket.ReceiveAsync(buffer.AsMemory(), timeout.Token);
                if (result.MessageType == WebSocketMessageType.Close)
                {
                    break;
                }
            }
        }
        catch (Exception ex) when (ex is OperationCanceledException or WebSocketException or IOException or ObjectDisposedException)
        {
        }
        finally
        {
            ArrayPool<byte>.Shared.Return(buffer);
        }
    }

    private async Task CloseAsync(WebSocketCloseStatus status, string? description, CancellationToken cancel)
    {
        if (socket.State is WebSocketState.Open or WebSocketState.CloseReceived)
        {
            await _sendLock.WaitAsync(cancel);
            try
            {
                await socket.CloseOutputAsync(status, description, cancel);
            }
            finally
            {
                _sendLock.Release();
            }
        }
    }

    private static byte[] Serialize(ServerMessage message) => JsonSerializer.SerializeToUtf8Bytes(message, Json);

    private WelcomeMessage Welcome(PlantInstance plant)
    {
        ScenarioDefinition definition = plant.Scenario.Definition;
        IoMap map = plant.Io.Map;
        IReadOnlyList<DisturbanceDefinition> disturbances = definition.Hmi?.Disturbances ?? [];

        return new WelcomeMessage(
            PlantSocketProtocol.Version,
            ServerVersion.Current,
            SimulationApi.ToSummary(plant, caller),
            definition.StepSeconds,
            plant.PublishPeriodSeconds,
            string.IsNullOrWhiteSpace(options.PublicAddress) ? null : options.PublicAddress,
            [.. definition.Inputs.Select(i => InputInfo(i.Name, map, disturbances))],
            [.. definition.Outputs.Select(o => OutputInfo(o.Name, plant.Io))],
            [.. disturbances.Select(d => new DisturbanceInfo(d.Input, d.Min, d.Max, d.Unit, d.UnitFactor))],
            plant.AlarmSignals,
            plant.Activity is null && plant.ExpiresUtc is DateTimeOffset expires ? Math.Max(0, (expires - time.GetUtcNow()).TotalSeconds) : null,
            plant.PreviousPort,
            _observer);
    }

    private static SignalInfo InputInfo(string name, IoMap map, IReadOnlyList<DisturbanceDefinition> disturbances)
    {
        if (map.Coils.FirstOrDefault(p => p.Signal == name) is { } coil)
        {
            return new SignalInfo(name, SignalKinds.Digital, string.Empty, 1.0, null, null, Point(ModbusArea.Coil, coil.Address));
        }

        if (map.HoldingRegisters.FirstOrDefault(p => p.Signal == name) is { } holding)
        {
            return new SignalInfo(name, SignalKinds.Analog, holding.Unit, holding.UnitFactor, holding.Lrv, holding.Urv, Point(ModbusArea.HoldingRegister, holding.Address));
        }

        if (disturbances.FirstOrDefault(d => d.Input == name) is { } disturbance)
        {
            return new SignalInfo(name, SignalKinds.Analog, disturbance.Unit, disturbance.UnitFactor, disturbance.Min, disturbance.Max, null);
        }

        return new SignalInfo(name, SignalKinds.Analog, string.Empty, 1.0, null, null, null);
    }

    private static SignalInfo OutputInfo(string name, PlantIo io)
    {
        IoMap map = io.Map;
        if (map.DiscreteInputs.FirstOrDefault(p => p.Signal == name) is { } discrete)
        {
            return new SignalInfo(name, SignalKinds.Digital, string.Empty, 1.0, null, null, Point(ModbusArea.DiscreteInput, discrete.Address));
        }

        if (map.InputRegisters.FirstOrDefault(p => p.Signal == name) is { } register)
        {
            (double lrv, double urv) = io.GetRange(register.Address);
            return new SignalInfo(name, SignalKinds.Analog, register.Unit, register.UnitFactor, lrv, urv, Point(ModbusArea.InputRegister, register.Address));
        }

        int diagnostic = map.Diagnostics.ToList().FindIndex(d => d.Signal == name);
        if (diagnostic >= 0 && map.DiagnosticsAddress is int start)
        {
            DiagnosticPoint point = map.Diagnostics[diagnostic];
            return new SignalInfo(name, SignalKinds.Analog, point.Unit, point.UnitFactor, null, null, Point(ModbusArea.InputRegister, start + (2 * diagnostic)));
        }

        return new SignalInfo(name, SignalKinds.Analog, string.Empty, 1.0, null, null, null);
    }

    private static ModbusPointInfo Point(ModbusArea area, int address) => new(
        area switch
        {
            ModbusArea.Coil => ModbusAreas.Coil,
            ModbusArea.DiscreteInput => ModbusAreas.DiscreteInput,
            ModbusArea.HoldingRegister => ModbusAreas.HoldingRegister,
            _ => ModbusAreas.InputRegister,
        },
        address,
        ModbusAddress.Classic(area, address));

    private static StateMessage State(PlantSnapshot snapshot) => new(
        snapshot.StepCount,
        snapshot.SimulatedSeconds,
        snapshot.Run,
        SimulationApi.ToStatus(snapshot.Status),
        snapshot.WatchdogTripped,
        [.. snapshot.Inputs.Select(v => (float)v)],
        [.. snapshot.Outputs.Select(v => (float)v)]);

    private static HistoryMessage History(HistorySnapshot history) => new(
        history.Run,
        [.. history.Samples.Select(s => s.Time)],
        [.. history.Samples.Select(s => (IReadOnlyList<float>)s.Inputs)],
        [.. history.Samples.Select(s => (IReadOnlyList<float>)s.Outputs)]);

    private static AlarmsMessage Alarms(AlarmSet alarms) =>
        new([.. alarms.Active.Select(a => new ActiveAlarm(a.Signal, a.SinceSeconds, a.SinceUtc, a.Priority))]);

    [LoggerMessage(EventId = 2000, Level = LogLevel.Information, Message = "Planta {PlantId}: IHM conectada pelo WebSocket.")]
    private static partial void LogOpened(ILogger logger, Guid plantId);

    [LoggerMessage(EventId = 2001, Level = LogLevel.Information,
        Message = "Planta {PlantId}: WebSocket fechado; {BytesSent} bytes enviados em {Seconds:F1} s ({KbitPerSecond:F1} kbit/s).")]
    private static partial void LogClosed(ILogger logger, Guid plantId, long bytesSent, double seconds, double kbitPerSecond);

    [LoggerMessage(EventId = 2002, Level = LogLevel.Warning,
        Message = "Planta {PlantId}: cliente com protocolo {ClientVersion} recusado; o servidor fala o {ServerVersion}.")]
    private static partial void LogIncompatible(ILogger logger, Guid plantId, int clientVersion, int serverVersion);
}
