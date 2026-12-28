namespace Instrumenta.Contracts;

/// <summary>Turmas de quem pergunta (<c>GET /api/classes</c>, Etapa 12).</summary>
/// <param name="Teaching">Turmas que a conta criou.</param>
/// <param name="Learning">Turmas em que ela é aluna.</param>
public sealed record ClassesResponse(IReadOnlyList<ClassSummary> Teaching, IReadOnlyList<ClassSummary> Learning);

/// <summary>Uma turma na lista.</summary>
/// <param name="Id">Identificador.</param>
/// <param name="Name">Nome.</param>
/// <param name="Term">Período; vazio se não foi dado.</param>
/// <param name="TeacherName">Nome do professor.</param>
/// <param name="Students">Alunos.</param>
/// <param name="Activities">Atividades.</param>
/// <param name="Live">Plantas rodando agora; nulo para os alunos.</param>
public sealed record ClassSummary(Guid Id, string Name, string Term, string TeacherName, int Students, int Activities, ActivityLiveCounts? Live);

/// <summary>Contagem das plantas em execução.</summary>
/// <param name="Running">Plantas rodando ou pausadas.</param>
/// <param name="WithMaster">Com mestre conectado.</param>
/// <param name="WithAlarm">Com algum alarme ativo.</param>
public sealed record ActivityLiveCounts(int Running, int WithMaster, int WithAlarm);

/// <summary>
/// Uma turma (<c>GET /api/classes/{id}</c>). O aluno recebe só a própria equipe em <paramref name="Students"/> e
/// <paramref name="Teams"/>, e nunca o código (D94).
/// </summary>
/// <param name="Id">Identificador.</param>
/// <param name="Name">Nome.</param>
/// <param name="Term">Período; vazio se não foi dado.</param>
/// <param name="Teaching">Se quem pergunta é o professor.</param>
/// <param name="TeacherName">Nome do professor.</param>
/// <param name="Code">Código de entrada, com o traço; nulo para os alunos.</param>
/// <param name="Students">Alunos, em ordem de nome.</param>
/// <param name="Teams">Equipes, na ordem dada pelo professor.</param>
/// <param name="Activities">Atividades, a mais nova primeiro.</param>
/// <param name="MaxStudents">Máximo de alunos.</param>
public sealed record ClassDetails(
    Guid Id,
    string Name,
    string Term,
    bool Teaching,
    string TeacherName,
    string? Code,
    IReadOnlyList<ClassStudentInfo> Students,
    IReadOnlyList<ClassTeamInfo> Teams,
    IReadOnlyList<ActivityInfo> Activities,
    int MaxStudents);

/// <summary>Um aluno da turma.</summary>
/// <param name="AccountId">Conta, para remover ou pôr numa equipe.</param>
/// <param name="Name">Nome de exibição.</param>
/// <param name="TeamId">Equipe; nula se não está em nenhuma.</param>
/// <param name="JoinedUtc">Quando entrou.</param>
/// <param name="You">Se é quem pergunta.</param>
public sealed record ClassStudentInfo(Guid AccountId, string Name, Guid? TeamId, DateTimeOffset JoinedUtc, bool You);

/// <summary>Uma equipe.</summary>
/// <param name="Id">Identificador.</param>
/// <param name="Name">Nome.</param>
/// <param name="HasPlants">Se já tem planta em alguma atividade: então não pode ser desfeita.</param>
public sealed record ClassTeamInfo(Guid Id, string Name, bool HasPlants);

/// <summary>Situações de uma atividade, em <see cref="ActivityInfo.Status"/>.</summary>
public static class ActivityStatuses
{
    /// <summary>Ainda não começou.</summary>
    public const string Scheduled = "scheduled";
    public const string Open = "open";
    public const string Closed = "closed";
}

/// <summary>Uma atividade da turma.</summary>
/// <param name="Id">Identificador.</param>
/// <param name="Name">Nome.</param>
/// <param name="ScenarioId">Cenário.</param>
/// <param name="PerTeam">Uma planta por equipe; falso para uma por aluno.</param>
/// <param name="Format">Formato analógico inicial (<see cref="AnalogFormats"/>).</param>
/// <param name="WatchdogEnabled">Watchdog ligado no início.</param>
/// <param name="DiagnosticsEnabled">Bloco de diagnóstico publicado; desligado, o aluno não o religa (D90).</param>
/// <param name="InitialFault">Falha com que as plantas começam; sempre nula para os alunos.</param>
/// <param name="OpensUtc">Começo; nulo se já valia ao ser criada.</param>
/// <param name="ClosesUtc">Fim; nulo se não tem prazo.</param>
/// <param name="Status">Situação (<see cref="ActivityStatuses"/>).</param>
/// <param name="Groups">Alunos ou equipes que têm uma planta a receber.</param>
/// <param name="Plants">Plantas já abertas alguma vez.</param>
/// <param name="Live">Plantas rodando agora; nulo para os alunos.</param>
/// <param name="PlantId">Para o aluno, a planta dele ou da equipe; nula se ainda não foi aberta.</param>
public sealed record ActivityInfo(
    Guid Id,
    string Name,
    string ScenarioId,
    bool PerTeam,
    string Format,
    bool WatchdogEnabled,
    bool DiagnosticsEnabled,
    FaultSpec? InitialFault,
    DateTimeOffset? OpensUtc,
    DateTimeOffset? ClosesUtc,
    string Status,
    int Groups,
    int Plants,
    ActivityLiveCounts? Live,
    Guid? PlantId);

/// <summary>Uma falha de instrumento a injetar (D89).</summary>
/// <param name="Signal">Transmissor.</param>
/// <param name="Fault">Falha (<see cref="InstrumentFaults"/>).</param>
/// <param name="Announced">Se o aluno é avisado, com um alarme.</param>
public sealed record FaultSpec(string Signal, string Fault, bool Announced);

/// <summary>Corpo de <c>POST /api/classes</c> e <c>PUT /api/classes/{id}</c>.</summary>
public sealed record ClassRequest(string? Name, string? Term);

/// <summary>
/// Corpo de <c>POST</c> e <c>PUT</c> de uma atividade. Depois que alguma planta foi aberta, só mudam o nome e as datas.
/// </summary>
/// <param name="Name">Nome.</param>
/// <param name="ScenarioId">Cenário.</param>
/// <param name="PerTeam">Uma planta por equipe; falso para uma por aluno.</param>
/// <param name="Format">Formato analógico (<see cref="AnalogFormats"/>).</param>
/// <param name="WatchdogEnabled">Watchdog ligado no início.</param>
/// <param name="DiagnosticsEnabled">Bloco de diagnóstico publicado.</param>
/// <param name="InitialFault">Falha inicial; nula para nenhuma.</param>
/// <param name="OpensUtc">Começo; nulo para já.</param>
/// <param name="ClosesUtc">Fim; nulo para não ter prazo.</param>
public sealed record ActivityRequest(
    string? Name,
    string? ScenarioId,
    bool PerTeam,
    string? Format,
    bool WatchdogEnabled,
    bool DiagnosticsEnabled,
    FaultSpec? InitialFault,
    DateTimeOffset? OpensUtc,
    DateTimeOffset? ClosesUtc);

/// <summary>
/// Corpo de <c>PUT /api/classes/{id}/teams</c>: todas as equipes, na ordem da lista. As que não vierem são desfeitas, e
/// quem não estiver em nenhuma fica sem equipe.
/// </summary>
public sealed record TeamsRequest(IReadOnlyList<TeamAssignment>? Teams);

/// <summary>Uma equipe e quem está nela.</summary>
/// <param name="Id">Equipe que já existe; nula para criar.</param>
/// <param name="Name">Nome.</param>
/// <param name="Members">Contas dos alunos.</param>
public sealed record TeamAssignment(Guid? Id, string? Name, IReadOnlyList<Guid>? Members);

/// <summary>O que um código abriu (<c>POST /api/invites/redeem</c>): uma planta ou uma turma (D94).</summary>
/// <param name="Kind">Tipo (<see cref="RedeemedKinds"/>).</param>
/// <param name="Id">Planta ou turma.</param>
/// <param name="Name">Nome.</param>
public sealed record RedeemedCode(string Kind, Guid Id, string Name);

/// <summary>Tipos de <see cref="RedeemedCode"/>.</summary>
public static class RedeemedKinds
{
    public const string Plant = "plant";
    public const string Class = "class";
}

/// <summary>A atividade a que uma planta pertence, em <see cref="PlantSummary.Activity"/> (D87).</summary>
/// <param name="ClassId">Turma.</param>
/// <param name="ClassName">Nome da turma.</param>
/// <param name="ActivityId">Atividade.</param>
/// <param name="Group">Nome da equipe ou do aluno que recebeu a planta.</param>
/// <param name="TrialsLocked">Se o aluno ainda não pode baixar os ensaios (D90).</param>
public sealed record PlantActivityInfo(Guid ClassId, string ClassName, Guid ActivityId, string Group, bool TrialsLocked);

/// <summary>Uma turma em <see cref="AccountExport"/>.</summary>
/// <param name="Id">Identificador.</param>
/// <param name="Name">Nome.</param>
/// <param name="Teaching">Se a conta é o professor.</param>
/// <param name="Team">Equipe da conta, se tem.</param>
/// <param name="JoinedUtc">Quando criou a turma ou entrou nela.</param>
public sealed record ExportedClass(Guid Id, string Name, bool Teaching, string? Team, DateTimeOffset JoinedUtc);
