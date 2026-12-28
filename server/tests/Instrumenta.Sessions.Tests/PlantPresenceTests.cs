namespace Instrumenta.Sessions.Tests;

public class PlantPresenceTests
{
    [Fact]
    public void EachPersonCountsOnce_AndLeavesWithTheLastPage()
    {
        var time = new ManualTimeProvider();
        var presence = new PlantPresence(time);
        IDisposable ana = presence.Enter("a", "Ana");
        time.Advance(TimeSpan.FromSeconds(1));
        IDisposable bia = presence.Enter("b", "Bia");
        IReadOnlyList<PresentPerson> both = presence.People;
        IDisposable second = presence.Enter("a", "Ana");
        Assert.Same(both, presence.People); // outra aba não muda quem está
        Assert.Equal(["Ana", "Bia"], both.Select(p => p.Name));

        ana.Dispose();
        ana.Dispose(); // sair duas vezes não tira a outra aba
        Assert.Same(both, presence.People);
        second.Dispose();
        Assert.Equal(["Bia"], presence.People.Select(p => p.Name));
        bia.Dispose();
        Assert.Empty(presence.People);
    }
}
