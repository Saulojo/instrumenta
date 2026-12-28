namespace Instrumenta.IO;

/// <summary>
/// Observa a fase de comandos de cada passo de um <see cref="PlantIo"/>: o que foi copiado da imagem e as
/// configurações em vigor, já com o watchdog avaliado e as entradas da planta atualizadas. Usado para gravar
/// ensaios (RF07).
/// </summary>
public interface ICommandLatchObserver
{
    /// <param name="stepIndex">Índice do passo que vai rodar com estes comandos (a partir de 0).</param>
    /// <param name="coils">Coils copiados da imagem; válidos só durante a chamada.</param>
    /// <param name="holdingRegisters">Holding registers copiados da imagem; válidos só durante a chamada.</param>
    /// <param name="settings">Configurações em vigor neste passo.</param>
    /// <param name="faults">Falha de cada sinal analógico neste passo, na ordem do mapa; válidas só durante a chamada.</param>
    void OnCommandsLatched(
        long stepIndex, ReadOnlySpan<bool> coils, ReadOnlySpan<ushort> holdingRegisters, IoSettings settings, ReadOnlySpan<TransmitterFault> faults);
}
