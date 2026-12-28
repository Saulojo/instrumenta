using Instrumenta.Accounts.Data;
using Instrumenta.Contracts;
using Instrumenta.IO;
using Instrumenta.Sessions;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Instrumenta.Server;

/// <summary>
/// Turmas (Etapa 12): quem a cria é o professor; os alunos entram por código, e cada um vê só a própria equipe (D94). As
/// mudanças passam pela trava da turma em <see cref="SavedPlants"/>, a mesma de abrir uma planta dela.
/// </summary>
internal sealed partial class ClassDirectory(SavedPlants plants, InstanceManager manager, PlantOptions options, IServiceScopeFactory scopes, TimeProvider time)
{
    public async Task<ClassesResponse> ListAsync(Guid accountId, CancellationToken cancellationToken)
    {
        await using AsyncServiceScope scope = scopes.CreateAsyncScope();
        AccountsDbContext database = Database(scope);
        var rows = await database.Classes
            .Where(c => c.TeacherId == accountId || database.ClassStudents.Any(s => s.ClassId == c.Id && s.AccountId == accountId))
            .OrderByDescending(c => c.CreatedUtc)
            .Select(c => new
            {
                c.Id,
                c.Name,
                c.Term,
                Teaching = c.TeacherId == accountId,
                Teacher = database.Users.Where(a => a.Id == c.TeacherId).Select(a => a.DisplayName).First(),
                Students = database.ClassStudents.Count(s => s.ClassId == c.Id),
                Activities = database.Activities.Count(a => a.ClassId == c.Id),
            })
            .ToListAsync(cancellationToken);
        ClassSummary[] all = [.. rows.Select(c => new ClassSummary(
            c.Id, c.Name, c.Term, c.Teacher, c.Students, c.Activities, c.Teaching ? Count(plants.RunningInClass(c.Id)) : null))];
        return new ClassesResponse([.. all.Where(c => c.Live is not null)], [.. all.Where(c => c.Live is null)]);
    }

    /// <summary>A turma para o professor ou para um aluno dela; nula para os outros.</summary>
    public async Task<ClassDetails?> GetAsync(Guid classId, Guid accountId, CancellationToken cancellationToken)
    {
        await using AsyncServiceScope scope = scopes.CreateAsyncScope();
        AccountsDbContext database = Database(scope);
        SchoolClass? school = await database.Classes.AsNoTracking().SingleOrDefaultAsync(c => c.Id == classId, cancellationToken);
        if (school is null)
        {
            return null;
        }

        bool teaching = school.TeacherId == accountId;
        var students = await database.ClassStudents
            .Where(s => s.ClassId == classId)
            .Join(database.Users, s => s.AccountId, a => a.Id, (s, a) => new { s.AccountId, a.DisplayName, s.TeamId, s.JoinedUtc })
            .ToListAsync(cancellationToken);
        var me = students.Find(s => s.AccountId == accountId);
        if (!teaching && me is null)
        {
            return null;
        }

        var teams = await database.ClassTeams
            .Where(t => t.ClassId == classId)
            .OrderBy(t => t.Position)
            .Select(t => new { t.Id, t.Name, HasPlants = database.Plants.Any(p => p.TeamId == t.Id) })
            .ToListAsync(cancellationToken);
        List<ClassActivity> activities = await database.Activities.AsNoTracking()
            .Where(a => a.ClassId == classId).OrderByDescending(a => a.CreatedUtc).ToListAsync(cancellationToken);
        var owned = await database.Plants
            .Where(p => database.Activities.Any(a => a.Id == p.ActivityId && a.ClassId == classId))
            .Select(p => new { p.Id, p.ActivityId, p.StudentId, p.TeamId })
            .ToListAsync(cancellationToken);
        string teacher = await database.Users.Where(a => a.Id == school.TeacherId).Select(a => a.DisplayName).SingleAsync(cancellationToken);
        DateTimeOffset now = time.GetUtcNow();
        int filledTeams = students.Where(s => s.TeamId is not null).Select(s => s.TeamId).Distinct().Count();
        return new ClassDetails(
            school.Id,
            school.Name,
            school.Term,
            teaching,
            teacher,
            teaching ? InviteCodes.Format(school.Code) : null,
            [.. students
                .Where(s => teaching || s.AccountId == accountId || (me!.TeamId is not null && s.TeamId == me.TeamId))
                .OrderBy(s => s.DisplayName, StringComparer.CurrentCultureIgnoreCase)
                .Select(s => new ClassStudentInfo(s.AccountId, s.DisplayName, s.TeamId, s.JoinedUtc, s.AccountId == accountId))],
            [.. teams.Where(t => teaching || t.Id == me!.TeamId).Select(t => new ClassTeamInfo(t.Id, t.Name, t.HasPlants))],
            [.. activities.Select(a => new ActivityInfo(
                a.Id,
                a.Name,
                a.ScenarioId,
                a.PerTeam,
                a.Format,
                a.WatchdogEnabled,
                a.DiagnosticsEnabled,
                teaching && a.FaultSignal is not null ? new FaultSpec(a.FaultSignal, a.Fault!, a.FaultAnnounced) : null,
                a.OpensUtc,
                a.ClosesUtc,
                SavedPlants.StatusOf(a, now),
                a.PerTeam ? filledTeams : students.Count,
                owned.Count(p => p.ActivityId == a.Id),
                teaching ? Count(plants.RunningInActivity(a.Id)) : null,
                teaching ? null : owned.Find(p => p.ActivityId == a.Id && (a.PerTeam ? me!.TeamId is not null && p.TeamId == me.TeamId : p.StudentId == accountId))?.Id))],
            options.StudentsPerClass);
    }

    public async Task<(Guid? Id, string? Error)> CreateAsync(Guid accountId, ClassRequest request, CancellationToken cancellationToken)
    {
        if (!TryRead(request, out string name, out string term))
        {
            return (null, ApiErrorCodes.InvalidClass);
        }

        using IDisposable account = await plants.LockAccountAsync(accountId, cancellationToken);
        await using AsyncServiceScope scope = scopes.CreateAsyncScope();
        AccountsDbContext database = Database(scope);
        if (await database.Classes.CountAsync(c => c.TeacherId == accountId, cancellationToken) >= options.ClassesPerAccount)
        {
            return (null, ApiErrorCodes.ClassLimit);
        }

        var school = new SchoolClass
        {
            Id = Guid.NewGuid(),
            TeacherId = accountId,
            Name = name,
            Term = term,
            Code = await NewCodeAsync(database, cancellationToken),
            CreatedUtc = time.GetUtcNow(),
        };
        database.Classes.Add(school);
        return await SavedPlants.TrySaveNewAsync(database, cancellationToken) ? (school.Id, null) : (null, ApiErrorCodes.NotSignedIn);
    }

    /// <summary>Muda o nome e o período. Devolve o código do erro ou nulo, como os outros métodos do professor.</summary>
    public Task<string?> UpdateAsync(Guid classId, Guid accountId, ClassRequest request, CancellationToken cancellationToken) =>
        AsTeacherAsync(classId, accountId, async (database, school) =>
        {
            if (!TryRead(request, out string name, out string term))
            {
                return ApiErrorCodes.InvalidClass;
            }

            school.Name = name;
            school.Term = term;
            await database.SaveChangesAsync(cancellationToken);
            return null;
        }, cancellationToken);

    /// <summary>Troca o código: o anterior deixa de valer, e quem já entrou continua.</summary>
    public Task<string?> ChangeCodeAsync(Guid classId, Guid accountId, CancellationToken cancellationToken) =>
        AsTeacherAsync(classId, accountId, async (database, school) =>
        {
            school.Code = await NewCodeAsync(database, cancellationToken);
            await database.SaveChangesAsync(cancellationToken);
            return null;
        }, cancellationToken);

    /// <summary>Exclui a turma, com as atividades, as plantas delas e os ensaios.</summary>
    public Task<string?> DeleteAsync(Guid classId, Guid accountId, CancellationToken cancellationToken) =>
        AsTeacherAsync(classId, accountId, async (database, school) =>
        {
            List<Guid> ids = await database.Plants
                .Where(p => database.Activities.Any(a => a.Id == p.ActivityId && a.ClassId == classId)).Select(p => p.Id).ToListAsync(cancellationToken);
            await database.Classes.Where(c => c.Id == classId).ExecuteDeleteAsync(CancellationToken.None);
            await plants.ForgetAllAsync(ids);
            return null;
        }, cancellationToken);

    /// <summary>Entra numa turma pelo código; nulo se o código não é de turma.</summary>
    public async Task<(RedeemedCode? Class, string? Error)?> JoinAsync(Guid accountId, string code, CancellationToken cancellationToken)
    {
        using IDisposable account = await plants.LockAccountAsync(accountId, cancellationToken);
        await using AsyncServiceScope scope = scopes.CreateAsyncScope();
        AccountsDbContext database = Database(scope);
        if (await database.Classes.Where(c => c.Code == code).Select(c => (Guid?)c.Id).SingleOrDefaultAsync(cancellationToken) is not Guid classId)
        {
            return null;
        }

        using IDisposable classLock = await plants.LockClassAsync(classId, cancellationToken);
        SchoolClass? school = await database.Classes.AsNoTracking().SingleOrDefaultAsync(c => c.Id == classId && c.Code == code, cancellationToken);
        if (school is null)
        {
            return null; // o professor trocou o código ou excluiu a turma neste meio-tempo
        }

        var joined = new RedeemedCode(RedeemedKinds.Class, school.Id, school.Name);
        if (school.TeacherId == accountId
            || await database.ClassStudents.AnyAsync(s => s.ClassId == classId && s.AccountId == accountId, cancellationToken))
        {
            return (joined, null);
        }

        if (await database.ClassStudents.CountAsync(s => s.ClassId == classId, cancellationToken) >= options.StudentsPerClass)
        {
            return (null, ApiErrorCodes.ClassFull);
        }

        database.ClassStudents.Add(new ClassStudent { ClassId = classId, AccountId = accountId, JoinedUtc = time.GetUtcNow() });
        if (!await SavedPlants.TrySaveNewAsync(database, cancellationToken))
        {
            return (null, ApiErrorCodes.NotSignedIn);
        }

        // Quem volta à turma volta à planta que tinha.
        await plants.SyncParticipantsAsync(database, classId, cancellationToken);
        return (joined, null);
    }

    /// <summary>
    /// Tira um aluno da turma: o professor tira qualquer um, e cada um sai quando quiser. As plantas e os ensaios ficam com
    /// a turma, e quem saiu perde o acesso a eles na hora.
    /// </summary>
    public async Task<string?> RemoveStudentAsync(Guid classId, Guid accountId, Guid studentId, CancellationToken cancellationToken)
    {
        using IDisposable classLock = await plants.LockClassAsync(classId, cancellationToken);
        await using AsyncServiceScope scope = scopes.CreateAsyncScope();
        AccountsDbContext database = Database(scope);
        if (studentId != accountId && await RoleAsync(database, classId, accountId, cancellationToken) is string error)
        {
            return error;
        }

        if (await database.ClassStudents.Where(s => s.ClassId == classId && s.AccountId == studentId).ExecuteDeleteAsync(cancellationToken) == 0)
        {
            return studentId == accountId ? ApiErrorCodes.ClassNotFound : ApiErrorCodes.PersonNotFound;
        }

        await plants.SyncParticipantsAsync(database, classId, cancellationToken);
        return null;
    }

    /// <summary>Troca todas as equipes de uma vez (D88). Uma equipe que já tem planta não pode ser desfeita.</summary>
    public Task<string?> SetTeamsAsync(Guid classId, Guid accountId, TeamsRequest request, CancellationToken cancellationToken) =>
        AsTeacherAsync(classId, accountId, async (database, _) =>
        {
            if (Read(request) is not { } wanted)
            {
                return ApiErrorCodes.InvalidTeams;
            }

            List<ClassTeam> teams = await database.ClassTeams.Where(t => t.ClassId == classId).ToListAsync(cancellationToken);
            List<ClassStudent> students = await database.ClassStudents.Where(s => s.ClassId == classId).ToListAsync(cancellationToken);
            if (wanted.Any(w => w.Id is Guid id && !teams.Exists(t => t.Id == id))
                || wanted.SelectMany(w => w.Members).Any(m => !students.Exists(s => s.AccountId == m)))
            {
                return ApiErrorCodes.InvalidTeams;
            }

            Guid[] undone = [.. teams.Where(t => !wanted.Any(w => w.Id == t.Id)).Select(t => t.Id)];
            if (await database.Plants.AnyAsync(p => p.TeamId != null && undone.Contains(p.TeamId.Value), cancellationToken))
            {
                return ApiErrorCodes.TeamHasPlants;
            }

            foreach (ClassStudent student in students)
            {
                student.TeamId = null;
            }

            database.ClassTeams.RemoveRange(teams.Where(t => undone.Contains(t.Id)));
            for (int i = 0; i < wanted.Count; i++)
            {
                (Guid? id, string name, IReadOnlyList<Guid> members) = wanted[i];
                ClassTeam? team = teams.Find(t => t.Id == id);
                if (team is null)
                {
                    team = new ClassTeam { Id = Guid.NewGuid(), ClassId = classId, Name = name };
                    database.ClassTeams.Add(team);
                }

                team.Name = name;
                team.Position = i;
                foreach (ClassStudent student in students.Where(s => members.Contains(s.AccountId)))
                {
                    student.TeamId = team.Id;
                }
            }

            await database.SaveChangesAsync(cancellationToken);
            await plants.SyncParticipantsAsync(database, classId, cancellationToken);
            return null;
        }, cancellationToken);

    public async Task<(Guid? Id, string? Error)> CreateActivityAsync(Guid classId, Guid accountId, ActivityRequest request, CancellationToken cancellationToken)
    {
        var id = Guid.NewGuid();
        string? error = await AsTeacherAsync(classId, accountId, async (database, _) =>
        {
            if (await database.Activities.CountAsync(a => a.ClassId == classId, cancellationToken) >= options.ActivitiesPerClass)
            {
                return ApiErrorCodes.ActivityLimit;
            }

            var activity = new ClassActivity { Id = id, ClassId = classId, Name = "", ScenarioId = "", Format = "", CreatedUtc = time.GetUtcNow() };
            if (!TryRead(request, activity, configuration: true))
            {
                return ApiErrorCodes.InvalidActivity;
            }

            database.Activities.Add(activity);
            await database.SaveChangesAsync(cancellationToken);
            return null;
        }, cancellationToken);
        return error is null ? (id, null) : (null, error);
    }

    /// <summary>
    /// Edita uma atividade. A configuração inicial só muda antes de a primeira planta ser aberta; as datas valem na hora,
    /// também para as plantas em execução.
    /// </summary>
    public Task<string?> UpdateActivityAsync(Guid classId, Guid activityId, Guid accountId, ActivityRequest request, CancellationToken cancellationToken) =>
        OnActivityAsync(classId, activityId, accountId, async (database, activity, _) =>
        {
            bool started = await database.Plants.AnyAsync(p => p.ActivityId == activityId, cancellationToken);
            if (started && !SameConfiguration(activity, request))
            {
                return ApiErrorCodes.ActivityStarted;
            }

            if (!TryRead(request, activity, configuration: !started))
            {
                return ApiErrorCodes.InvalidActivity;
            }

            await database.SaveChangesAsync(cancellationToken);
            SetDeadline(activity);
            return null;
        }, cancellationToken);

    /// <summary>Exclui a atividade, com as plantas e os ensaios dela.</summary>
    public Task<string?> DeleteActivityAsync(Guid classId, Guid activityId, Guid accountId, CancellationToken cancellationToken) =>
        OnActivityAsync(classId, activityId, accountId, async (database, _, _) =>
        {
            List<Guid> ids = await database.Plants.Where(p => p.ActivityId == activityId).Select(p => p.Id).ToListAsync(cancellationToken);
            await database.Activities.Where(a => a.Id == activityId).ExecuteDeleteAsync(CancellationToken.None);
            await plants.ForgetAllAsync(ids);
            return null;
        }, cancellationToken);

    /// <summary>Turmas e plantas de atividade da conta, para a exportação dos dados dela (RNF10).</summary>
    public async Task<(IReadOnlyList<ExportedClass> Classes, IReadOnlyList<ExportedSharedPlant> Plants)> ExportAsync(Guid accountId, CancellationToken cancellationToken)
    {
        await using AsyncServiceScope scope = scopes.CreateAsyncScope();
        AccountsDbContext database = Database(scope);
        List<ExportedClass> taught = await database.Classes
            .Where(c => c.TeacherId == accountId).OrderBy(c => c.CreatedUtc)
            .Select(c => new ExportedClass(c.Id, c.Name, true, null, c.CreatedUtc)).ToListAsync(cancellationToken);
        List<ExportedClass> attended = await database.ClassStudents
            .Where(s => s.AccountId == accountId)
            .Join(database.Classes, s => s.ClassId, c => c.Id, (s, c) => new { s, c })
            .OrderBy(x => x.s.JoinedUtc)
            .Select(x => new ExportedClass(
                x.c.Id, x.c.Name, false, database.ClassTeams.Where(t => t.Id == x.s.TeamId).Select(t => t.Name).FirstOrDefault(), x.s.JoinedUtc))
            .ToListAsync(cancellationToken);
        List<ExportedSharedPlant> activityPlants = await SavedPlants.Usable(database, accountId)
            .Where(p => p.ActivityId != null).OrderBy(p => p.CreatedUtc)
            .Select(p => new ExportedSharedPlant(p.Id, p.Name, p.CreatedUtc)).ToListAsync(cancellationToken);
        return ([.. taught, .. attended], activityPlants);
    }

    /// <summary>Um código que nenhuma turma nem planta usa: os dois entram pelo mesmo campo (D94).</summary>
    internal static async Task<string> NewCodeAsync(AccountsDbContext database, CancellationToken cancellationToken)
    {
        string code;
        do
        {
            code = InviteCodes.Create();
        }
        while (await database.PlantInvites.AnyAsync(i => i.Code == code, cancellationToken)
            || await database.Classes.AnyAsync(c => c.Code == code, cancellationToken));
        return code;
    }

    private static ActivityLiveCounts Count(IEnumerable<PlantInstance> running)
    {
        PlantInstance[] all = [.. running];
        return new ActivityLiveCounts(all.Length, all.Count(HasMaster), all.Count(p => p.Alarms.Active.Count > 0));
    }

    private static bool HasMaster(PlantInstance plant) => plant.Modbus.Connections.Any(c => c.Authorized);

    private async Task<string?> AsTeacherAsync(
        Guid classId, Guid accountId, Func<AccountsDbContext, SchoolClass, Task<string?>> action, CancellationToken cancellationToken)
    {
        using IDisposable classLock = await plants.LockClassAsync(classId, cancellationToken);
        await using AsyncServiceScope scope = scopes.CreateAsyncScope();
        AccountsDbContext database = Database(scope);
        if (await RoleAsync(database, classId, accountId, cancellationToken) is string error)
        {
            return error;
        }

        try
        {
            return await action(database, await database.Classes.SingleAsync(c => c.Id == classId, cancellationToken));
        }
        catch (DbUpdateException ex) when (ex is DbUpdateConcurrencyException || ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.ForeignKeyViolation })
        {
            return ApiErrorCodes.ClassNotFound; // uma conta foi excluída no meio: a do professor ou a de um aluno
        }
    }

    private Task<string?> OnActivityAsync(
        Guid classId, Guid activityId, Guid accountId, Func<AccountsDbContext, ClassActivity, SchoolClass, Task<string?>> action, CancellationToken cancellationToken) =>
        AsTeacherAsync(classId, accountId, async (database, school) =>
            await database.Activities.SingleOrDefaultAsync(a => a.Id == activityId && a.ClassId == classId, cancellationToken) is { } activity
                ? await action(database, activity, school)
                : ApiErrorCodes.ActivityNotFound, cancellationToken);

    /// <summary>Nulo se a conta é o professor da turma; senão, o erro: para quem não é nem aluno, a turma não existe.</summary>
    private static async Task<string?> RoleAsync(AccountsDbContext database, Guid classId, Guid accountId, CancellationToken cancellationToken)
    {
        if (await database.Classes.AnyAsync(c => c.Id == classId && c.TeacherId == accountId, cancellationToken))
        {
            return null;
        }

        return await database.ClassStudents.AnyAsync(s => s.ClassId == classId && s.AccountId == accountId, cancellationToken)
            ? ApiErrorCodes.NotTeacher
            : ApiErrorCodes.ClassNotFound;
    }

    private void SetDeadline(ClassActivity activity)
    {
        foreach (PlantInstance plant in plants.RunningInActivity(activity.Id))
        {
            plant.ExpiresUtc = activity.ClosesUtc;
        }
    }

    private static string? ReadText(string? text, int maxLength)
    {
        text = text?.Trim() ?? "";
        return text.Length <= maxLength && !text.Any(char.IsControl) ? text : null;
    }

    private static bool TryRead(ClassRequest request, out string name, out string term)
    {
        name = ReadText(request.Name, SchoolClass.MaxNameLength) ?? "";
        string? readTerm = ReadText(request.Term, SchoolClass.MaxTermLength);
        term = readTerm ?? "";
        return name.Length > 0 && readTerm is not null;
    }

    /// <summary>As equipes pedidas; nulo se faltar nome, dois forem iguais ou um aluno estiver em mais de uma.</summary>
    private List<(Guid? Id, string Name, IReadOnlyList<Guid> Members)>? Read(TeamsRequest request)
    {
        if (request.Teams is null || request.Teams.Count > options.StudentsPerClass || request.Teams.Any(t => t is null))
        {
            return null;
        }

        List<(Guid? Id, string Name, IReadOnlyList<Guid> Members)> teams =
            [.. request.Teams.Select(t => (t.Id, ReadText(t.Name, ClassTeam.MaxNameLength) ?? "", t.Members ?? []))];
        Guid[] members = [.. teams.SelectMany(t => t.Members)];
        Guid[] ids = [.. teams.Where(t => t.Id is not null).Select(t => t.Id!.Value)];
        return teams.All(t => t.Name.Length > 0)
            && teams.DistinctBy(t => t.Name, StringComparer.CurrentCultureIgnoreCase).Count() == teams.Count
            && members.Distinct().Count() == members.Length
            && ids.Distinct().Count() == ids.Length
                ? teams
                : null;
    }

    private static bool SameConfiguration(ClassActivity activity, ActivityRequest request) =>
        activity.ScenarioId == request.ScenarioId
        && activity.PerTeam == request.PerTeam
        && activity.Format == request.Format
        && activity.WatchdogEnabled == request.WatchdogEnabled
        && activity.DiagnosticsEnabled == request.DiagnosticsEnabled
        && activity.FaultSignal == request.InitialFault?.Signal
        && activity.Fault == request.InitialFault?.Fault
        && activity.FaultAnnounced == (request.InitialFault?.Announced ?? false);

    /// <summary>Confere o pedido e o passa para a atividade; falso se algo não serve, e então ela não deve ser gravada.</summary>
    private bool TryRead(ActivityRequest request, ClassActivity activity, bool configuration)
    {
        if (ReadText(request.Name, ClassActivity.MaxNameLength) is not { Length: > 0 } name || request.ClosesUtc <= (request.OpensUtc ?? DateTimeOffset.MinValue))
        {
            return false;
        }

        activity.Name = name;
        activity.OpensUtc = request.OpensUtc?.ToUniversalTime();
        activity.ClosesUtc = request.ClosesUtc?.ToUniversalTime();
        if (!configuration)
        {
            return true;
        }

        if (request.ScenarioId is null
            || !manager.Catalog.TryGet(request.ScenarioId, out ScenarioEntry? scenario)
            || !SettingText.TryParse(request.Format, out AnalogFormat _)
            || (request.InitialFault is { } fault && !IsValid(fault, scenario)))
        {
            return false;
        }

        activity.ScenarioId = scenario.Id;
        activity.PerTeam = request.PerTeam;
        activity.Format = request.Format!;
        activity.WatchdogEnabled = request.WatchdogEnabled;
        activity.DiagnosticsEnabled = request.DiagnosticsEnabled;
        activity.FaultSignal = request.InitialFault?.Signal;
        activity.Fault = request.InitialFault?.Fault;
        activity.FaultAnnounced = request.InitialFault?.Announced ?? false;
        return true;
    }

    private static bool IsValid(FaultSpec fault, ScenarioEntry scenario) =>
        SettingText.TryParse(fault.Fault, out TransmitterFault kind)
        && kind != TransmitterFault.None
        && IoMap.Transmitters(scenario.Definition).Contains(fault.Signal);

    private static AccountsDbContext Database(AsyncServiceScope scope) => scope.ServiceProvider.GetRequiredService<AccountsDbContext>();
}
