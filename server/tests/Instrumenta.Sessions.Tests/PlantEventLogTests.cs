namespace Instrumenta.Sessions.Tests;

/// <summary>Etapa 8: o log de comunicação guarda os últimos eventos, em ordem, e agrupa as repetições.</summary>
public class PlantEventLogTests
{
    private static readonly PlantEventArgument Address = new("address", "10.0.0.9");

    [Fact]
    public void RepeatedExceptions_AreGrouped_AndMovedToTheEnd_WithANewSequence()
    {
        var time = new ManualTimeProvider();
        var log = new PlantEventLog(time);
        PlantEvent first = log.Add(PlantEventKinds.ModbusException, Address, new("code", "2"));
        log.Add(PlantEventKinds.ConnectionAuthorized, Address);
        time.Advance(TimeSpan.FromSeconds(5));

        PlantEvent grouped = log.Add(PlantEventKinds.ModbusException, Address, new("code", "2"));

        Assert.Equal(first.Id, grouped.Id);
        Assert.Equal(2, grouped.Count);
        Assert.Equal(first.FirstUtc, grouped.FirstUtc);
        Assert.Equal(first.FirstUtc.AddSeconds(5), grouped.TimeUtc);
        Assert.Equal(3, grouped.Sequence);
        Assert.Equal([PlantEventKinds.ConnectionAuthorized, PlantEventKinds.ModbusException], log.All().Select(e => e.Kind));
        Assert.Equal([grouped], log.Since(2));
    }

    [Fact]
    public void DifferentArguments_OrEventsOutsideTheWindow_OrOtherKinds_AreNotGrouped()
    {
        var time = new ManualTimeProvider();
        var log = new PlantEventLog(time);
        log.Add(PlantEventKinds.ModbusException, Address, new("code", "2"));
        log.Add(PlantEventKinds.ModbusException, Address, new("code", "3"));
        time.Advance(PlantEventLog.GroupingWindow);
        log.Add(PlantEventKinds.ModbusException, Address, new("code", "3"));
        log.Add(PlantEventKinds.SettingChanged, new PlantEventArgument("setting", "unitId"));
        log.Add(PlantEventKinds.SettingChanged, new PlantEventArgument("setting", "unitId"));

        Assert.Equal(5, log.All().Count);
        Assert.All(log.All(), e => Assert.Equal(1, e.Count));
        Assert.Equal(5, log.LastSequence);
    }

    [Fact]
    public void OnlyTheLastEventsAreKept()
    {
        var log = new PlantEventLog(new ManualTimeProvider());
        for (int i = 0; i < PlantEventLog.ActionCapacity + 20; i++)
        {
            log.Add(PlantEventKinds.SettingChanged, new PlantEventArgument("new", i.ToString(System.Globalization.CultureInfo.InvariantCulture)));
        }

        IReadOnlyList<PlantEvent> events = log.All();
        Assert.Equal(PlantEventLog.ActionCapacity, events.Count);
        Assert.Equal("20", events[0].Arguments[0].Value);
        Assert.Equal(PlantEventLog.ActionCapacity + 20, events[^1].Sequence);
        Assert.Empty(log.Since(log.LastSequence));
    }

    /// <summary>D83: um mestre que reconecta sem parar não apaga o que as pessoas fizeram, nem o contrário.</summary>
    [Fact]
    public void ActionsAndModbusEvents_HaveTheirOwnSpace()
    {
        var log = new PlantEventLog(new ManualTimeProvider());
        log.Add(PlantEventKinds.Paused, new PlantEventArgument("author", "Ana"));
        for (int i = 0; i < 3 * PlantEventLog.Capacity; i++)
        {
            log.Add(PlantEventKinds.ConnectionAuthorized, Address);
        }

        log.Add(PlantEventKinds.Resumed, new PlantEventArgument("author", "Ana"));
        IReadOnlyList<PlantEvent> events = log.All();
        Assert.Equal(PlantEventLog.Capacity + 2, events.Count);
        Assert.Equal((PlantEventKinds.Paused, PlantEventKinds.Resumed), (events[0].Kind, events[^1].Kind));
        Assert.Equal(events.OrderBy(e => e.Sequence), events);
    }

    /// <summary>Arrastar o controle de um distúrbio é uma ação só, com o último valor.</summary>
    [Fact]
    public void DraggingADisturbance_IsOneLine_PerPersonAndPause()
    {
        var time = new ManualTimeProvider();
        var log = new PlantEventLog(time);
        PlantEvent Change(string value, string author) => log.Add(
            PlantEventKinds.DisturbanceChanged, new("signal", "FV-103_command"), new("value", value), new("author", author));

        PlantEvent first = Change("50", "Ana");
        time.Advance(TimeSpan.FromSeconds(1));
        Change("55", "Ana");
        time.Advance(TimeSpan.FromSeconds(1));
        PlantEvent dragged = Change("60", "Ana");
        Assert.Equal((first.Id, 3L, 1), (dragged.Id, dragged.Sequence, dragged.Count));
        Assert.Equal("60", Assert.Single(log.All()).Arguments[1].Value);

        Change("65", "Bia"); // outra pessoa
        time.Advance(PlantEventLog.DragWindow);
        Change("70", "Bia"); // outra vez
        log.Add(PlantEventKinds.Paused, new PlantEventArgument("author", "Bia"));
        Change("75", "Bia"); // depois de outra ação
        Assert.Equal(["60", "65", "70", "75"], log.All().Where(e => e.Kind == PlantEventKinds.DisturbanceChanged).Select(e => e.Arguments[1].Value));
    }
}
