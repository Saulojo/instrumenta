using System.Text.Json.Serialization;
using Instrumenta.Core.Scenarios;

namespace Instrumenta.IO;

/// <summary>
/// Ponto de retomada de uma planta com a sua imagem de I/O (<see cref="PlantIo.Capture"/>). As medições não
/// entram: são recalculadas do estado ao restaurar.
/// </summary>
/// <param name="Plant">Estado da planta.</param>
/// <param name="Coils">Coils, como o mestre os deixou.</param>
/// <param name="HoldingRegisters">Holding registers brutos, no formato de <paramref name="Settings"/>.</param>
/// <param name="Settings">Configurações em vigor.</param>
/// <param name="PendingSettings">Configurações pedidas que valeriam no passo seguinte; nulas se não havia.</param>
/// <param name="ForcedDiscreteInputs">Valor forçado de cada entrada discreta; nulo se livre.</param>
/// <param name="ForcedInputRegisters">Valor forçado de cada sinal analógico, em unidade de engenharia; nulo se livre.</param>
/// <param name="Lrv">Início da faixa de cada sinal analógico, na unidade da planta.</param>
/// <param name="Urv">Fim da faixa de cada sinal analógico, na unidade da planta.</param>
/// <param name="Faults">Falha de cada transmissor.</param>
/// <param name="LastHeartbeat">Último heartbeat visto pelo watchdog.</param>
/// <param name="StaleSteps">Passos seguidos sem mudança do heartbeat.</param>
/// <param name="WatchdogTripped">Se o watchdog estava disparado.</param>
/// <param name="FaultStates">
/// Andamento de cada falha; nulo se nenhum transmissor está em falha. Fica fora do JSON quando nulo: os estados e as
/// gravações de antes da Etapa 12 não têm o campo, e a reprodução deles precisa repetir o texto igual.
/// </param>
public sealed record PlantIoCheckpoint(
    PlantCheckpoint Plant,
    IReadOnlyList<bool> Coils,
    IReadOnlyList<ushort> HoldingRegisters,
    IoSettings Settings,
    IoSettings? PendingSettings,
    IReadOnlyList<bool?> ForcedDiscreteInputs,
    IReadOnlyList<double?> ForcedInputRegisters,
    IReadOnlyList<double> Lrv,
    IReadOnlyList<double> Urv,
    IReadOnlyList<TransmitterFault> Faults,
    ushort LastHeartbeat,
    int StaleSteps,
    bool WatchdogTripped,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<TransmitterFaultState?>? FaultStates = null);
