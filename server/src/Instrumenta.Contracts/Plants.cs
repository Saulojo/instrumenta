namespace Instrumenta.Contracts;

/// <summary>Cenário que o servidor pode rodar (<c>GET /api/scenarios</c>). Nomes de tela vêm dos arquivos de idioma.</summary>
/// <param name="Id">Identificador do cenário (ex.: <c>caldeira</c>).</param>
/// <param name="StepSeconds">Passo da simulação, em segundos.</param>
/// <param name="NoiseSeed">Semente padrão do ruído dos instrumentos.</param>
/// <param name="Inputs">Entradas externas da planta.</param>
/// <param name="Outputs">Saídas externas da planta.</param>
/// <param name="Io">Resumo do mapa Modbus (Etapa D2, cartão do cenário em T03); nulo se o cenário não tem mapa.</param>
public sealed record ScenarioSummary(
    string Id,
    double StepSeconds,
    ulong NoiseSeed,
    IReadOnlyList<string> Inputs,
    IReadOnlyList<string> Outputs,
    ScenarioIoSummary? Io);

/// <summary>
/// Quantos pontos o mapa Modbus de um cenário tem em cada área, contando os do watchdog (estado na entrada
/// discreta e heartbeat no holding register).
/// </summary>
/// <param name="Coils">Coils.</param>
/// <param name="DiscreteInputs">Entradas discretas.</param>
/// <param name="HoldingRegisters">Holding registers (sinais e heartbeat).</param>
/// <param name="InputRegisters">Input registers dos sinais analógicos.</param>
/// <param name="DiagnosticRegisters">Input registers do bloco de diagnóstico (2 por valor <c>float32</c>).</param>
public sealed record ScenarioIoSummary(
    int Coils,
    int DiscreteInputs,
    int HoldingRegisters,
    int InputRegisters,
    int DiagnosticRegisters);

/// <summary>Corpo de <c>POST /api/plants</c>.</summary>
/// <param name="ScenarioId">Cenário a rodar.</param>
/// <param name="NoiseSeed">Semente do ruído; nula para usar a do cenário.</param>
/// <param name="Record">Gravar o ensaio em CSV desde o primeiro passo.</param>
/// <param name="Format">
/// Formato analógico inicial (<see cref="AnalogFormats"/>); nulo para o padrão. Etapa D2: o diálogo de criar planta
/// (T04) deixa escolher a comunicação com o mestre já na criação.
/// </param>
/// <param name="UnitId">Unit ID inicial, de 1 a 255; nulo para o padrão (1).</param>
public sealed record PlantCreateRequest(
    string ScenarioId,
    ulong? NoiseSeed = null,
    bool Record = false,
    string? Format = null,
    int? UnitId = null);

/// <summary>Situação de uma planta: <c>running</c>, <c>paused</c>, <c>faulted</c> ou <c>ended</c>.</summary>
public static class PlantStatuses
{
    public const string Running = "running";
    public const string Paused = "paused";
    public const string Faulted = "faulted";
    public const string Ended = "ended";
}

/// <summary>Uma planta em execução (<c>GET /api/plants</c>).</summary>
/// <param name="Id">Identificador da planta.</param>
/// <param name="ScenarioId">Cenário.</param>
/// <param name="NoiseSeed">Semente do ruído.</param>
/// <param name="Status">Situação (<see cref="PlantStatuses"/>).</param>
/// <param name="CreatedUtc">Criação.</param>
/// <param name="LastActivityUtc">Última atividade; sem clientes, a planta expira um tempo depois dela.</param>
/// <param name="ClientCount">Clientes ligados à planta.</param>
/// <param name="Recording">Se o ensaio está sendo gravado.</param>
/// <param name="ModbusPort">Porta Modbus TCP da planta.</param>
public sealed record PlantSummary(
    Guid Id,
    string ScenarioId,
    ulong NoiseSeed,
    string Status,
    DateTimeOffset CreatedUtc,
    DateTimeOffset LastActivityUtc,
    int ClientCount,
    bool Recording,
    int ModbusPort);

/// <summary>Valor de um sinal externo da planta, em SI.</summary>
public sealed record SignalReading(string Name, double Value);

/// <summary>Quanto a planta acompanhou o relógio (RNF05).</summary>
/// <param name="LoopThread">Thread do laço que avança a planta.</param>
/// <param name="WallSeconds">Tempo de relógio desde o primeiro passo.</param>
/// <param name="SimulatedSeconds">Tempo simulado no mesmo instante.</param>
/// <param name="Drift">(relógio − simulado) / relógio.</param>
public sealed record RealTimeStats(int LoopThread, double WallSeconds, double SimulatedSeconds, double Drift);

/// <summary>Estado de uma planta (<c>GET /api/plants/{id}</c>).</summary>
/// <param name="Plant">Dados da planta.</param>
/// <param name="StepCount">Passos simulados.</param>
/// <param name="SimulatedSeconds">Tempo simulado.</param>
/// <param name="WatchdogTripped">Se o watchdog está disparado.</param>
/// <param name="FaultMessage">Mensagem técnica da falha, se a planta parou por erro.</param>
/// <param name="Inputs">Entradas externas, em SI.</param>
/// <param name="Outputs">Saídas externas, em SI.</param>
/// <param name="RealTime">Acompanhamento do relógio.</param>
public sealed record PlantStateResponse(
    PlantSummary Plant,
    long StepCount,
    double SimulatedSeconds,
    bool WatchdogTripped,
    string? FaultMessage,
    IReadOnlyList<SignalReading> Inputs,
    IReadOnlyList<SignalReading> Outputs,
    RealTimeStats RealTime);

/// <summary>Resumo de uma série de durações, em milissegundos.</summary>
public sealed record DurationStats(long Count, double MeanMs, double P50Ms, double P99Ms, double MaxMs);

/// <summary>Métricas do laço de tempo real (<c>GET /api/simulation/metrics</c>).</summary>
/// <param name="ThreadCount">Threads do laço.</param>
/// <param name="PlantCount">Plantas no laço.</param>
/// <param name="WaiterKind">Mecanismo de espera entre passos.</param>
/// <param name="Cycles">Ciclos executados.</param>
/// <param name="Steps">Passos de planta executados.</param>
/// <param name="LateCycles">Ciclos executados com atraso de um passo ou mais.</param>
/// <param name="DroppedCycles">Ciclos descartados por atraso além da recuperação.</param>
/// <param name="Overruns">Vezes em que o atraso passou da recuperação.</param>
/// <param name="StepLateness">Atraso do início de cada passo de planta.</param>
/// <param name="StepCost">Duração de cada passo de planta.</param>
public sealed record LoopMetricsResponse(
    int ThreadCount,
    int PlantCount,
    string WaiterKind,
    long Cycles,
    long Steps,
    long LateCycles,
    long DroppedCycles,
    long Overruns,
    DurationStats StepLateness,
    DurationStats StepCost);

/// <summary>
/// Processo do servidor e máquina em que ele roda (<c>GET /api/simulation/host</c>, Etapa 9A): o ensaio de carga
/// lê de fora da VM a CPU e a memória que ela gasta.
/// </summary>
/// <param name="Os">Sistema operacional.</param>
/// <param name="Architecture">Arquitetura do processo (ex.: <c>Arm64</c>, <c>X64</c>).</param>
/// <param name="ProcessorCount">Processadores lógicos que o processo enxerga.</param>
/// <param name="ProcessUptimeSeconds">Tempo desde o início do processo.</param>
/// <param name="ProcessCpuSeconds">CPU gasta pelo processo desde o início, somando todos os núcleos.</param>
/// <param name="ProcessWorkingSetBytes">Memória física do processo.</param>
/// <param name="MachineMemoryTotalBytes">Memória da máquina; nula se o sistema não informa.</param>
/// <param name="MachineMemoryAvailableBytes">Memória ainda disponível na máquina; nula se o sistema não informa.</param>
public sealed record HostMetricsResponse(
    string Os,
    string Architecture,
    int ProcessorCount,
    double ProcessUptimeSeconds,
    double ProcessCpuSeconds,
    long ProcessWorkingSetBytes,
    long? MachineMemoryTotalBytes,
    long? MachineMemoryAvailableBytes);

/// <summary>
/// Erro da API: só um código estável; a interface traduz o código pelos arquivos de idioma (RNF11).
/// </summary>
/// <param name="Code">Código do erro (<see cref="ApiErrorCodes"/>).</param>
public sealed record ApiError(string Code);

/// <summary>Códigos de <see cref="ApiError"/>.</summary>
public static class ApiErrorCodes
{
    public const string ScenarioNotFound = "scenario-not-found";
    public const string PlantNotFound = "plant-not-found";
    public const string InstanceLimitReached = "instance-limit-reached";
    public const string RecordingNotFound = "recording-not-found";
    public const string InvalidRequest = "invalid-request";
    public const string ModbusPortsExhausted = "modbus-ports-exhausted";
    public const string PairingRequestNotFound = "pairing-request-not-found";
    public const string MasterNotFound = "master-not-found";

    /// <summary>Formato ou Unit ID inválido ao criar a planta.</summary>
    public const string InvalidSettings = "invalid-settings";

    // Contas (Etapa 10).

    /// <summary>O banco das contas está fora do ar; as plantas de visitante seguem funcionando.</summary>
    public const string AccountsUnavailable = "accounts-unavailable";

    /// <summary>O servidor não tem envio de e-mail configurado: não há cadastro nem recuperação de senha.</summary>
    public const string EmailUnavailable = "email-unavailable";

    public const string NotSignedIn = "not-signed-in";
    public const string InvalidEmail = "invalid-email";
    public const string InvalidDisplayName = "invalid-display-name";
    public const string WeakPassword = "weak-password";

    /// <summary>Código de e-mail errado, vencido ou já usado.</summary>
    public const string InvalidCode = "invalid-code";

    public const string InvalidCredentials = "invalid-credentials";
    public const string EmailNotConfirmed = "email-not-confirmed";
    public const string TooManyAttempts = "too-many-attempts";
    public const string WrongPassword = "wrong-password";
    public const string WrongConfirmation = "wrong-confirmation";
    public const string ExternalLoginFailed = "external-login-failed";
    public const string ExternalEmailMissing = "external-email-missing";
    public const string ExternalEmailInUse = "external-email-in-use";
    public const string ExternalLoginInUse = "external-login-in-use";
    public const string LastLogin = "last-login";
}

/// <summary>Uma linha do mapa de I/O exportado (<c>GET /api/plants/{id}/io-map</c> e <c>io-map.csv</c>).</summary>
/// <param name="Area">Área (<see cref="ModbusAreas"/>).</param>
/// <param name="Address">Primeiro registrador, em base 0, no formato atual.</param>
/// <param name="ClassicAddress">O mesmo endereço na notação clássica.</param>
/// <param name="Length">Registradores ocupados (2 no <c>float32</c>).</param>
/// <param name="Signal">Sinal (<c>heartbeat</c> e <c>watchdog</c> para os do watchdog).</param>
/// <param name="Kind">O que o ponto representa (<see cref="MonitorPointKinds"/>).</param>
/// <param name="Access"><c>read</c> (o mestre lê) ou <c>write</c> (o mestre escreve).</param>
/// <param name="DataType"><c>bool</c>, <c>int16</c>, <c>uint16</c> ou <c>float32</c>.</param>
/// <param name="RawMin">Valor bruto que corresponde a 4 mA (início da faixa); nulo se não se aplica.</param>
/// <param name="RawMax">Valor bruto que corresponde a 20 mA (fim da faixa); nulo se não se aplica.</param>
/// <param name="Unit">Unidade de engenharia; vazia se não se aplica.</param>
/// <param name="Lrv">Início da faixa, em unidade de engenharia; nulo se não se aplica.</param>
/// <param name="Urv">Fim da faixa, em unidade de engenharia; nulo se não se aplica.</param>
public sealed record IoMapRow(
    string Area,
    int Address,
    int ClassicAddress,
    int Length,
    string Signal,
    string Kind,
    string Access,
    string DataType,
    int? RawMin,
    int? RawMax,
    string Unit,
    double? Lrv,
    double? Urv);

/// <summary>Mapa de I/O de uma planta, no formato e com as faixas atuais (<c>GET /api/plants/{id}/io-map</c>).</summary>
/// <param name="PlantId">Planta.</param>
/// <param name="ScenarioId">Cenário.</param>
/// <param name="Format">Formato analógico (<see cref="AnalogFormats"/>).</param>
/// <param name="WordOrder">Ordem das palavras do <c>float32</c> (<see cref="WordOrders"/>).</param>
/// <param name="UnitId">Unit ID.</param>
/// <param name="Port">Porta Modbus TCP.</param>
/// <param name="Rows">Linhas do mapa.</param>
public sealed record IoMapResponse(
    Guid PlantId,
    string ScenarioId,
    string Format,
    string WordOrder,
    int UnitId,
    int Port,
    IReadOnlyList<IoMapRow> Rows);
