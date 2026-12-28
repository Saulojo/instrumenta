namespace Instrumenta.Core.Scenarios;

/// <summary>
/// Seção <c>hmi</c> do cenário (D39): o que a IHM web pode comandar e o que ela mostra como alarme. Os nomes de
/// tela vêm dos arquivos de idioma; aqui ficam só os sinais.
/// </summary>
/// <param name="Disturbances">Entradas externas que o operador muda pela IHM (cargas e distúrbios).</param>
/// <param name="Alarms">Saídas externas que viram alarme quando ativas (≥ 0,5).</param>
/// <param name="Overview">
/// Medições que o painel da turma mostra em cada planta (D97); vazia para as duas primeiras do mapa de I/O.
/// </param>
public sealed record HmiDefinition(
    IReadOnlyList<DisturbanceDefinition> Disturbances,
    IReadOnlyList<AlarmDefinition> Alarms,
    IReadOnlyList<string> Overview);

/// <summary>
/// Distúrbio comandado pela IHM: uma entrada externa que o mapa Modbus não comanda, limitada a
/// [<paramref name="Min"/>, <paramref name="Max"/>] na unidade da planta. A interface mostra o valor de engenharia
/// (valor × <paramref name="UnitFactor"/>, em <paramref name="Unit"/>), como no mapa de I/O (D29).
/// </summary>
public sealed record DisturbanceDefinition(string Input, double Min, double Max, string Unit, double UnitFactor);

/// <summary>
/// Alarme: a saída externa <paramref name="Signal"/> ativa (≥ 0,5) é uma condição anormal, com a prioridade
/// <paramref name="Priority"/> (D50): 1 é a mais alta, 3 a mais baixa. A IHM mostra a prioridade por cor, forma e
/// número.
/// </summary>
public sealed record AlarmDefinition(string Signal, int Priority);

/// <summary>Prioridades de alarme (D50, ISA-101): três níveis, do mais urgente (1) ao menos urgente (3).</summary>
public static class AlarmPriority
{
    /// <summary>Prioridade mais alta.</summary>
    public const int Highest = 1;

    /// <summary>Prioridade mais baixa.</summary>
    public const int Lowest = 3;

    /// <summary>Prioridade do alarme de watchdog disparado, que não vem do cenário: a planta foi ao estado seguro.</summary>
    public const int Watchdog = Highest;
}
