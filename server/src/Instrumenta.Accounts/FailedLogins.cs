using System.Collections.Concurrent;

namespace Instrumenta.Accounts;

/// <summary>
/// Conta as senhas erradas por e-mail. Vale igual para e-mails com e sem conta, para a recusa não revelar quem tem
/// conta (o bloqueio do Identity só existe para contas). Contar por par de e-mail e IP impede que um terceiro
/// bloqueie o dono só errando a senha dele; o limite geral por e-mail segura tentativas espalhadas por muitos IPs.
/// </summary>
public sealed class FailedLogins(AccountsOptions options, TimeProvider time)
{
    /// <summary>Quantas vezes o limite de um IP vale para todos os IPs juntos.</summary>
    public const int AllAddressesFactor = 20;

    private const int PruneAbove = 1000;

    private readonly ConcurrentDictionary<string, Entry> _entries = new(StringComparer.Ordinal);

    private sealed record Entry(int Count, DateTimeOffset ExpiresUtc);

    public bool IsBlocked(string email, string address) =>
        Count(PairKey(email, address)) >= options.Limits.MaxFailedPasswords
        || Count(Key(email)) >= options.Limits.MaxFailedPasswords * AllAddressesFactor;

    public void Failed(string email, string address)
    {
        DateTimeOffset now = time.GetUtcNow();
        if (_entries.Count > PruneAbove)
        {
            foreach ((string key, Entry entry) in _entries)
            {
                if (entry.ExpiresUtc <= now)
                {
                    _entries.TryRemove(new KeyValuePair<string, Entry>(key, entry));
                }
            }
        }

        foreach (string key in new[] { PairKey(email, address), Key(email) })
        {
            _entries.AddOrUpdate(
                key,
                _ => new Entry(1, now + options.Limits.LockoutDuration),
                (_, old) => new Entry(old.ExpiresUtc <= now ? 1 : old.Count + 1, now + options.Limits.LockoutDuration));
        }
    }

    /// <summary>Esquece as falhas do par depois de um login certo.</summary>
    public void Succeeded(string email, string address) => _entries.TryRemove(PairKey(email, address), out _);

    private int Count(string key) =>
        _entries.TryGetValue(key, out Entry? entry) && entry.ExpiresUtc > time.GetUtcNow() ? entry.Count : 0;

    private static string Key(string email) => email.ToUpperInvariant();

    private static string PairKey(string email, string address) => $"{Key(email)}\n{address}";
}
