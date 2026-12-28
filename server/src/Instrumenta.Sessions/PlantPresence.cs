namespace Instrumenta.Sessions;

/// <summary>Uma pessoa com a página da planta aberta.</summary>
/// <param name="Key">Conta ou visitante.</param>
/// <param name="Name">Nome de exibição; nulo para visitantes.</param>
/// <param name="SinceUtc">Quando abriu a primeira das páginas que tem abertas.</param>
/// <param name="Observing">Se só observa: o professor da turma (D91).</param>
public sealed record PresentPerson(string Key, string? Name, DateTimeOffset SinceUtc, bool Observing = false);

/// <summary>
/// Quem está com a planta aberta agora (Etapa 11). Várias abas da mesma pessoa contam uma vez. Thread-safe.
/// </summary>
public sealed class PlantPresence(TimeProvider time)
{
    private readonly Lock _gate = new();
    private readonly Dictionary<string, (PresentPerson Person, int Pages)> _people = new(StringComparer.Ordinal);
    private IReadOnlyList<PresentPerson> _current = [];

    /// <summary>
    /// Pessoas presentes, na ordem em que chegaram. A lista é trocada por outra só quando alguém entra ou sai: comparar
    /// a referência basta para saber se mudou.
    /// </summary>
    public IReadOnlyList<PresentPerson> People
    {
        get
        {
            lock (_gate)
            {
                return _current;
            }
        }
    }

    /// <summary>Abre uma página; descartar o objeto devolvido a fecha.</summary>
    public IDisposable Enter(string key, string? name, bool observing = false)
    {
        ArgumentNullException.ThrowIfNull(key);
        lock (_gate)
        {
            if (_people.TryGetValue(key, out (PresentPerson Person, int Pages) entry))
            {
                _people[key] = (entry.Person, entry.Pages + 1);
            }
            else
            {
                _people[key] = (new PresentPerson(key, name, time.GetUtcNow(), observing), 1);
                RefreshLocked();
            }
        }

        return new Page(this, key);
    }

    private void Leave(string key)
    {
        lock (_gate)
        {
            (PresentPerson person, int pages) = _people[key];
            if (pages > 1)
            {
                _people[key] = (person, pages - 1);
                return;
            }

            _people.Remove(key);
            RefreshLocked();
        }
    }

    private void RefreshLocked() =>
        _current = [.. _people.Values.Select(p => p.Person).OrderBy(p => p.SinceUtc).ThenBy(p => p.Key, StringComparer.Ordinal)];

    private sealed class Page(PlantPresence owner, string key) : IDisposable
    {
        private int _left;

        public void Dispose()
        {
            if (Interlocked.Exchange(ref _left, 1) == 0)
            {
                owner.Leave(key);
            }
        }
    }
}
