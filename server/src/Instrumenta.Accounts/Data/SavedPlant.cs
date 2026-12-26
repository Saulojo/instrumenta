namespace Instrumenta.Accounts.Data;

/// <summary>Planta salva de uma conta (D14): existe com ou sem a planta em execução.</summary>
public sealed class SavedPlant
{
    /// <summary>Tamanho máximo do nome.</summary>
    public const int MaxNameLength = 80;

    public Guid Id { get; init; }

    public Guid OwnerId { get; init; }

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

    /// <summary>Hash do estado gravado, o mesmo que está dentro de <see cref="State"/>.</summary>
    public string? StateHash { get; set; }

    public DateTimeOffset? StateUtc { get; set; }

    public List<SavedTrial> Trials { get; init; } = [];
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
