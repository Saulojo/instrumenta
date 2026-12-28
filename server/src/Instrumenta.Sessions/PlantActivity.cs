namespace Instrumenta.Sessions;

/// <summary>A atividade de turma a que uma planta pertence (D87).</summary>
/// <param name="ClassId">Turma.</param>
/// <param name="ClassName">Nome da turma.</param>
/// <param name="ActivityId">Atividade.</param>
/// <param name="Group">Nome da equipe ou do aluno que recebeu a planta.</param>
/// <param name="ObserverId">Professor, que observa sem comandar (D91).</param>
/// <param name="DiagnosticsLocked">Se quem opera não pode mudar o bloco de diagnóstico nem baixar o ensaio (D90).</param>
public sealed record PlantActivity(Guid ClassId, string ClassName, Guid ActivityId, string Group, string ObserverId, bool DiagnosticsLocked);
