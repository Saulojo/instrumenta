using System.Text.Json;
using System.Text.Json.Serialization;
using Instrumenta.Core.Scenarios;
using Instrumenta.IO;
using Instrumenta.Sessions.Modbus;

namespace Instrumenta.Sessions;

/// <summary>
/// Estado de uma planta em execução, para guardar ao hibernar e retomar depois (D14). Não leva os mestres
/// autorizados (ao reabrir, o pareamento é pedido de novo), o histórico da sessão (D47) nem o log.
/// </summary>
/// <param name="Version">Versão deste formato (<see cref="CurrentVersion"/>).</param>
/// <param name="ScenarioId">Cenário da planta.</param>
/// <param name="NoiseSeed">Semente do ruído, usada se a planta for reiniciada depois.</param>
/// <param name="Run">Número do reinício (D41).</param>
/// <param name="Paused">Se a planta estava pausada (D43).</param>
/// <param name="UnitId">Unit ID.</param>
/// <param name="MasterPolicy">Mestres permitidos (D42).</param>
/// <param name="StateHash">Hash do estado (<see cref="ScenarioPlant.StateHash"/>), em 16 dígitos hexadecimais.</param>
/// <param name="Io">Planta e imagem de I/O.</param>
/// <param name="Faults">Falhas injetadas (D89); nulo se não há.</param>
/// <param name="InjectionCursor">Última ação do professor que esta planta já recebeu (D92); 0 se nenhuma.</param>
public sealed record PlantSavedState(
    int Version,
    string ScenarioId,
    ulong NoiseSeed,
    int Run,
    bool Paused,
    byte UnitId,
    MasterPolicy MasterPolicy,
    string StateHash,
    PlantIoCheckpoint Io,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<PlantFault>? Faults = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] long InjectionCursor = 0)
{
    public const int CurrentVersion = 1;

    public string ToJson() => CheckpointJson.Serialize(this);

    /// <summary>O ponto de retomada de uma gravação (<c>#initial_state</c>), em JSON, como se nenhum transmissor falhasse.</summary>
    public static string WithoutFaults(string checkpointJson)
    {
        PlantIoCheckpoint checkpoint = CheckpointJson.Deserialize<PlantIoCheckpoint>(checkpointJson);
        return CheckpointJson.Serialize(checkpoint with { Faults = [.. checkpoint.Faults.Select(_ => TransmitterFault.None)], FaultStates = null });
    }

    /// <summary>
    /// O estado de uma planta hibernada reiniciada (D41): volta ao início do cenário e mantém os comandos, as
    /// configurações e os valores forçados. As falhas injetadas saem, porque quem reinicia assim é a atividade.
    /// </summary>
    /// <param name="scenario">Cenário da planta. Lança <see cref="CheckpointMismatchException"/> se o estado não servir para ele.</param>
    public PlantSavedState Restarted(ScenarioDefinition scenario)
    {
        ArgumentNullException.ThrowIfNull(scenario);
        var io = new PlantIo(ScenarioPlant.Create(scenario, noiseSeed: NoiseSeed));
        io.Restore(Io);
        foreach (PlantFault fault in Faults ?? [])
        {
            io.SetFault(io.Map.InputRegisters.First(p => p.Signal == fault.Signal).Address, TransmitterFault.None);
        }

        io.ReplacePlant(ScenarioPlant.Create(scenario, noiseSeed: NoiseSeed));
        PlantIoCheckpoint start = io.Capture();
        return this with
        {
            Run = Run + 1,
            Paused = false,
            StateHash = io.Plant.StateHash().ToString("x16", System.Globalization.CultureInfo.InvariantCulture),
            Io = start,
            Faults = null,
        };
    }

    /// <summary>Lê o texto de <see cref="ToJson"/>. Lança <see cref="CheckpointMismatchException"/> se não for válido.</summary>
    public static PlantSavedState FromJson(string json)
    {
        PlantSavedState state = CheckpointJson.Deserialize<PlantSavedState>(json);
        return state.Version == CurrentVersion
            ? state
            : throw new CheckpointMismatchException($"estado salvo na versão {state.Version}; esta versão do servidor lê a {CurrentVersion}.");
    }
}

/// <summary>
/// JSON dos pontos de retomada. Os <c>double</c> saem com os dígitos necessários para reler o mesmo valor, bit a
/// bit, incluindo −0. Guarde o texto como está: o tipo <c>jsonb</c> do PostgreSQL normaliza os números.
/// </summary>
internal static class CheckpointJson
{
    private static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web)
    {
        NumberHandling = JsonNumberHandling.AllowNamedFloatingPointLiterals,
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase, allowIntegerValues: false) },
        RespectNullableAnnotations = true,
        RespectRequiredConstructorParameters = true,
    };

    public static string Serialize<T>(T value) => JsonSerializer.Serialize(value, Options);

    public static T Deserialize<T>(string json)
    {
        try
        {
            return JsonSerializer.Deserialize<T>(json, Options) ?? throw new CheckpointMismatchException("estado salvo vazio.");
        }
        catch (JsonException ex)
        {
            throw new CheckpointMismatchException($"estado salvo ilegível: {ex.Message}");
        }
    }
}
