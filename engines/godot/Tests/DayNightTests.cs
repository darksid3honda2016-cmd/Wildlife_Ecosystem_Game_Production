// S2-M2 part 2: day/night activity.
using System.Collections.Generic;
using System.Linq;
using Wildlife.Sim;
using Xunit;

namespace Wildlife.Sim.Tests;

public class DayNightTests
{
    const double Dt = 1.0 / 30;
    static readonly List<SpeciesDef> Species = Repo.Species();
    static readonly WorldDef Meadow = Repo.World("meadow_01");
    static SpeciesDef Sp(string id) => Species.Single(s => s.Id == id);
    static World At(double hour)
    {
        var w = new World(Species, Meadow, 3);
        var c = Meadow.DayNight!;
        w.Time = ((hour - c.StartHour + 24) % 24) / 24 * c.DayLengthSeconds;
        w.Player = new V2(-28, 18);
        return w;
    }
    static Needs Calm => new() { Hunger = 0.2, Thirst = 0.2, Fatigue = 0.05 };

    [Fact]
    public void Clock_runs_from_world_data()
    {
        var w = new World(Species, Meadow, 1);
        Assert.Equal(Meadow.DayNight!.StartHour, w.Hour, 6);
        w.Time = Meadow.DayNight.DayLengthSeconds / 2;
        Assert.Equal((Meadow.DayNight.StartHour + 12) % 24, w.Hour, 6);
        Assert.Equal(1, w.Day);
        Assert.True(At(13).Daylight > 0.99 && At(1).Daylight < 0.26);
    }

    [Theory]
    [InlineData("butterfly", 13, true)] [InlineData("butterfly", 23, false)]
    [InlineData("fox", 2, true)] [InlineData("fox", 13, false)]
    [InlineData("rabbit", 6, true)] [InlineData("rabbit", 13, false)]
    public void Active_windows_including_midnight_wrap(string id, double hour, bool active) =>
        Assert.Equal(active, Creature.ActiveAt(Sp(id), hour));

    [Fact]
    public void Inactive_animals_rest_and_stay_resting_until_active()
    {
        var w = At(23);
        var b = new Creature("b", Sp("butterfly"), new V2(-2, -6), Calm);
        w.Creatures = new() { b };
        var states = new HashSet<string>();
        for (int i = 0; i < 20 / Dt; i++) { w.Step(Dt, V2.Zero); states.Add(b.State); }
        Assert.Equal("rest", b.State);
        Assert.DoesNotContain("roam", states);
    }

    [Fact]
    public void Animals_wake_when_their_active_window_starts()
    {
        var w = At(7.9);
        var b = new Creature("b", Sp("butterfly"), new V2(-2, -6), Calm) { State = "rest" };
        w.Creatures = new() { b };
        var woke = false;
        for (int i = 0; i < 40 / Dt && !woke; i++) { w.Step(Dt, V2.Zero); woke = b.State != "rest"; }
        Assert.True(w.Hour >= 8);
        Assert.True(woke);
    }

    [Fact]
    public void Urgent_hunger_overrides_resting()
    {
        var w = At(13); // rabbit inactive midday
        var r = new Creature("r", Sp("rabbit"), new V2(6, -6), new Needs { Hunger = 0.95, Thirst = 0, Fatigue = 0 });
        w.Creatures = new() { r };
        var fed = false;
        for (int i = 0; i < 30 / Dt; i++) { w.Step(Dt, V2.Zero); fed |= r.State == "feed"; }
        Assert.True(fed);
    }

    [Fact]
    public void Threats_still_wake_resting_animals()
    {
        var w = At(13);
        var r = new Creature("r", Sp("rabbit"), new V2(6, -6), Calm) { State = "rest" };
        w.Creatures = new() { r };
        w.Player = new V2(7, -6);
        w.Step(Dt, V2.Zero);
        Assert.Contains(r.State, new[] { "flee", "alert" });
    }
}
