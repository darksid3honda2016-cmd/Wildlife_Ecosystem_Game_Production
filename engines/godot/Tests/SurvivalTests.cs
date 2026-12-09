using System.Collections.Generic;
using System.Linq;
using Wildlife.Sim;
using Xunit;

namespace Wildlife.Sim.Tests;

public class SurvivalTests
{
    const double Dt = 1.0 / 30;
    static readonly List<SpeciesDef> Species = Repo.Species();
    static readonly WorldDef Meadow = Repo.World("meadow_01");
    static World Fresh() { var w = new World(Species, Meadow, 1); w.Creatures.Clear(); w.PopT = double.MinValue; return w; }
    static void Run(World w, double s, V2 mv = default) { for (double t = 0; t < s; t += Dt) w.Step(Dt, mv); }

    [Fact]
    public void Hunger_and_thirst_drain_then_hurt()
    {
        var w = Fresh();
        w.Vitals.Hunger = 1; w.Vitals.Thirst = 1;
        Run(w, 30);
        Assert.Equal(0, w.Vitals.Hunger); Assert.Equal(0, w.Vitals.Thirst);
        Assert.True(w.Vitals.Health < 100);
        Assert.Contains(w.Events, e => e.Contains("hungry"));
    }

    [Fact]
    public void Drink_at_pond_and_eat_berries()
    {
        var w = Fresh();
        var pond = Meadow.Zones.Single(z => z.Id == "pond").Shape;
        w.Player = pond.Center + new V2(pond.R + 1.0, 0); w.Vitals.Thirst = 20;
        Assert.Equal("drink", w.AvailableAction()?.Type);
        w.Act(); Assert.True(w.Vitals.Thirst > 50);
        w.Player = new V2(0, -16); w.Inventory["berries"] = 1; w.Vitals.Hunger = 30;
        Assert.Equal("eat", w.AvailableAction()?.Type);
        w.Act(); Assert.Equal(0, w.Inventory["berries"]); Assert.True(w.Vitals.Hunger > 50);
    }

    [Fact]
    public void Night_cold_is_fixed_by_a_campfire()
    {
        var w = Fresh();
        var c = Meadow.DayNight!;
        w.Time = ((1 - c.StartHour + 24) % 24) / 24 * c.DayLengthSeconds; // 1 am
        w.Player = new V2(0, -16);
        Run(w, 40);
        Assert.True(w.Vitals.Temp < Survival.ColdBelow + 8);
        w.Inventory["sticks"] = 3;
        Assert.True(Survival.BuildCampfire(w));
        w.Player = w.Campfires[0].Pos + new V2(0, -1.5);
        Run(w, 40);
        Assert.True(w.Vitals.Temp > 55);
    }

    [Fact]
    public void Sprint_is_faster_and_tires()
    {
        var w = Fresh(); w.Player = new V2(0, -16);
        w.Sprint = true; Run(w, 2, new V2(1, 0));
        Assert.True(w.PlayerVel.Length > World.PlayerSpeed * 1.3);
        Assert.True(w.Vitals.Energy < 100);
    }

    [Fact]
    public void Collapse_respawns_with_partial_vitals()
    {
        var w = Fresh(); w.Player = new V2(10, 0); w.Vitals.Health = 0.01; w.Vitals.Hunger = 0;
        Run(w, 0.5);
        Assert.Equal(60, w.Vitals.Health, 0);
        Assert.Contains(w.Events, e => e.Contains("collapsed"));
    }

    [Fact]
    public void Vitals_and_fires_survive_save()
    {
        var w = Fresh(); w.Vitals.Hunger = 42; w.Inventory["sticks"] = 3; w.Player = new V2(0, -16); Survival.BuildCampfire(w);
        var w2 = Fresh();
        Assert.Null(Save.Apply(w2, Save.Serialize(w)));
        Assert.Equal(42, w2.Vitals.Hunger, 3); Assert.Single(w2.Campfires);
    }
}
