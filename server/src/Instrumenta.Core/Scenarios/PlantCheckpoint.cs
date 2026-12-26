namespace Instrumenta.Core.Scenarios;

/// <summary>
/// Tudo o que um componente guarda entre dois passos (<see cref="Components.Component.Capture"/>).
/// </summary>
/// <param name="Id">Identificador do componente no cenário.</param>
/// <param name="Type">Tipo do componente (nome da classe), para recusar um estado de outro tipo.</param>
/// <param name="States">Estados, na ordem de declaração.</param>
/// <param name="Inputs">Entradas do último passo.</param>
/// <param name="Outputs">Saídas do último passo: um laço de realimentação as lê no passo seguinte (D24).</param>
/// <param name="Memory">Memória interna que não é estado físico (o gerador de ruído do transmissor); nula se não houver.</param>
public sealed record ComponentCheckpoint(
    string Id,
    string Type,
    IReadOnlyList<double> States,
    IReadOnlyList<double> Inputs,
    IReadOnlyList<double> Outputs,
    IReadOnlyList<ulong>? Memory = null);

/// <summary>
/// Ponto de retomada de uma planta entre dois passos (D14): restaurado numa planta nova do mesmo cenário, os
/// passos seguintes são idênticos, bit a bit, aos da planta original, ruído dos instrumentos incluído.
/// </summary>
/// <param name="StepCount">Passos concluídos.</param>
/// <param name="Inputs">Entradas externas pedidas, na ordem do cenário (valem no passo seguinte).</param>
/// <param name="Components">Componentes, na ordem do cenário.</param>
public sealed record PlantCheckpoint(
    long StepCount,
    IReadOnlyList<double> Inputs,
    IReadOnlyList<ComponentCheckpoint> Components);

/// <summary>O ponto de retomada não serve para o cenário atual (outra versão dele ou dados corrompidos).</summary>
public sealed class CheckpointMismatchException(string message) : Exception(message);
