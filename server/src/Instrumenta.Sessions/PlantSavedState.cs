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
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<PlantFault>? Faults = null)
{
    public const int CurrentVersion = 1;

    public string ToJson() => CheckpointJson.Serialize(this);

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
