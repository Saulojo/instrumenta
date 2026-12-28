using Instrumenta.IO;

namespace Instrumenta.Sessions;

/// <summary>Uma falha de instrumento injetada numa planta (D89).</summary>
/// <param name="Signal">Sinal do transmissor.</param>
/// <param name="Fault">Tipo da falha.</param>
/// <param name="Announced">Se quem opera a planta é avisado; senão, só quem a observa sabe.</param>
/// <param name="SinceUtc">Quando entrou.</param>
/// <param name="Author">Quem injetou.</param>
public sealed record PlantFault(string Signal, TransmitterFault Fault, bool Announced, DateTimeOffset SinceUtc, string? Author);
