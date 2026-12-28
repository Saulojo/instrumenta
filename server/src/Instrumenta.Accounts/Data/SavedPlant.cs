namespace Instrumenta.Accounts.Data;

/// <summary>Planta salva de uma conta (D14): existe com ou sem a planta em execução.</summary>
public sealed class SavedPlant
{
    /// <summary>Tamanho máximo do nome.</summary>
    public const int MaxNameLength = 80;

    public Guid Id { get; init; }

    /// <summary>Quem criou; nulo numa planta de atividade, que é da atividade (D87).</summary>
    public Guid? OwnerId { get; init; }

    /// <summary>Atividade dona da planta; nula numa planta de uma conta.</summary>
    public Guid? ActivityId { get; init; }

    /// <summary>Aluno que recebeu a planta, numa atividade com uma planta por aluno.</summary>
    public Guid? StudentId { get; init; }

    /// <summary>Equipe que recebeu a planta, numa atividade com uma planta por equipe.</summary>
    public Guid? TeamId { get; init; }

    public required string Name { get; set; }

    public required string ScenarioId { get; init; }

    /// <summary>Semente do ruído (D22), para começar do início.</summary>
    public ulong NoiseSeed { get; init; }

    /// <summary>Se cada sessão grava o ensaio (RF07).</summary>
    public bool Record { get; init; }

    public DateTimeOffset CreatedUtc { get; init; }

    public DateTimeOffset LastActivityUtc { get; set; }

    /// <summary>Última porta Modbus, pedida de novo ao reabrir; nula se a planta nunca rodou.</summary>
    public int? ModbusPort { get; set; }

    /// <summary>
    /// Estado de onde continuar, em JSON; nulo para começar do início. É texto, e não <c>jsonb</c>: o PostgreSQL
    /// normalizaria os números, e o estado precisa voltar idêntico, bit a bit.
    /// </summary>
    public string? State { get; set; }

    /// <summary>Última ação do professor que o estado gravado já tem (<see cref="ActivityInjection.Sequence"/>, D92).</summary>
    public long InjectionCursor { get; set; }

    /// <summary>Hash do estado gravado, o mesmo que está dentro de <see cref="State"/>.</summary>
    public string? StateHash { get; set; }

    public DateTimeOffset? StateUtc { get; set; }

    public List<SavedTrial> Trials { get; init; } = [];

    /// <summary>Quem recebeu acesso (D46), sem contar o dono.</summary>
    public List<PlantMember> Members { get; init; } = [];
}

/// <summary>Uma conta com acesso a uma planta que outra pessoa criou (D46).</summary>
public sealed class PlantMember
{
    public Guid PlantId { get; init; }

    public Guid AccountId { get; init; }

    public DateTimeOffset JoinedUtc { get; init; }
}

/// <summary>
/// Um convite ainda válido para uma planta: por código ou para um e-mail. Usado (se for de 1 uso), aceito ou revogado,
/// deixa de existir; vencido, não vale mais e é apagado depois.
/// </summary>
public sealed class PlantInvite
{
    public Guid Id { get; init; }

    public Guid PlantId { get; init; }

    /// <summary>Quem convidou.</summary>
    public Guid CreatedById { get; init; }

    /// <summary>Código, sem o traço (D81); nulo num convite por e-mail.</summary>
    public string? Code { get; init; }

    /// <summary>E-mail convidado, normalizado como nas contas; nulo num convite por código.</summary>
    public string? NormalizedEmail { get; init; }

    /// <summary>E-mail convidado, como foi digitado.</summary>
    public string? Email { get; init; }

    public bool SingleUse { get; init; }

    public DateTimeOffset CreatedUtc { get; set; }

    /// <summary>Validade; nula para valer até ser revogado.</summary>
    public DateTimeOffset? ExpiresUtc { get; set; }
}

/// <summary>Um ensaio gravado (RF07) de uma planta salva; o CSV fica na pasta das gravações.</summary>
public sealed class SavedTrial
{
    public Guid Id { get; init; }

    public Guid PlantId { get; init; }

    /// <summary>Nome do arquivo na pasta das gravações.</summary>
    public required string FileName { get; init; }

    public DateTimeOffset StartedUtc { get; init; }

    /// <summary>Fim; nulo se ainda está gravando.</summary>
    public DateTimeOffset? EndedUtc { get; set; }

    public long FirstStep { get; init; }

    public long LastStep { get; set; }
}
