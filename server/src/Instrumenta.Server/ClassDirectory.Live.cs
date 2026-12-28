using Instrumenta.Accounts.Data;
using Instrumenta.Contracts;
using Instrumenta.Core.Scenarios;
using Instrumenta.IO;
using Instrumenta.Modbus;
using Instrumenta.Sessions;
using Instrumenta.Sessions.Recording;
using Microsoft.EntityFrameworkCore;

namespace Instrumenta.Server;

/// <summary>O que o professor faz com uma atividade em andamento: injetar, encerrar, reiniciar, exportar e acompanhar.</summary>
internal sealed partial class ClassDirectory
{
    /// <summary>Maior duração de uma falha: um dia de tempo simulado.</summary>
    private const double MaxFaultSeconds = 24 * 3600;

    /// <summary>
    /// Põe ou tira uma falha, ou muda um distúrbio, numa planta ou em todas (D92). Fica guardado para as que não estão em
    /// execução, e uma ação substitui as anteriores que ela desfaz.
    /// </summary>
    public async Task<(InjectionResult? Result, string? Error)> InjectAsync(
        Guid classId, Guid activityId, Guid accountId, InjectionRequest request, CancellationToken cancellationToken)
    {
        InjectionResult? result = null;
        string? error = await OnActivityAsync(classId, activityId, accountId, async (database, activity, school) =>
        {
            if (SavedPlants.StatusOf(activity, time.GetUtcNow()) == ActivityStatuses.Closed)
            {
                return ApiErrorCodes.ActivityClosed;
            }

            if (!manager.Catalog.TryGet(activity.ScenarioId, out ScenarioEntry? scenario)
                || !IsValid(request, scenario)
                || (request.PlantId is Guid plantId && !await database.Plants.AnyAsync(p => p.Id == plantId && p.ActivityId == activityId, cancellationToken)))
            {
                return ApiErrorCodes.InvalidInjection;
            }

            var injection = new ActivityInjection
            {
                ActivityId = activityId,
                PlantId = request.PlantId,
                Signal = request.Signal,
                Fault = request.Fault,
                DurationSeconds = request.DurationSeconds,
                Announced = request.Announced,
                Input = request.Input,
                Value = request.Value,
                CreatedUtc = time.GetUtcNow(),
            };
            IQueryable<ActivityInjection> replaced = database.ActivityInjections.Where(i => i.ActivityId == activityId
                && (request.PlantId == null || i.PlantId == request.PlantId));
            replaced = request.Input is not null ? replaced.Where(i => i.Input == request.Input)
                : request.Signal is not null ? replaced.Where(i => i.Signal == request.Signal)
                : replaced.Where(i => i.Input == null);
            database.ActivityInjections.RemoveRange(await replaced.ToListAsync(cancellationToken));
            database.ActivityInjections.Add(injection);
            await database.SaveChangesAsync(cancellationToken);

            string teacher = await TeacherAsync(database, school, cancellationToken);
            int applied = plants.RunningInActivity(activityId)
                .Where(p => request.PlantId is null || p.Id == request.PlantId)
                .Count(p => SavedPlants.Apply(p, injection, teacher));
            int targets = request.PlantId is null ? await GroupsAsync(database, activity, cancellationToken) : 1;
            result = new InjectionResult(applied, Math.Max(0, targets - applied));
            return null;
        }, cancellationToken);
        return (result, error);
    }

    /// <summary>Encerra agora: as plantas hibernam, e os alunos não as abrem mais. Reabre quem mudar o fim.</summary>
    public Task<string?> CloseActivityAsync(Guid classId, Guid activityId, Guid accountId, CancellationToken cancellationToken) =>
        OnActivityAsync(classId, activityId, accountId, async (database, activity, _) =>
        {
            DateTimeOffset now = time.GetUtcNow();
            if (activity.OpensUtc >= now)
            {
                activity.OpensUtc = null;
            }

            if (activity.ClosesUtc is null || activity.ClosesUtc > now)
            {
                activity.ClosesUtc = now;
                await database.SaveChangesAsync(cancellationToken);
            }

            SetDeadline(activity);
            plants.EndExpired();
            return null;
        }, cancellationToken);

    /// <summary>
    /// Reinicia a atividade: todas as plantas voltam ao estado inicial, com a falha inicial e sem o que foi injetado depois.
    /// Os mestres, as configurações e os ensaios de cada uma continuam.
    /// </summary>
    public Task<string?> RestartActivityAsync(Guid classId, Guid activityId, Guid accountId, CancellationToken cancellationToken) =>
        OnActivityAsync(classId, activityId, accountId, async (database, activity, school) =>
        {
            string teacher = await TeacherAsync(database, school, cancellationToken);
            await database.ActivityInjections.Where(i => i.ActivityId == activityId).ExecuteDeleteAsync(cancellationToken);
            await plants.RestartActivityAsync(database, activityId, teacher, cancellationToken);
            if (activity.FaultSignal is null)
            {
                return null;
            }

            // A falha inicial vai como injeção: as hibernadas também a recebem, ao abrir.
            var injection = new ActivityInjection
            {
                ActivityId = activityId,
                Signal = activity.FaultSignal,
                Fault = activity.Fault,
                Announced = activity.FaultAnnounced,
                CreatedUtc = time.GetUtcNow(),
            };
            database.ActivityInjections.Add(injection);
            await database.SaveChangesAsync(cancellationToken);
            foreach (PlantInstance plant in plants.RunningInActivity(activityId))
            {
                SavedPlants.Apply(plant, injection, teacher);
            }

            return null;
        }, cancellationToken);

    /// <summary>Pasta das gravações de ensaio.</summary>
    public RecordingStore Recordings => manager.RecordingStore;

    /// <summary>Os arquivos do ZIP da turma (D93): nome dentro dele e na pasta das gravações.</summary>
    /// <param name="all">Todos os ensaios, numerados; falso para só o último de cada planta.</param>
    public async Task<(string? Name, IReadOnlyList<(string Entry, string FileName)> Files, string? Error)> TrialsAsync(
        Guid classId, Guid activityId, Guid accountId, bool all, CancellationToken cancellationToken)
    {
        string? name = null;
        var files = new List<(string Entry, string FileName)>();
        string? error = await OnActivityAsync(classId, activityId, accountId, async (database, activity, _) =>
        {
            name = TrialArchive.SafeName(activity.Name);
            files.AddRange(TrialArchive.Entries(await plants.ActivityTrialsAsync(database, activityId, cancellationToken), all));
            return null;
        }, cancellationToken);
        return (name, files, error);
    }

    /// <summary>Quem está em cada grupo da atividade, para o painel; nulo se a conta não é o professor dela.</summary>
    public async Task<LiveRoster?> RosterAsync(Guid classId, Guid activityId, Guid accountId, CancellationToken cancellationToken)
    {
        await using AsyncServiceScope scope = scopes.CreateAsyncScope();
        AccountsDbContext database = Database(scope);
        var found = await database.Activities.AsNoTracking()
            .Where(a => a.Id == activityId && a.ClassId == classId)
            .Join(database.Classes.Where(c => c.TeacherId == accountId), a => a.ClassId, c => c.Id, (a, c) => new { Activity = a, ClassName = c.Name })
            .SingleOrDefaultAsync(cancellationToken);
        if (found is null || !manager.Catalog.TryGet(found.Activity.ScenarioId, out ScenarioEntry? scenario))
        {
            return null;
        }

        var students = await database.ClassStudents
            .Where(s => s.ClassId == classId)
            .Join(database.Users, s => s.AccountId, a => a.Id, (s, a) => new { s.AccountId, a.DisplayName, s.TeamId })
            .ToListAsync(cancellationToken);
        var owned = await database.Plants
            .Where(p => p.ActivityId == activityId)
            .Select(p => new
            {
                p.Id,
                Key = p.TeamId ?? p.StudentId!.Value,
                p.LastActivityUtc,
                p.InjectionCursor,

                // O nome de um aluno que saiu da turma continua no painel, com a planta que ele deixou.
                Student = database.Users.Where(a => a.Id == p.StudentId).Select(a => a.DisplayName).FirstOrDefault(),
            })
            .ToListAsync(cancellationToken);
        List<ActivityInjection> injections = await database.ActivityInjections.AsNoTracking()
            .Where(i => i.ActivityId == activityId).ToListAsync(cancellationToken);
        List<(Guid Key, string Name, string[] Members)> groups;
        if (found.Activity.PerTeam)
        {
            List<ClassTeam> teams = await database.ClassTeams.AsNoTracking()
                .Where(t => t.ClassId == classId).OrderBy(t => t.Position).ToListAsync(cancellationToken);
            groups = [.. teams
                .Select(t => (t.Id, t.Name, students.Where(s => s.TeamId == t.Id).Select(s => s.DisplayName).Order(StringComparer.CurrentCultureIgnoreCase).ToArray()))
                .Where(t => t.Item3.Length > 0 || owned.Exists(p => p.Key == t.Id))];
        }
        else
        {
            groups = [.. students.Select(s => (s.AccountId, s.DisplayName))
                .Union(owned.Select(p => (p.Key, p.Student!)))
                .OrderBy(s => s.Item2, StringComparer.CurrentCultureIgnoreCase)
                .Select(s => (s.Item1, s.Item2, Array.Empty<string>()))];
        }

        return new LiveRoster(
            found.Activity,
            found.ClassName,
            scenario,
            [.. groups.Select(g =>
            {
                var plant = owned.Find(p => p.Key == g.Key);
                int waiting = plant is null
                    ? injections.Count(i => i.PlantId is null && IsPending(i))
                    : injections.Count(i => i.Sequence > plant.InjectionCursor && (i.PlantId is null || i.PlantId == plant.Id) && IsPending(i));
                return new LiveRosterGroup(g.Key, g.Name, g.Members, plant?.Id, plant?.LastActivityUtc, waiting);
            })]);

        // O que uma planta fechada ainda vai receber; retirar uma falha não é novidade para mostrar.
        static bool IsPending(ActivityInjection injection) => injection.Fault is not null || injection.Input is not null;
    }

    /// <summary>O painel agora.</summary>
    public ActivityLiveMessage Live(LiveRoster roster)
    {
        ScenarioDefinition definition = roster.Scenario.Definition;
        IReadOnlyList<AnalogPointDefinition> registers = definition.Io?.InputRegisters ?? [];
        IReadOnlyList<string> names = definition.Hmi?.Overview is { Count: > 0 } overview ? overview : [.. registers.Take(2).Select(r => r.Signal)];
        AnalogPointDefinition[] signals = [.. names.Select(n => registers.First(r => r.Signal == n))];
        return new ActivityLiveMessage(
            PlantSocketProtocol.Version,
            roster.ClassName,
            roster.Activity.Name,
            definition.Id,
            roster.Activity.PerTeam,
            SavedPlants.StatusOf(roster.Activity, time.GetUtcNow()),
            roster.Activity.ClosesUtc,
            [.. signals.Select(s => new LiveSignal(s.Signal, s.Unit, s.Lrv * s.UnitFactor, s.Urv * s.UnitFactor))],
            [.. roster.Groups.Select(g => Live(g, signals))]);
    }

    /// <summary>Se há uma planta da atividade em execução que a lista de grupos ainda não tem.</summary>
    public bool IsOutdated(LiveRoster roster) =>
        plants.RunningInActivity(roster.Activity.Id).Any(p => !roster.Groups.Any(g => g.PlantId == p.Id));

    private LiveGroup Live(LiveRosterGroup group, AnalogPointDefinition[] signals)
    {
        if (group.PlantId is not Guid id || !manager.TryGet(id, out PlantInstance? plant))
        {
            return new LiveGroup(
                group.Key, group.Name, group.Members, group.PlantId,
                group.PlantId is null ? LiveStatuses.NotOpened : PlantStatuses.Hibernated,
                [], [], [], [], group.Waiting, group.LastActivityUtc);
        }

        PlantState state = plant.GetState();
        IReadOnlyList<ForcedInput> forced = plant.Io.GetForced();
        return new LiveGroup(
            group.Key,
            group.Name,
            group.Members,
            id,
            SimulationApi.ToStatus(state.Status),
            [.. plant.Modbus.Connections.Where(c => c.Authorized).Select(c => ModbusTcpServer.Normalize(c.Remote.Address).ToString()).Distinct()],
            [.. plant.Alarms.Active.OrderBy(a => a.Priority).Select(a => new LiveAlarm(a.Signal, a.Priority))],
            [.. signals.Select(s => forced.FirstOrDefault(f => f.Area == ModbusArea.InputRegister && f.Signal == s.Signal)?.Value
                ?? state.Outputs.First(o => o.Name == s.Signal).Value * s.UnitFactor)],
            ContractMapping.Faults(plant, observer: true),
            Waiting: 0,
            plant.LastActivityUtc);
    }

    private static bool IsValid(InjectionRequest request, ScenarioEntry scenario)
    {
        if (request.Input is not null)
        {
            return request is { Signal: null, Fault: null, Value: double value }
                && double.IsFinite(value)
                && scenario.Definition.Hmi?.Disturbances.Any(d => d.Input == request.Input) == true;
        }

        if (request.Fault is null)
        {
            return request.Signal is null || IoMap.Transmitters(scenario.Definition).Contains(request.Signal);
        }

        return request.Signal is string signal
            && IsValid(new FaultSpec(signal, request.Fault, request.Announced), scenario)
            && request.DurationSeconds is null or (> 0 and <= MaxFaultSeconds);
    }

    /// <summary>Alunos ou equipes que têm, ou podem abrir, uma planta na atividade.</summary>
    private static async Task<int> GroupsAsync(AccountsDbContext database, ClassActivity activity, CancellationToken cancellationToken)
    {
        IQueryable<Guid> current = activity.PerTeam
            ? database.ClassStudents.Where(s => s.ClassId == activity.ClassId && s.TeamId != null).Select(s => s.TeamId!.Value)
            : database.ClassStudents.Where(s => s.ClassId == activity.ClassId).Select(s => s.AccountId);
        return await current
            .Union(database.Plants.Where(p => p.ActivityId == activity.Id).Select(p => p.TeamId ?? p.StudentId!.Value))
            .CountAsync(cancellationToken);
    }

    private static Task<string> TeacherAsync(AccountsDbContext database, SchoolClass school, CancellationToken cancellationToken) =>
        database.Users.Where(a => a.Id == school.TeacherId).Select(a => a.DisplayName).SingleAsync(cancellationToken);
}

/// <summary>Uma atividade e os grupos dela, lidos do banco para o painel.</summary>
internal sealed record LiveRoster(ClassActivity Activity, string ClassName, ScenarioEntry Scenario, IReadOnlyList<LiveRosterGroup> Groups);

/// <summary>Um aluno ou uma equipe, com a planta que tem na atividade.</summary>
internal sealed record LiveRosterGroup(
    Guid Key, string Name, IReadOnlyList<string> Members, Guid? PlantId, DateTimeOffset? LastActivityUtc, int Waiting);
