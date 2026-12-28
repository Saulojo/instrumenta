using Instrumenta.Accounts.Data;
using Instrumenta.Contracts;
using Instrumenta.Core.Scenarios;
using Instrumenta.IO;
using Instrumenta.Sessions;
using Microsoft.EntityFrameworkCore;

namespace Instrumenta.Server;

/// <summary>
/// Plantas das atividades de turma (D87): quem as usa, quando abrem, a configuração inicial e as ações do professor que
/// cada uma ainda não recebeu (D92).
/// </summary>
/// <remarks>
/// Tudo o que muda uma turma, inclusive abrir uma planta dela, passa pela trava da turma. Por isso uma injeção em todas
/// não se perde numa planta que está abrindo: ou a planta já está na lista das que rodam, ou ainda vai ler a injeção.
/// </remarks>
internal sealed partial class SavedPlants
{
    private readonly SemaphoreSlim[] _classLocks = CreateLocks();

    /// <summary>O que uma planta de atividade precisa para abrir.</summary>
    private sealed record ActivityContext(
        ClassActivity Activity, PlantActivity Info, string TeacherName, IReadOnlyList<string> Participants, IReadOnlyList<ActivityInjection> Injections);

    /// <summary>Trava da turma. Quem precisar também da conta ou da planta pega antes a da conta, depois a da planta.</summary>
    internal Task<IDisposable> LockClassAsync(Guid classId, CancellationToken cancellationToken) => LockAsync(_classLocks, classId, cancellationToken);

    /// <summary>
    /// A planta do aluno ou da equipe numa atividade, já em execução; criada na primeira vez. Devolve o código do erro se
    /// ele não é aluno da turma, não tem equipe ou a atividade não está aberta.
    /// </summary>
    public async Task<PlantResult> OpenActivityAsync(Guid classId, Guid activityId, Guid accountId, string? author, CancellationToken cancellationToken)
    {
        Guid plantId;
        using (await LockAsync(_accountLocks, accountId, cancellationToken))
        using (await LockClassAsync(classId, cancellationToken))
        {
            await using AsyncServiceScope scope = _scopes.CreateAsyncScope();
            AccountsDbContext database = Database(scope);
            ClassStudent? student = await database.ClassStudents.AsNoTracking()
                .SingleOrDefaultAsync(s => s.ClassId == classId && s.AccountId == accountId, cancellationToken);
            ClassActivity? activity = student is null
                ? null
                : await database.Activities.AsNoTracking().SingleOrDefaultAsync(a => a.Id == activityId && a.ClassId == classId, cancellationToken);
            if (activity is null)
            {
                return ApiErrorCodes.ActivityNotFound;
            }

            if (CheckOpen(activity) is string closed)
            {
                return closed;
            }

            if (activity.PerTeam && student!.TeamId is null)
            {
                return ApiErrorCodes.NoTeam;
            }

            Guid? team = activity.PerTeam ? student!.TeamId : null;
            Guid? owner = activity.PerTeam ? null : accountId;
            Guid? existing = await database.Plants
                .Where(p => p.ActivityId == activityId && (activity.PerTeam ? p.TeamId == team : p.StudentId == owner))
                .Select(p => (Guid?)p.Id)
                .SingleOrDefaultAsync(cancellationToken);
            if (existing is null)
            {
                if (!_manager.Catalog.TryGet(activity.ScenarioId, out ScenarioEntry? scenario))
                {
                    return ApiErrorCodes.ScenarioNotFound;
                }

                DateTimeOffset now = _time.GetUtcNow();
                var row = new SavedPlant
                {
                    Id = Guid.NewGuid(),
                    ActivityId = activityId,
                    StudentId = owner,
                    TeamId = team,
                    Name = activity.Name,
                    ScenarioId = scenario.Id,
                    NoiseSeed = scenario.Definition.NoiseSeed,
                    Record = true, // o professor exporta os ensaios da turma (D93)
                    CreatedUtc = now,
                    LastActivityUtc = now,
                };
                database.Plants.Add(row);
                if (!await TrySaveNewAsync(database, cancellationToken))
                {
                    return ApiErrorCodes.ActivityNotFound;
                }

                existing = row.Id;
            }

            plantId = existing.Value;
        }

        return await OpenAsync(plantId, accountId, fromStart: false, author, cancellationToken);
    }

    /// <summary>Código do erro se os alunos não podem abrir plantas da atividade agora.</summary>
    internal string? CheckOpen(ClassActivity activity) => StatusOf(activity, _time.GetUtcNow()) switch
    {
        ActivityStatuses.Scheduled => ApiErrorCodes.ActivityScheduled,
        ActivityStatuses.Closed => ApiErrorCodes.ActivityClosed,
        _ => null,
    };

    internal static string StatusOf(ClassActivity activity, DateTimeOffset now) =>
        activity.ClosesUtc <= now ? ActivityStatuses.Closed
        : activity.OpensUtc > now ? ActivityStatuses.Scheduled
        : ActivityStatuses.Open;

    /// <summary>Plantas em execução de uma turma.</summary>
    internal IEnumerable<PlantInstance> RunningInClass(Guid classId) => _manager.List().Where(p => p.Activity?.ClassId == classId);

    /// <summary>Plantas em execução de uma atividade.</summary>
    internal IEnumerable<PlantInstance> RunningInActivity(Guid activityId) => _manager.List().Where(p => p.Activity?.ActivityId == activityId);

    /// <summary>Acerta quem usa as plantas em execução da turma, depois de mudar alunos ou equipes. Com a trava da turma.</summary>
    internal async Task SyncParticipantsAsync(AccountsDbContext database, Guid classId, CancellationToken cancellationToken)
    {
        foreach (PlantInstance plant in RunningInClass(classId))
        {
            HashSet<string> expected = [.. await ParticipantsAsync(database, classId, plant.Id, cancellationToken)];
            foreach (string left in plant.Participants.Where(p => !expected.Contains(p)))
            {
                plant.RemoveParticipant(left);
            }

            foreach (string joined in expected)
            {
                plant.AddParticipant(joined);
            }
        }
    }

    /// <summary>Aplica numa planta uma ação do professor; falso se ela já não está em execução. Com a trava da turma.</summary>
    internal static bool Apply(PlantInstance plant, ActivityInjection injection, string teacher)
    {
        if (plant.Status is not (InstanceStatus.Running or InstanceStatus.Paused))
        {
            return false;
        }

        if (injection.Input is string input)
        {
            plant.SetDisturbance(input, injection.Value!.Value, teacher);
        }
        else if (injection.Signal is not string signal)
        {
            foreach (PlantFault fault in plant.Faults)
            {
                plant.RemoveFault(fault.Signal, teacher);
            }
        }
        else if (injection.Fault is null)
        {
            plant.RemoveFault(signal, teacher);
        }
        else if (SettingText.TryParse(injection.Fault, out TransmitterFault fault))
        {
            plant.InjectFault(signal, fault, injection.DurationSeconds, injection.Announced, teacher);
        }

        // Se a planta encerrou no meio, o estado final dela ficou sem esta marca, e a ação é refeita ao reabrir.
        plant.InjectionCursor = injection.Sequence;
        return plant.Status is InstanceStatus.Running or InstanceStatus.Paused;
    }

    /// <summary>Configuração inicial, numa planta que começa agora, e as ações do professor que ela ainda não viu.</summary>
    private static void Prepare(PlantInstance plant, ActivityContext context, bool fresh)
    {
        if (fresh)
        {
            Configure(plant, context.Activity);
            InjectInitialFault(plant, context.Activity, context.TeacherName);
        }
        else if (plant.Settings.Io.DiagnosticsEnabled && !context.Activity.DiagnosticsEnabled)
        {
            plant.UpdateSettings(new PlantSettingsUpdate(DiagnosticsEnabled: false), byActivity: true);
        }

        foreach (ActivityInjection injection in context.Injections.Where(i => i.Sequence > plant.InjectionCursor))
        {
            Apply(plant, injection, context.TeacherName);
        }
    }

    private static void Configure(PlantInstance plant, ClassActivity activity)
    {
        SettingText.TryParse(activity.Format, out AnalogFormat format);
        plant.UpdateSettings(
            new PlantSettingsUpdate(Format: format, WatchdogEnabled: activity.WatchdogEnabled, DiagnosticsEnabled: activity.DiagnosticsEnabled),
            byActivity: true);
    }

    internal static void InjectInitialFault(PlantInstance plant, ClassActivity activity, string teacher)
    {
        if (activity.FaultSignal is string signal && SettingText.TryParse(activity.Fault, out TransmitterFault fault))
        {
            plant.InjectFault(signal, fault, null, activity.FaultAnnounced, teacher);
        }
    }

    /// <summary>Turma da planta, se ela é de uma atividade e a conta a usa.</summary>
    private async Task<Guid?> ClassOfAsync(Guid id, Guid accountId, CancellationToken cancellationToken)
    {
        await using AsyncServiceScope scope = _scopes.CreateAsyncScope();
        AccountsDbContext database = Database(scope);
        return await Usable(database, accountId)
            .Where(p => p.Id == id)
            .Join(database.Activities, p => p.ActivityId, a => a.Id, (p, a) => (Guid?)a.ClassId)
            .SingleOrDefaultAsync(cancellationToken);
    }

    private async Task<ActivityContext> LoadActivityAsync(SavedPlant row, CancellationToken cancellationToken)
    {
        await using AsyncServiceScope scope = _scopes.CreateAsyncScope();
        AccountsDbContext database = Database(scope);
        var found = await database.Activities.AsNoTracking()
            .Where(a => a.Id == row.ActivityId)
            .Join(database.Classes, a => a.ClassId, c => c.Id, (a, c) => new { Activity = a, Class = c })
            .Join(database.Users, x => x.Class.TeacherId, t => t.Id, (x, t) => new { x.Activity, x.Class, Teacher = t.DisplayName })
            .SingleAsync(cancellationToken);
        string group = row.TeamId is null
            ? await database.Users.Where(a => a.Id == row.StudentId).Select(a => a.DisplayName).SingleAsync(cancellationToken)
            : await database.ClassTeams.Where(t => t.Id == row.TeamId).Select(t => t.Name).SingleAsync(cancellationToken);
        return new ActivityContext(
            found.Activity,
            new PlantActivity(
                found.Class.Id, found.Class.Name, found.Activity.Id, group, Caller.AccountKey(found.Class.TeacherId), !found.Activity.DiagnosticsEnabled),
            found.Teacher,
            await ParticipantsAsync(database, found.Class.Id, row.Id, cancellationToken),
            await database.ActivityInjections.AsNoTracking()
                .Where(i => i.ActivityId == found.Activity.Id && (i.PlantId == null || i.PlantId == row.Id))
                .OrderBy(i => i.Sequence)
                .ToListAsync(cancellationToken));
    }

    private static async Task<IReadOnlyList<string>> ParticipantsAsync(
        AccountsDbContext database, Guid classId, Guid plantId, CancellationToken cancellationToken)
    {
        List<Guid> accounts = await database.ClassStudents
            .Where(s => s.ClassId == classId
                && database.Plants.Any(p => p.Id == plantId && (p.StudentId == s.AccountId || (p.TeamId != null && p.TeamId == s.TeamId))))
            .Select(s => s.AccountId)
            .ToListAsync(cancellationToken);
        return [.. accounts.Select(Caller.AccountKey)];
    }

    /// <summary>A atividade de cada planta da consulta, para as listas.</summary>
    private async Task<Dictionary<Guid, PlantActivityInfo>> ActivitiesOfAsync(
        AccountsDbContext database, IQueryable<SavedPlant> plants, CancellationToken cancellationToken)
    {
        DateTimeOffset now = _time.GetUtcNow();
        var rows = await plants
            .Join(database.Activities, p => p.ActivityId, a => a.Id, (p, a) => new { Plant = p, a.ClassId, Activity = a })
            .Join(database.Classes, x => x.ClassId, c => c.Id, (x, c) => new
            {
                x.Plant.Id,
                ActivityId = x.Activity.Id,
                Locked = !x.Activity.DiagnosticsEnabled && (x.Activity.ClosesUtc == null || x.Activity.ClosesUtc > now),
                x.ClassId,
                ClassName = c.Name,
                Group = database.ClassTeams.Where(t => t.Id == x.Plant.TeamId).Select(t => t.Name).FirstOrDefault()
                    ?? database.Users.Where(a => a.Id == x.Plant.StudentId).Select(a => a.DisplayName).First(),
            })
            .ToListAsync(cancellationToken);
        return rows.ToDictionary(r => r.Id, r => new PlantActivityInfo(r.ClassId, r.ClassName, r.ActivityId, r.Group, r.Locked));
    }

    /// <summary>
    /// Plantas que a conta opera: as dela, as compartilhadas com ela e as das atividades em que ela, ou a equipe dela,
    /// recebeu uma planta, enquanto for aluna da turma.
    /// </summary>
    internal static IQueryable<SavedPlant> Usable(AccountsDbContext database, Guid accountId) =>
        database.Plants.Where(p => p.OwnerId == accountId
            || p.Members.Any(m => m.AccountId == accountId)
            || (p.ActivityId != null && database.ClassStudents.Any(s => s.AccountId == accountId
                && (p.StudentId == accountId || (p.TeamId != null && p.TeamId == s.TeamId))
                && database.Activities.Any(a => a.Id == p.ActivityId && a.ClassId == s.ClassId))));

    /// <summary>Plantas das atividades das turmas que a conta criou: o professor as vê, sem operar (D91).</summary>
    internal static IQueryable<SavedPlant> TaughtBy(AccountsDbContext database, Guid accountId) =>
        database.Plants.Where(p => database.Activities.Any(a => a.Id == p.ActivityId
            && database.Classes.Any(c => c.Id == a.ClassId && c.TeacherId == accountId)));

    /// <summary>Se a planta é de uma atividade de uma turma da conta.</summary>
    internal async Task<bool> TeachesAsync(Guid id, Guid accountId, CancellationToken cancellationToken)
    {
        await using AsyncServiceScope scope = _scopes.CreateAsyncScope();
        return await TaughtBy(Database(scope), accountId).AnyAsync(p => p.Id == id, cancellationToken);
    }

    /// <summary>
    /// Reinicia todas as plantas da atividade (D41): as que rodam, na hora; as hibernadas, no estado guardado, que passa a
    /// ser o do início. As falhas saem. Com a trava da turma, que impede uma planta de abrir no meio.
    /// </summary>
    internal async Task RestartActivityAsync(AccountsDbContext database, Guid activityId, string teacher, CancellationToken cancellationToken)
    {
        var rows = await database.Plants.Where(p => p.ActivityId == activityId).Select(p => new { p.Id, p.ScenarioId }).ToListAsync(cancellationToken);
        var asleep = new List<Guid>();
        foreach (var row in rows)
        {
            if (_manager.TryGet(row.Id, out PlantInstance? plant) && plant.Restart(teacher))
            {
                foreach (PlantFault fault in plant.Faults)
                {
                    plant.RemoveFault(fault.Signal, teacher);
                }

                Capture(plant);
            }
            else
            {
                asleep.Add(row.Id);
            }
        }

        // Uma que acabou de encerrar ainda pode ter o estado por gravar: espera, para não ser sobrescrita depois.
        while (asleep.Exists(_manager.IsEnding))
        {
            await Task.Delay(TimeSpan.FromMilliseconds(10), cancellationToken);
        }

        await FlushAsync(cancellationToken);
        foreach (SavedPlant row in await database.Plants.Where(p => asleep.Contains(p.Id) && p.State != null).ToListAsync(cancellationToken))
        {
            PlantSavedState? state = null;
            try
            {
                state = _manager.Catalog.TryGet(row.ScenarioId, out ScenarioEntry? scenario)
                    ? PlantSavedState.FromJson(row.State!).Restarted(scenario.Definition)
                    : null;
            }
            catch (CheckpointMismatchException ex)
            {
                LogStateMismatch(_logger, row.Id, ex.Message); // começa do início, com a configuração da atividade
            }

            row.State = state?.ToJson();
            row.StateHash = state?.StateHash;
            row.StateUtc = _time.GetUtcNow();
        }

        await database.SaveChangesAsync(cancellationToken);
    }

    /// <summary>Hiberna as plantas em execução que passaram do prazo, sem esperar a próxima verificação.</summary>
    internal void EndExpired() => _manager.ExpireIdle();

    /// <summary>
    /// Ensaios de uma atividade, de cada planta do mais antigo ao mais novo, com o caminho do arquivo e o nome do aluno ou da
    /// equipe. Inclui os que ainda estão sendo gravados.
    /// </summary>
    internal async Task<IReadOnlyList<(string Group, IReadOnlyList<string> Files)>> ActivityTrialsAsync(
        AccountsDbContext database, Guid activityId, CancellationToken cancellationToken)
    {
        foreach (PlantInstance plant in RunningInActivity(activityId))
        {
            Capture(plant);
        }

        await FlushAsync(cancellationToken);
        var rows = await database.Plants
            .Where(p => p.ActivityId == activityId)
            .Select(p => new
            {
                Group = p.TeamId != null
                    ? database.ClassTeams.Where(t => t.Id == p.TeamId).Select(t => t.Name).First()
                    : database.Users.Where(a => a.Id == p.StudentId).Select(a => a.DisplayName).First(),
                Files = p.Trials.OrderBy(t => t.StartedUtc).Select(t => t.FileName).ToList(),
            })
            .ToListAsync(cancellationToken);
        return [.. rows
            .OrderBy(r => r.Group, StringComparer.CurrentCultureIgnoreCase)
            .Select(r => (r.Group, (IReadOnlyList<string>)[.. r.Files.Select(TrialPath).Where(File.Exists)]))];
    }

    /// <summary>Por que uma operação só de plantas de conta não achou a planta: ela é de uma atividade ou não existe.</summary>
    internal async Task<string> NotFoundAsync(Guid id, Guid accountId, CancellationToken cancellationToken)
    {
        await using AsyncServiceScope scope = _scopes.CreateAsyncScope();
        return await Usable(Database(scope), accountId).AnyAsync(p => p.Id == id && p.ActivityId != null, cancellationToken)
            ? ApiErrorCodes.ActivityPlant
            : ApiErrorCodes.PlantNotFound;
    }

    /// <summary>
    /// Encerra e esquece plantas cujas linhas acabaram de sair do banco com a atividade ou a turma. Com a trava da turma.
    /// </summary>
    internal async Task ForgetAllAsync(IEnumerable<Guid> ids)
    {
        foreach (Guid id in ids)
        {
            _manager.End(id);
            await ForgetAsync(id);
        }
    }
}
