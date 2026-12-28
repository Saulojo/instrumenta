using System.Threading.RateLimiting;
using Instrumenta.Accounts;
using Instrumenta.Accounts.Data;
using Instrumenta.Contracts;
using Instrumenta.Sessions;
using Microsoft.EntityFrameworkCore;

namespace Instrumenta.Server;

/// <summary>
/// Quem tem acesso a cada planta salva (D46): convites por código e por e-mail, entrada, saída e remoção. O banco é a
/// fonte; a planta em execução guarda a mesma lista em memória, para conferir o acesso a cada pedido e a cada estado.
/// </summary>
/// <remarks>
/// Toda mudança passa pela trava da planta em <see cref="SavedPlants"/>, a mesma de abrir, primeiro no banco e depois na
/// planta em execução. Assim, um código de 1 uso serve a uma pessoa só, e a planta nunca abre com uma lista antiga.
/// </remarks>
internal sealed class PlantSharing : IDisposable
{
    private readonly SavedPlants _plants;
    private readonly InstanceManager _manager;
    private readonly ClassDirectory _classes;
    private readonly PlantOptions _options;
    private readonly IServiceScopeFactory _scopes;
    private readonly TimeProvider _time;
    private readonly PartitionedRateLimiter<Guid> _codeAttempts;
    private readonly PartitionedRateLimiter<Guid> _emailInvites;

    public PlantSharing(
        SavedPlants plants, InstanceManager manager, ClassDirectory classes, PlantOptions options, IServiceScopeFactory scopes, TimeProvider time)
    {
        _plants = plants;
        _manager = manager;
        _classes = classes;
        _options = options;
        _scopes = scopes;
        _time = time;
        _codeAttempts = PerAccount(options.CodeAttemptsPerMinute, TimeSpan.FromMinutes(1));
        _emailInvites = PerAccount(options.EmailInvitesPerHour, TimeSpan.FromHours(1));
    }

    public void Dispose()
    {
        _codeAttempts.Dispose();
        _emailInvites.Dispose();
    }

    /// <summary>Pessoas e convites ativos; nulo se a conta não tem acesso à planta.</summary>
    public async Task<SharingResponse?> GetAsync(Guid plantId, Guid accountId, CancellationToken cancellationToken)
    {
        await using AsyncServiceScope scope = _scopes.CreateAsyncScope();
        AccountsDbContext database = Database(scope);
        var plant = await SavedPlants.Accessible(database, accountId)
            .Where(p => p.Id == plantId)
            .Join(database.Users, p => p.OwnerId, a => a.Id, (p, owner) => new { OwnerId = owner.Id, OwnerName = owner.DisplayName })
            .SingleOrDefaultAsync(cancellationToken);
        if (plant is null)
        {
            return null;
        }

        var members = await database.PlantMembers
            .Where(m => m.PlantId == plantId)
            .Join(database.Users, m => m.AccountId, a => a.Id, (m, a) => new { m.AccountId, m.JoinedUtc, a.DisplayName })
            .OrderBy(m => m.JoinedUtc)
            .ToListAsync(cancellationToken);
        return new SharingResponse(
            plant.OwnerId == accountId,
            [
                new PlantPerson(plant.OwnerId, plant.OwnerName, Owner: true, You: plant.OwnerId == accountId),
                .. members.Select(m => new PlantPerson(m.AccountId, m.DisplayName, Owner: false, You: m.AccountId == accountId)),
            ],
            await InvitesAsync(database, i => i.Where(x => x.PlantId == plantId), accountId, cancellationToken),
            _options.PeoplePerPlant);
    }

    /// <summary>Cria um código de acesso.</summary>
    /// <param name="plantId">Planta.</param>
    /// <param name="caller">Quem convida.</param>
    /// <param name="singleUse">Se vale para uma pessoa só.</param>
    /// <param name="lifetime">Validade; nula para valer até ser revogado.</param>
    public async Task<(PlantInviteInfo? Invite, string? Error)> CreateCodeAsync(
        Guid plantId, Caller caller, bool singleUse, TimeSpan? lifetime, CancellationToken cancellationToken)
    {
        Guid accountId = caller.AccountId!.Value;
        using IDisposable plantLock = await _plants.LockPlantAsync(plantId, cancellationToken);
        await using AsyncServiceScope scope = _scopes.CreateAsyncScope();
        AccountsDbContext database = Database(scope);
        if (await CheckNewInviteAsync(database, plantId, accountId, cancellationToken) is string error)
        {
            return (null, error);
        }

        string code = await ClassDirectory.NewCodeAsync(database, cancellationToken);

        DateTimeOffset now = _time.GetUtcNow();
        var invite = new PlantInvite
        {
            Id = Guid.NewGuid(),
            PlantId = plantId,
            CreatedById = accountId,
            Code = code,
            SingleUse = singleUse,
            CreatedUtc = now,
            ExpiresUtc = now + lifetime,
        };
        database.PlantInvites.Add(invite);
        if (!await SavedPlants.TrySaveNewAsync(database, cancellationToken))
        {
            return (null, ApiErrorCodes.NotSignedIn);
        }

        Log(plantId, PlantEventKinds.InviteCreated, caller, By(invite));
        return (new PlantInviteInfo(invite.Id, InviteCodes.Format(code), null, singleUse, caller.Name ?? "", now, invite.ExpiresUtc), null);
    }

    /// <summary>
    /// Convida um e-mail (D80). A resposta é a mesma com ou sem conta nesse endereço; convidar de novo renova a validade.
    /// Devolve o código do erro ou nulo.
    /// </summary>
    public async Task<string?> InviteEmailAsync(Guid plantId, Caller caller, string? email, string siteUrl, CancellationToken cancellationToken)
    {
        Guid accountId = caller.AccountId!.Value;
        if (AccountService.NormalizeEmail(email) is not string address)
        {
            return ApiErrorCodes.InvalidEmail;
        }

        string normalized = address.Normalize().ToUpperInvariant(); // como o Identity guarda (UpperInvariantLookupNormalizer)
        string plantName;
        bool alreadyIn;
        await using AsyncServiceScope scope = _scopes.CreateAsyncScope();
        AccountsDbContext database = Database(scope);
        using (await _plants.LockPlantAsync(plantId, cancellationToken))
        {
            PlantInvite? existing = await database.PlantInvites
                .SingleOrDefaultAsync(i => i.PlantId == plantId && i.NormalizedEmail == normalized, cancellationToken);
            if (await CheckNewInviteAsync(database, plantId, accountId, cancellationToken, replacing: existing) is string error)
            {
                return error;
            }

            if (await database.Users.AnyAsync(a => a.Id == accountId && a.NormalizedEmail == normalized, cancellationToken))
            {
                return ApiErrorCodes.InviteOwnEmail;
            }

            using RateLimitLease lease = _emailInvites.AttemptAcquire(accountId);
            if (!lease.IsAcquired)
            {
                return ApiErrorCodes.TooManyAttempts;
            }

            if (existing is not null)
            {
                database.PlantInvites.Remove(existing);
                await database.SaveChangesAsync(cancellationToken);
            }

            DateTimeOffset now = _time.GetUtcNow();
            database.PlantInvites.Add(new PlantInvite
            {
                Id = Guid.NewGuid(),
                PlantId = plantId,
                CreatedById = accountId,
                Email = address,
                NormalizedEmail = normalized,
                SingleUse = true,
                CreatedUtc = now,
                ExpiresUtc = now + _options.EmailInviteLifetime,
            });
            if (!await SavedPlants.TrySaveNewAsync(database, cancellationToken))
            {
                return ApiErrorCodes.NotSignedIn;
            }

            Log(plantId, PlantEventKinds.InviteCreated, caller, new PlantEventArgument("by", "email"));
            plantName = await database.Plants.Where(p => p.Id == plantId).Select(p => p.Name).SingleAsync(cancellationToken);
            alreadyIn = await database.Users.AnyAsync(
                a => a.NormalizedEmail == normalized
                    && database.Plants.Any(p => p.Id == plantId && (p.OwnerId == a.Id || p.Members.Any(m => m.AccountId == a.Id))),
                cancellationToken);
        }

        if (!alreadyIn)
        {
            await scope.ServiceProvider.GetRequiredService<AccountService>()
                .SendPlantInviteAsync(address, caller.Name ?? "", plantName, _options.EmailInviteLifetime, siteUrl);
        }

        return null;
    }

    /// <summary>Revoga um convite; quem tem acesso à planta revoga qualquer um. Devolve o código do erro ou nulo.</summary>
    public async Task<string?> RevokeInviteAsync(Guid plantId, Caller caller, Guid inviteId, CancellationToken cancellationToken)
    {
        using IDisposable plantLock = await _plants.LockPlantAsync(plantId, cancellationToken);
        await using AsyncServiceScope scope = _scopes.CreateAsyncScope();
        AccountsDbContext database = Database(scope);
        if (!await SavedPlants.Accessible(database, caller.AccountId!.Value).AnyAsync(p => p.Id == plantId, cancellationToken))
        {
            return ApiErrorCodes.PlantNotFound;
        }

        PlantInvite? invite = await database.PlantInvites.AsNoTracking()
            .SingleOrDefaultAsync(i => i.Id == inviteId && i.PlantId == plantId, cancellationToken);
        if (invite is null || await database.PlantInvites.Where(i => i.Id == inviteId).ExecuteDeleteAsync(cancellationToken) == 0)
        {
            return ApiErrorCodes.InviteNotFound;
        }

        Log(plantId, PlantEventKinds.InviteRevoked, caller, By(invite));
        return null;
    }

    /// <summary>
    /// Tira uma pessoa da planta: quem a criou tira qualquer outra, e cada um tira a si mesmo. Ao remover alguém, os
    /// códigos ativos e os convites que essa pessoa fez deixam de valer (D82).
    /// </summary>
    public async Task<string?> RemovePersonAsync(Guid plantId, Caller caller, Guid personId, CancellationToken cancellationToken)
    {
        Guid accountId = caller.AccountId!.Value;
        using IDisposable plantLock = await _plants.LockPlantAsync(plantId, cancellationToken);
        await using AsyncServiceScope scope = _scopes.CreateAsyncScope();
        AccountsDbContext database = Database(scope);
        var plant = await SavedPlants.Accessible(database, accountId)
            .Where(p => p.Id == plantId)
            .Select(p => new { p.OwnerId })
            .SingleOrDefaultAsync(cancellationToken);
        if (plant is null)
        {
            return ApiErrorCodes.PlantNotFound;
        }

        bool leaving = personId == accountId;
        if (!leaving && plant.OwnerId != accountId)
        {
            return ApiErrorCodes.NotPlantOwner;
        }

        PlantMember? member = await database.PlantMembers
            .SingleOrDefaultAsync(m => m.PlantId == plantId && m.AccountId == personId, cancellationToken);
        if (member is null)
        {
            return ApiErrorCodes.PersonNotFound; // inclusive quem criou, que não sai da própria planta
        }

        string? name = await database.Users.Where(a => a.Id == personId).Select(a => a.DisplayName).SingleOrDefaultAsync(cancellationToken);
        database.PlantMembers.Remove(member);
        if (!leaving)
        {
            string? email = await database.Users.Where(a => a.Id == personId).Select(a => a.NormalizedEmail).SingleOrDefaultAsync(cancellationToken);
            database.PlantInvites.RemoveRange(await database.PlantInvites
                .Where(i => i.PlantId == plantId && (i.Code != null || i.CreatedById == personId || i.NormalizedEmail == email))
                .ToListAsync(cancellationToken));
        }

        try
        {
            await database.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return ApiErrorCodes.PersonNotFound; // a conta foi excluída neste meio-tempo
        }

        if (_manager.TryGet(plantId, out PlantInstance? running))
        {
            running.RemoveParticipant(Caller.AccountKey(personId));
            if (leaving)
            {
                running.LogAction(PlantEventKinds.PersonLeft, caller.Author);
            }
            else
            {
                running.LogAction(PlantEventKinds.PersonRemoved, caller.Author, new PlantEventArgument("person", name ?? ""));
            }
        }

        return null;
    }

    /// <summary>Entra numa planta ou numa turma com um código (D94). O convite não diz por que não vale: vencido, revogado e usado dão no mesmo.</summary>
    public async Task<(RedeemedCode? Opened, string? Error)> RedeemAsync(Caller caller, string? text, CancellationToken cancellationToken)
    {
        using (RateLimitLease lease = _codeAttempts.AttemptAcquire(caller.AccountId!.Value))
        {
            if (!lease.IsAcquired)
            {
                return (null, ApiErrorCodes.TooManyAttempts);
            }
        }

        if (InviteCodes.Normalize(text) is not string code)
        {
            return (null, ApiErrorCodes.InviteNotFound);
        }

        if (await _classes.JoinAsync(caller.AccountId!.Value, code, cancellationToken) is { } joined)
        {
            return joined;
        }

        (JoinedPlant? plant, string? error) = await JoinAsync(caller, invites => invites.Where(i => i.Code == code), cancellationToken);
        return (plant is null ? null : new RedeemedCode(RedeemedKinds.Plant, plant.PlantId, plant.Name), error);
    }

    /// <summary>Aceita um convite feito para o e-mail da conta.</summary>
    public Task<(JoinedPlant? Plant, string? Error)> AcceptAsync(Caller caller, Guid inviteId, CancellationToken cancellationToken) =>
        JoinAsync(caller, invites => invites.Where(i => i.Id == inviteId && i.NormalizedEmail != null), cancellationToken);

    /// <summary>Recusa um convite feito para o e-mail da conta.</summary>
    public async Task<bool> DeclineAsync(Guid accountId, Guid inviteId, CancellationToken cancellationToken)
    {
        await using AsyncServiceScope scope = _scopes.CreateAsyncScope();
        AccountsDbContext database = Database(scope);
        return await database.PlantInvites
            .Where(i => i.Id == inviteId && database.Users.Any(a => a.Id == accountId && a.NormalizedEmail == i.NormalizedEmail))
            .ExecuteDeleteAsync(cancellationToken) > 0;
    }

    /// <summary>Convites feitos para o e-mail da conta, de plantas em que ela ainda não está.</summary>
    public async Task<IReadOnlyList<ReceivedInvite>> ReceivedAsync(Guid accountId, CancellationToken cancellationToken)
    {
        DateTimeOffset now = _time.GetUtcNow();
        await using AsyncServiceScope scope = _scopes.CreateAsyncScope();
        AccountsDbContext database = Database(scope);
        return await database.PlantInvites
            .Where(i => database.Users.Any(a => a.Id == accountId && a.NormalizedEmail == i.NormalizedEmail) && (i.ExpiresUtc == null || i.ExpiresUtc > now))
            .Join(database.Plants, i => i.PlantId, p => p.Id, (i, p) => new { Invite = i, Plant = p })
            .Where(x => x.Plant.OwnerId != accountId && !x.Plant.Members.Any(m => m.AccountId == accountId))
            .Join(database.Users, x => x.Invite.CreatedById, a => a.Id, (x, a) => new { x.Invite, x.Plant.Name, InvitedBy = a.DisplayName })
            .OrderByDescending(x => x.Invite.CreatedUtc)
            .Select(x => new ReceivedInvite(x.Invite.Id, x.Name, x.InvitedBy, x.Invite.ExpiresUtc))
            .ToListAsync(cancellationToken);
    }

    /// <summary>O que a exportação da conta leva do compartilhamento (RNF10).</summary>
    public async Task<(IReadOnlyList<ExportedSharedPlant> Shared, IReadOnlyList<PlantInviteInfo> Sent, IReadOnlyList<ReceivedInvite> Received)> ExportAsync(
        Guid accountId, CancellationToken cancellationToken)
    {
        await using AsyncServiceScope scope = _scopes.CreateAsyncScope();
        AccountsDbContext database = Database(scope);
        List<ExportedSharedPlant> shared = await database.PlantMembers
            .Where(m => m.AccountId == accountId)
            .Join(database.Plants, m => m.PlantId, p => p.Id, (m, p) => new { p.Id, p.Name, m.JoinedUtc })
            .OrderBy(x => x.JoinedUtc)
            .Select(x => new ExportedSharedPlant(x.Id, x.Name, x.JoinedUtc))
            .ToListAsync(cancellationToken);
        return (
            shared,
            await InvitesAsync(database, i => i.Where(x => x.CreatedById == accountId), accountId, cancellationToken),
            await ReceivedAsync(accountId, cancellationToken));
    }

    private async Task<(JoinedPlant? Plant, string? Error)> JoinAsync(
        Caller caller, Func<IQueryable<PlantInvite>, IQueryable<PlantInvite>> which, CancellationToken cancellationToken)
    {
        // A trava da conta primeiro: excluir a conta espera a entrada terminar e então tira o acesso.
        Guid accountId = caller.AccountId!.Value;
        using IDisposable account = await _plants.LockAccountAsync(accountId, cancellationToken);
        await using AsyncServiceScope scope = _scopes.CreateAsyncScope();
        AccountsDbContext database = Database(scope);
        if (await which(database.PlantInvites.AsNoTracking()).SingleOrDefaultAsync(cancellationToken) is not { PlantId: Guid plantId })
        {
            return (null, ApiErrorCodes.InviteNotFound);
        }

        using IDisposable plantLock = await _plants.LockPlantAsync(plantId, cancellationToken);
        PlantInvite? invite = await which(database.PlantInvites).SingleOrDefaultAsync(cancellationToken);
        string? email = await database.Users.Where(a => a.Id == accountId).Select(a => a.NormalizedEmail).SingleOrDefaultAsync(cancellationToken);
        if (email is null)
        {
            return (null, ApiErrorCodes.NotSignedIn);
        }

        if (invite is null
            || invite.ExpiresUtc <= _time.GetUtcNow()
            || (invite.NormalizedEmail is string invited && invited != email))
        {
            return (null, ApiErrorCodes.InviteNotFound);
        }

        var plant = await database.Plants
            .Where(p => p.Id == plantId)
            .Select(p => new { p.Name, p.OwnerId, Members = p.Members.Count, Inside = p.Members.Any(m => m.AccountId == accountId) })
            .SingleAsync(cancellationToken);
        var joined = new JoinedPlant(plantId, plant.Name);
        if (plant.OwnerId == accountId || plant.Inside)
        {
            return (joined, null); // já tem acesso: o código de 1 uso continua valendo para outra pessoa
        }

        if (1 + plant.Members >= _options.PeoplePerPlant)
        {
            return (null, ApiErrorCodes.PlantFull);
        }

        database.PlantMembers.Add(new PlantMember { PlantId = plantId, AccountId = accountId, JoinedUtc = _time.GetUtcNow() });
        if (invite.SingleUse)
        {
            database.PlantInvites.Remove(invite);
        }

        try
        {
            if (!await SavedPlants.TrySaveNewAsync(database, cancellationToken))
            {
                return (null, ApiErrorCodes.InviteNotFound); // a planta foi excluída neste meio-tempo
            }
        }
        catch (DbUpdateConcurrencyException)
        {
            return (null, ApiErrorCodes.InviteNotFound); // o convite acabou de deixar de existir
        }

        if (_manager.TryGet(plantId, out PlantInstance? running))
        {
            running.AddParticipant(Caller.AccountKey(accountId));
            running.LogAction(PlantEventKinds.PersonJoined, caller.Author);
        }

        return (joined, null);
    }

    /// <summary>Confere o acesso e o limite de convites, e apaga os vencidos da planta. Devolve o código do erro ou nulo.</summary>
    private async Task<string?> CheckNewInviteAsync(
        AccountsDbContext database, Guid plantId, Guid accountId, CancellationToken cancellationToken, PlantInvite? replacing = null)
    {
        if (!await SavedPlants.Accessible(database, accountId).AnyAsync(p => p.Id == plantId, cancellationToken))
        {
            return await _plants.NotFoundAsync(plantId, accountId, cancellationToken);
        }

        DateTimeOffset now = _time.GetUtcNow();
        Guid? replaced = replacing?.Id;
        await database.PlantInvites.Where(i => i.PlantId == plantId && i.ExpiresUtc <= now && i.Id != replaced).ExecuteDeleteAsync(cancellationToken);
        return await database.PlantInvites.CountAsync(i => i.PlantId == plantId && i.Id != replaced, cancellationToken) >= _options.InvitesPerPlant
            ? ApiErrorCodes.InviteLimit
            : null;
    }

    private async Task<IReadOnlyList<PlantInviteInfo>> InvitesAsync(
        AccountsDbContext database, Func<IQueryable<PlantInvite>, IQueryable<PlantInvite>> which, Guid accountId, CancellationToken cancellationToken)
    {
        DateTimeOffset now = _time.GetUtcNow();
        var rows = await which(database.PlantInvites)
            .Where(i => i.ExpiresUtc == null || i.ExpiresUtc > now)
            .Join(database.Users, i => i.CreatedById, a => a.Id, (i, a) => new { Invite = i, a.DisplayName })
            .OrderByDescending(x => x.Invite.CreatedUtc)
            .AsNoTracking()
            .ToListAsync(cancellationToken);
        return [.. rows.Select(x => new PlantInviteInfo(
            x.Invite.Id,
            x.Invite.Code is string code ? InviteCodes.Format(code) : null,
            x.Invite.CreatedById == accountId ? x.Invite.Email : null,
            x.Invite.SingleUse,
            x.DisplayName,
            x.Invite.CreatedUtc,
            x.Invite.ExpiresUtc))];
    }

    /// <summary>Registra a ação no log da planta, se ela está em execução: o log é só da sessão (D83).</summary>
    private void Log(Guid plantId, string kind, Caller caller, params PlantEventArgument[] arguments)
    {
        if (_manager.TryGet(plantId, out PlantInstance? running))
        {
            running.LogAction(kind, caller.Author, arguments);
        }
    }

    private static PlantEventArgument By(PlantInvite invite) => new("by", invite.Code is null ? "email" : "code");

    private static PartitionedRateLimiter<Guid> PerAccount(int permits, TimeSpan window) =>
        PartitionedRateLimiter.Create<Guid, Guid>(account => RateLimitPartition.GetFixedWindowLimiter(account, _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = permits,
            Window = window,
        }));

    private static AccountsDbContext Database(AsyncServiceScope scope) => scope.ServiceProvider.GetRequiredService<AccountsDbContext>();
}
