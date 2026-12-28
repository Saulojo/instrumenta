using System.Net.WebSockets;
using System.Text.Json;
using Instrumenta.Accounts;
using Instrumenta.Contracts;

namespace Instrumenta.Server;

/// <summary>
/// WebSocket do painel do professor (D97): manda a turma inteira a cada segundo. Os nomes e as plantas vêm do banco a cada
/// <see cref="RosterPeriod"/>, ou antes, se aparecer uma planta nova; os valores, das plantas em execução.
/// </summary>
internal static class ActivityLiveSocket
{
    public static readonly TimeSpan Period = TimeSpan.FromSeconds(1);

    private static readonly TimeSpan RosterPeriod = TimeSpan.FromSeconds(5);

    public static async Task HandleAsync(
        HttpContext context, Guid id, Guid activityId, ClassDirectory classes, PlantSocketOptions options, TimeProvider time)
    {
        if (!context.WebSockets.IsWebSocketRequest)
        {
            context.Response.StatusCode = StatusCodes.Status400BadRequest;
            return;
        }

        Guid account = AccountClaims.AccountId(context.User)!.Value;
        if (await classes.RosterAsync(id, activityId, account, context.RequestAborted) is not { } roster)
        {
            await SimulationApi.ToError(ApiErrorCodes.ActivityNotFound).ExecuteAsync(context);
            return;
        }

        using WebSocket socket = await context.WebSockets.AcceptWebSocketAsync(
            new WebSocketAcceptContext { KeepAliveInterval = options.KeepAliveInterval, KeepAliveTimeout = options.KeepAliveTimeout });
        using var stop = CancellationTokenSource.CreateLinkedTokenSource(context.RequestAborted);
        Task closed = WaitForCloseAsync(socket, stop);
        try
        {
            using var timer = new PeriodicTimer(Period);
            long read = time.GetTimestamp();
            do
            {
                if (time.GetElapsedTime(read) >= RosterPeriod || classes.IsOutdated(roster))
                {
                    if (await classes.RosterAsync(id, activityId, account, stop.Token) is not { } next)
                    {
                        await socket.CloseOutputAsync(WebSocketCloseStatus.NormalClosure, ApiErrorCodes.ActivityNotFound, stop.Token);
                        return; // excluída com o painel aberto
                    }

                    roster = next;
                    read = time.GetTimestamp();
                }

                byte[] message = JsonSerializer.SerializeToUtf8Bytes(classes.Live(roster), PlantSocketSession.Json);
                await socket.SendAsync(message, WebSocketMessageType.Text, endOfMessage: true, stop.Token);
            }
            while (await timer.WaitForNextTickAsync(stop.Token));
        }
        catch (Exception ex) when (ex is OperationCanceledException or WebSocketException or IOException)
        {
            // A página fechou ou caiu.
        }
        catch (Exception ex) when (AccountsServices.IsDatabaseUnavailable(ex))
        {
            // Sem o banco, fecha: a página tenta de novo.
            await socket.CloseOutputAsync(WebSocketCloseStatus.EndpointUnavailable, ApiErrorCodes.AccountsUnavailable, CancellationToken.None);
        }
        finally
        {
            await stop.CancelAsync();
            await closed.ConfigureAwait(ConfigureAwaitOptions.SuppressThrowing);
        }
    }

    /// <summary>O painel não manda nada: só espera a página fechar.</summary>
    private static async Task WaitForCloseAsync(WebSocket socket, CancellationTokenSource stop)
    {
        var buffer = new byte[256];
        try
        {
            while (socket.State is WebSocketState.Open or WebSocketState.CloseSent)
            {
                ValueWebSocketReceiveResult result = await socket.ReceiveAsync(buffer.AsMemory(), stop.Token);
                if (result.MessageType == WebSocketMessageType.Close)
                {
                    break;
                }
            }
        }
        catch (Exception ex) when (ex is OperationCanceledException or WebSocketException or IOException)
        {
        }

        await stop.CancelAsync();
    }
}
