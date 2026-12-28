namespace Instrumenta.Contracts;

/// <summary>
/// Painel do professor (T18): <c>/api/classes/{id}/activities/{activityId}/live</c>, um WebSocket em que só o servidor
/// fala. Manda esta mensagem ao abrir e a cada segundo, com a turma inteira (D97).
/// </summary>
/// <param name="ProtocolVersion">Versão de <see cref="PlantSocketProtocol.Version"/>; outra pede recarregar a página.</param>
/// <param name="ClassName">Nome da turma.</param>
/// <param name="ActivityName">Nome da atividade.</param>
/// <param name="ScenarioId">Cenário.</param>
/// <param name="PerTeam">Se os grupos são equipes; falso se são alunos.</param>
/// <param name="Status">Situação da atividade (<see cref="ActivityStatuses"/>).</param>
/// <param name="ClosesUtc">Fim; nulo se não tem prazo.</param>
/// <param name="Signals">Medições de cada grupo, na ordem de <see cref="LiveGroup.Values"/>.</param>
/// <param name="Groups">Alunos ou equipes, em ordem de nome ou na ordem do professor.</param>
public sealed record ActivityLiveMessage(
    int ProtocolVersion,
    string ClassName,
    string ActivityName,
    string ScenarioId,
    bool PerTeam,
    string Status,
    DateTimeOffset? ClosesUtc,
    IReadOnlyList<LiveSignal> Signals,
    IReadOnlyList<LiveGroup> Groups);

/// <summary>Uma medição do painel.</summary>
/// <param name="Name">Tag.</param>
/// <param name="Unit">Unidade de engenharia dos valores.</param>
/// <param name="Lrv">Início da faixa, na mesma unidade.</param>
/// <param name="Urv">Fim da faixa, na mesma unidade.</param>
public sealed record LiveSignal(string Name, string Unit, double Lrv, double Urv);

/// <summary>Situação das plantas do painel que não estão em execução, além das de <see cref="PlantStatuses"/>.</summary>
public static class LiveStatuses
{
    /// <summary>O aluno ou a equipe ainda não abriu a planta.</summary>
    public const string NotOpened = "not-opened";
}

/// <summary>Um aluno ou uma equipe no painel.</summary>
/// <param name="Key">Identificador estável do grupo: a conta ou a equipe.</param>
/// <param name="Name">Nome do aluno ou da equipe.</param>
/// <param name="Members">Nomes de quem está na equipe; vazio numa atividade por aluno.</param>
/// <param name="PlantId">Planta; nula se nunca foi aberta.</param>
/// <param name="Status">Situação: <see cref="PlantStatuses"/> ou <see cref="LiveStatuses.NotOpened"/>.</param>
/// <param name="Masters">IPs dos mestres conectados.</param>
/// <param name="Alarms">Alarmes ativos, o de maior prioridade primeiro.</param>
/// <param name="Values">Medições como o mestre as lê, em unidade de engenharia; vazia se a planta não está em execução.</param>
/// <param name="Faults">Falhas em vigor.</param>
/// <param name="Waiting">Ações do professor que a planta vai receber quando abrir (D92).</param>
/// <param name="LastActivityUtc">Última atividade; nula se nunca foi aberta.</param>
public sealed record LiveGroup(
    Guid Key,
    string Name,
    IReadOnlyList<string> Members,
    Guid? PlantId,
    string Status,
    IReadOnlyList<string> Masters,
    IReadOnlyList<LiveAlarm> Alarms,
    IReadOnlyList<double> Values,
    IReadOnlyList<InstrumentFaultInfo> Faults,
    int Waiting,
    DateTimeOffset? LastActivityUtc);

/// <summary>Um alarme ativo no painel.</summary>
/// <param name="Signal">Sinal, como em <see cref="ActiveAlarm"/>.</param>
/// <param name="Priority">Prioridade (D50).</param>
public sealed record LiveAlarm(string Signal, int Priority);

/// <summary>
/// Corpo de <c>POST /api/classes/{id}/activities/{activityId}/injections</c>: uma falha, a retirada de falhas ou um
/// distúrbio. As plantas que não estão em execução recebem quando abrirem (D92).
/// </summary>
/// <param name="PlantId">Planta; nula para todas as da atividade.</param>
/// <param name="Signal">Transmissor; nulo, sem <paramref name="Input"/>, para retirar todas as falhas.</param>
/// <param name="Fault">Falha (<see cref="InstrumentFaults"/>); nula para retirar.</param>
/// <param name="DurationSeconds">Duração em tempo simulado; nula para durar até ser retirada.</param>
/// <param name="Announced">Se o aluno é avisado, com um alarme.</param>
/// <param name="Input">Entrada do distúrbio; nula numa falha.</param>
/// <param name="Value">Valor do distúrbio, em SI.</param>
public sealed record InjectionRequest(
    Guid? PlantId, string? Signal, string? Fault, double? DurationSeconds, bool Announced, string? Input, double? Value);

/// <summary>Resposta de uma injeção.</summary>
/// <param name="Applied">Plantas que receberam agora.</param>
/// <param name="Waiting">Alunos ou equipes que vão receber quando abrirem a planta.</param>
public sealed record InjectionResult(int Applied, int Waiting);
