using System.Collections.Generic;
using System.Linq;
using Wildlife.Sim;
using Xunit;

namespace Wildlife.Sim.Tests;

public class CraftingTests
{
    static readonly List<SpeciesDef> Species = Repo.Species();
    static readonly WorldDef Meadow = Repo.World("meadow_01");
    static World Fresh() { var w = new World(Species, Meadow, 1); w.Creatures.Clear(); w.PopT = double.MinValue; return w; }

    [Fact]
    public void Craft_axe_at_workbench_then_chop_wood()
    {
        var w = Fresh();
        w.Inventory["sticks"] = 3; w.Inventory["stone"] = 2;
        w.Player = Crafting.Workbench(w)!.Value;
        Assert.Equal("craft_menu", w.AvailableAction()?.Type);
        Assert.True(Crafting.Craft(w, "axe"));
        Assert.Equal(100, w.Tools["axe"]);
        Assert.False(Crafting.Craft(w, "axe")); // already owned
        var tree = Meadow.Objects.First(o => o.Type == "tree");
        w.Player = tree.Pos + new V2(tree.R + 0.6, 0);
        Assert.Equal("chop", w.AvailableAction()?.Type);
        w.Act();
        Assert.Equal(1, w.Inventory["wood"]);
        Assert.True(w.Tools["axe"] < 100);
    }

    [Fact]
    public void Stock_runs_out_and_regrows()
    {
        var w = Fresh(); w.Tools["pickaxe"] = 100;
        var rock = Meadow.Objects.First(o => o.Type == "rock");
        w.Player = rock.Pos + new V2(rock.R + 0.6, 0);
        for (int i = 0; i < 3; i++) Assert.NotNull(w.Act());
        Assert.False(w.AvailableAction()!.Enabled);
        for (int i = 0; i < 61 * 30; i++) w.Step(1.0 / 30, V2.Zero);
        Assert.True(w.AvailableAction()!.Enabled);
    }

    [Fact]
    public void Fish_cook_and_eat()
    {
        var w = Fresh(); w.Tools["rod"] = 100;
        var pond = Meadow.Zones.Single(z => z.Id == "pond").Shape;
        w.Player = pond.Center + new V2(pond.R + 1.0, 0); w.Vitals.Thirst = 100;
        for (int i = 0; i < 20 && w.Inventory.GetValueOrDefault("fish") == 0; i++) { w.Time = w.FishReadyAt; w.Act(); }
        Assert.True(w.Inventory["fish"] > 0);
        w.Inventory["sticks"] = 3; w.Player = new V2(0, -16); Survival.BuildCampfire(w);
        w.Player = w.Campfires[0].Pos + new V2(1.5, 0);
        Assert.Equal("cook", w.AvailableAction()?.Type);
        w.Act(); Assert.Equal(1, w.Inventory["cooked_fish"]);
        w.Player = new V2(0, -16); w.Vitals.Hunger = 20;
        Assert.Equal("Eat cooked fish", w.AvailableAction()?.Label);
        w.Act(); Assert.Equal(60, w.Vitals.Hunger, 0);
    }

    [Fact]
    public void Tools_wear_out_break_and_repair()
    {
        var w = Fresh(); w.Tools["shovel"] = 9;
        w.Player = new V2(0, -16); w.Vitals.Hunger = 50; w.Vitals.Thirst = 100;
        Assert.Equal("dig", w.AvailableAction()?.Type);
        w.Act(); Assert.Equal(1, w.Vitals.Hunger > 0 ? w.Inventory["roots"] : 0);
        w.Tools["axe"] = 40; w.Inventory["stone"] = 1; w.Inventory["wood"] = 1;
        w.Player = Crafting.Anvil(w)!.Value;
        Assert.Equal("repair", w.AvailableAction()?.Type);
        w.Act(); Assert.Equal(100, w.Tools["axe"]);
        w.Tools["axe"] = 5; w.Player = Meadow.Objects.First(o => o.Type == "tree").Pos + new V2(Meadow.Objects.First(o => o.Type == "tree").R + 0.6, 0);
        w.Act(); Assert.False(w.Tools.ContainsKey("axe"));
        Assert.Contains(w.Events, e => e.Contains("broke"));
    }

    [Fact]
    public void Tools_survive_save()
    {
        var w = Fresh(); w.Tools["bow"] = 70;
        var w2 = Fresh(); Assert.Null(Save.Apply(w2, Save.Serialize(w)));
        Assert.Equal(70, w2.Tools["bow"], 3);
    }

    [Fact]
    public void Bow_shot_locks_movement_until_animation_ends()
    {
        var w = Fresh(); w.Tools["bow"] = 100;
        var tg = Crafting.Target(w)!.Value; w.Player = tg + new V2(-4, 0); w.Vitals.Thirst = 100; w.Vitals.Hunger = 100;
        Assert.Equal("shoot", w.AvailableAction()?.Type);
        w.Act(); var at = w.Player;
        for (int i = 0; i < 20; i++) w.Step(1.0 / 30, new V2(0, 1));
        Assert.True(w.Player.DistanceTo(at) < 0.01);
        for (int i = 0; i < 60; i++) w.Step(1.0 / 30, new V2(0, 1));
        Assert.True(w.Player.DistanceTo(at) > 1);
        Assert.InRange(w.ShotResult, 0, 2);
    }
}
