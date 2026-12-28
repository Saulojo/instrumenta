namespace Instrumenta.Accounts.Data;

/// <summary>Uma turma: quem a cria é o professor dela (Etapa 12).</summary>
public sealed class SchoolClass
{
    public const int MaxNameLength = 80;
    public const int MaxTermLength = 20;

    public Guid Id { get; init; }

    public Guid TeacherId { get; init; }

    public required string Name { get; set; }

    /// <summary>Período, em texto livre (ex.: 2026/2); pode ser vazio.</summary>
    public required string Term { get; set; }

    /// <summary>Código de entrada (D94), sem o traço, como os de planta (<see cref="InviteCodes"/>).</summary>
    public required string Code { get; set; }

    public DateTimeOffset CreatedUtc { get; init; }
}

/// <summary>Um aluno numa turma.</summary>
public sealed class ClassStudent
{
    public Guid ClassId { get; init; }

    public Guid AccountId { get; init; }

    public DateTimeOffset JoinedUtc { get; init; }

    /// <summary>Equipe (D88); nula se o professor ainda não o pôs em nenhuma.</summary>
    public Guid? TeamId { get; set; }
}

/// <summary>Uma equipe da turma, montada pelo professor (D88).</summary>
public sealed class ClassTeam
{
    public const int MaxNameLength = 40;

    public Guid Id { get; init; }

    public Guid ClassId { get; init; }

    public required string Name { get; set; }

    /// <summary>Ordem na lista.</summary>
    public int Position { get; set; }
}

/// <summary>Uma atividade: cenário e configuração inicial das plantas que os alunos ou as equipes recebem.</summary>
public sealed class ClassActivity
{
    public const int MaxNameLength = 80;

    public Guid Id { get; init; }

    public Guid ClassId { get; init; }

    public required string Name { get; set; }

    public required string ScenarioId { get; set; }

    /// <summary>Uma planta por equipe; falso para uma por aluno.</summary>
    public bool PerTeam { get; set; }

    /// <summary>Formato analógico, no texto do contrato (<c>counts27648</c>…).</summary>
    public required string Format { get; set; }

    public bool WatchdogEnabled { get; set; }

    /// <summary>Bloco de diagnóstico publicado. Desligado, o aluno não o religa nem baixa ensaios até o fim (D90).</summary>
    public bool DiagnosticsEnabled { get; set; }

    /// <summary>Transmissor da falha inicial; nulo se as plantas começam sem falha.</summary>
    public string? FaultSignal { get; set; }

    /// <summary>Falha inicial, no texto do contrato (<c>openSensor</c>…).</summary>
    public string? Fault { get; set; }

    public bool FaultAnnounced { get; set; }

    /// <summary>Quando os alunos passam a abrir as plantas; nulo para já.</summary>
    public DateTimeOffset? OpensUtc { get; set; }

    /// <summary>Quando a atividade encerra; nulo se só o professor a encerra.</summary>
    public DateTimeOffset? ClosesUtc { get; set; }

    public DateTimeOffset CreatedUtc { get; init; }
}

/// <summary>
/// Uma ação do professor sobre as plantas de uma atividade: pôr ou tirar uma falha, ou mudar um distúrbio (D92). Cada
/// planta aplica em ordem as que ainda não viu, então as que estavam hibernadas ou nunca foram abertas também recebem.
/// </summary>
public sealed class ActivityInjection
{
    public long Sequence { get; init; }

    public Guid ActivityId { get; init; }

    /// <summary>Planta; nula para todas as da atividade, inclusive as que ainda vão ser criadas.</summary>
    public Guid? PlantId { get; init; }

    /// <summary>Transmissor da falha; nulo para tirar todas as falhas ou num distúrbio.</summary>
    public string? Signal { get; init; }

    /// <summary>Falha, no texto do contrato; nula para tirar.</summary>
    public string? Fault { get; init; }

    public double? DurationSeconds { get; init; }

    public bool Announced { get; init; }

    /// <summary>Entrada do distúrbio; nula numa falha.</summary>
    public string? Input { get; init; }

    /// <summary>Valor do distúrbio, na unidade da planta.</summary>
    public double? Value { get; init; }

    public DateTimeOffset CreatedUtc { get; init; }
}
