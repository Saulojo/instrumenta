namespace Instrumenta.IO;

/// <summary>Falha de um transmissor (D89): muda o que ele mede, e não o processo.</summary>
public enum TransmitterFault
{
    /// <summary>Sem falha: a corrente segue a medição.</summary>
    None,

    /// <summary>Sensor aberto: corrente de falha baixa da NAMUR NE 43, 3,6 mA.</summary>
    OpenSensor,

    /// <summary>Deriva: a medição se afasta do valor real, para cima, <see cref="PlantIo.DriftPerMinute"/> da faixa por minuto.</summary>
    Drift,

    /// <summary>Travamento: a medição fica no último valor.</summary>
    Stuck,

    /// <summary>Falha de eletrônica: corrente de falha alta da NAMUR NE 43, 21 mA.</summary>
    Electronics,
}

/// <summary>Andamento de uma falha, para retomar a planta de onde parou.</summary>
/// <param name="Steps">Passos com a falha em vigor.</param>
/// <param name="RemainingSteps">Passos que faltam para ela acabar sozinha; nulo se dura até ser retirada.</param>
/// <param name="HeldValue">Valor em que a medição travou, na unidade da planta; só vale no travamento.</param>
public sealed record TransmitterFaultState(long Steps, long? RemainingSteps, double HeldValue);

/// <summary>Uma falha em vigor.</summary>
/// <param name="Signal">Sinal do transmissor.</param>
/// <param name="Fault">Tipo da falha.</param>
/// <param name="RemainingSeconds">Tempo simulado que falta; nulo se dura até ser retirada.</param>
public sealed record ActiveTransmitterFault(string Signal, TransmitterFault Fault, double? RemainingSeconds);
