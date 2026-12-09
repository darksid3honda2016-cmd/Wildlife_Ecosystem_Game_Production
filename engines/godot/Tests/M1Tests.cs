// S2-M1 parity tests: restoration growth, wildlife response, hide, objective chain, save/load (mirrors Three.js tests).
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using Wildlife.Sim;
using Xunit;

namespace Wildlife.Sim.Tests;

public class M1Tests
{
    const double Dt = 1.0 / 30;
    static readonly List<SpeciesDef> Species = Repo.Species();
    static readonly WorldDef Meadow = Repo.World("meadow_01");
    static readonly ZoneDef Deg = Meadow.Zones.Single(z => z.Id == "degraded_patch");
    static readonly BuildSiteDef Site = Meadow.BuildSites[0];
    static readonly double Grow = Deg.Restoration!.GrowSeconds;
    static readonly V2[] Spots = Enumerable.Range(0, 4).Select(i => Deg.Shape.Center + new V2(Math.Cos(i * Math.PI / 2), Math.Sin(i * Math.PI / 2)) * 2.5).ToArray();
    static World Fresh(uint seed = 42) => new(Species, Meadow, seed);
    static void Tick(World w, double seconds = Dt) { for (double t = 0; t < seconds - 1e-9; t += Dt) w.Step(Dt, V2.Zero); }
    static SpeciesDef Sp(string id) => Species.Single(s => s.Id == id);

    static void PlantAll(World w, bool grow = true)
    {
        w.Inventory["seeds"] = 4;
        foreach (var p in Spots) { w.Player = p; Tick(w); Assert.Equal("plant", w.Act()?.Type); }
        if (grow) Tick(w, Grow + 1);
    }

    [Fact]
    public void Plant_requires_item_and_spacing_and_grows_over_time()
    {
        var w = Fresh();
        w.Player = Spots[0]; Tick(w);
        Assert.Equal(new PlayerAction("plant", "Need seeds", false, Zone: w.Def.Zones.Single(z => z.Id == Deg.Id)), w.AvailableAction());
        w.Inventory["seeds"] = 2;
        Assert.Equal("plant", w.Act()?.Type);
        Assert.Equal(0, w.RestorationProgress(Deg.Id));
        Assert.Equal("Move to bare ground", w.AvailableAction()!.Label);
        Assert.Null(w.Act());
        Tick(w, Grow / 2);
        Assert.InRange(w.RestorationProgress(Deg.Id), 0.12, 0.13);
    }

    [Fact]
    public void Completion_fires_only_when_fully_grown_and_improves_habitat()
    {
        var w = Fresh();
        var before = w.Env.Suitability(Sp("rabbit").HabitatPreference, Deg.Shape.Center);
        var flowers = w.Def.Objects.Count(o => o.Type == "flowers");
        PlantAll(w, grow: false);
        Assert.Null(w.AvailableAction());
        Tick(w, Grow / 2);
        Assert.Empty(w.Restored);
        Tick(w, Grow / 2 + 1);
        Assert.Equal(1, w.RestorationProgress(Deg.Id));
        Assert.Equal(new[] { Deg.Id }, w.Restored);
        Assert.Equal(flowers + 4, w.Def.Objects.Count(o => o.Type == "flowers"));
        Assert.True(w.Env.Suitability(Sp("rabbit").HabitatPreference, Deg.Shape.Center) > before + 0.25);
    }

    [Fact]
    public void Wildlife_uses_restored_patch()
    {
        int RoamInside(World w)
        {
            var rng = new Rng(3); int inside = 0;
            for (int k = 0; k < 200; k++)
            {
                var c = new Creature("r", Sp("rabbit"), Deg.Shape.Center + new V2(Deg.Shape.R, 0), new Needs { Hunger = 0, Thirst = 0, Fatigue = 0 }) { StateTime = 99, Timer = 0 };
                c.Update(Dt, Array.Empty<Threat>(), w.Env, rng);
                if (c.Target is V2 t && t.DistanceTo(Deg.Shape.Center) < Deg.Shape.R) inside++;
            }
            return inside;
        }
        var w0 = Fresh(1); var w1 = Fresh(1); PlantAll(w1);
        Assert.True(RoamInside(w1) > RoamInside(w0) * 2 + 10);
        var b = new Creature("b", Sp("butterfly"), Deg.Shape.Center, new Needs { Hunger = 0.9, Thirst = 0, Fatigue = 0 });
        w1.Creatures = new() { b }; w1.Player = new V2(28, 18);
        var fed = false;
        for (int i = 0; i < 20 / Dt; i++) { w1.Step(Dt, V2.Zero); if (b.State == "feed" && b.Pos.DistanceTo(Deg.Shape.Center) < Deg.Shape.R) fed = true; }
        Assert.True(fed);
    }

    [Fact]
    public void Hide_costs_sticks_and_conceals_player()
    {
        var w = Fresh(1);
        w.Player = Site.Pos; Tick(w);
        Assert.False(w.AvailableAction()!.Enabled);
        w.Inventory["sticks"] = 5;
        Assert.Equal("build", w.Act()?.Type);
        Assert.Equal(1, w.Inventory["sticks"]);
        var r = new Creature("r", Sp("rabbit"), Site.Pos + new V2(5, 1), new Needs { Hunger = 0, Thirst = 0, Fatigue = 0 });
        w.Creatures = new() { r };
        Tick(w, 3);
        Assert.True(w.Hidden);
        Assert.DoesNotContain(r.State, new[] { "alert", "flee" });
        w.Player = Site.Pos + new V2(2.5, 0);
        for (int i = 0; i < 10; i++) w.Step(Dt, V2.Zero);
        Assert.Contains(r.State, new[] { "alert", "flee" });
    }

    [Fact]
    public void Objective_chain_completes_in_order()
    {
        var w = Fresh(1);
        string? Id() => w.Objective < w.Def.Objectives.Count ? w.Def.Objectives[w.Objective].Id : null;
        Assert.Equal("explore", Id());
        w.Discovered.AddRange(new[] { "pond", "landmark_oak", "degraded_patch" }); Tick(w);
        Assert.Equal("species", Id());
        Assert.Contains("still to find", w.ObjectiveStatus()!.Value.Text);
        w.SeenSpecies.AddRange(new[] { "rabbit", "deer", "fox", "butterfly" }); Tick(w);
        Assert.Equal("seeds", Id());
        foreach (var r in w.Resources.Where(r => r.Kind == "seeds")) while (r.Amount > 0 && w.Gathered.GetValueOrDefault("seeds") < 4) { w.Player = r.Pos; Tick(w); w.Act(); }
        Tick(w); Assert.Equal("restore", Id());
        w.Inventory["seeds"] = 4;
        foreach (var p in Spots) { w.Player = p; Tick(w); w.Act(); }
        Assert.Contains("growing", w.ObjectiveStatus()!.Value.Text);
        Tick(w, Grow + 1); Assert.Equal("sticks", Id());
        foreach (var r in w.Resources.Where(r => r.Kind == "sticks")) while (r.Amount > 0) { w.Player = r.Pos; Tick(w); w.Act(); }
        Tick(w); Assert.Equal("hide", Id());
        w.Player = Site.Pos; Tick(w); w.Act(); Tick(w);
        Assert.Equal("watch", Id());
        w.Creatures = new() { new Creature("r", Sp("rabbit"), Site.Pos + new V2(6, 2), new Needs { Hunger = 0, Thirst = 0, Fatigue = 0 }) };
        Tick(w, 6);
        Assert.Equal("explore2", Id());
        w.Discovered.AddRange(new[] { "reed_pond", "forest_east" }); Tick(w); Assert.Equal("species2", Id());
        w.SeenSpecies.AddRange(new[] { "frog", "heron", "squirrel", "owl" }); Tick(w); Assert.Equal("reeds", Id());
        w.Inventory["seeds"] = 3;
        foreach (var dx in new[] { -2.2, 0, 2.2 }) { w.Player = new V2(55 + dx, -1); Tick(w); w.Act(); }
        Tick(w, 26); Assert.Equal("hide2", Id());
        w.Inventory["sticks"] = 4; w.Player = w.Def.BuildSites.Single(b => b.Id == "pond_hide_site").Pos; Tick(w); w.Act(); Tick(w);
        Assert.Null(w.ObjectiveStatus());
        Assert.Contains("All objectives complete!", w.Events);
    }

    [Fact]
    public void World_has_enough_resources_for_chain()
    {
        Assert.True(Meadow.Resources.Where(r => r.Kind == "seeds").Sum(r => r.Amount) >= Deg.Restoration!.Steps);
        Assert.True(Meadow.Resources.Where(r => r.Kind == "sticks").Sum(r => r.Amount) >= Site.Cost["sticks"]);
    }

    // ---------- save ----------
    static World Progressed()
    {
        var w = Fresh();
        w.Discovered.AddRange(new[] { "pond", "landmark_oak", "degraded_patch" });
        w.Inventory["sticks"] = 2; w.Gathered["sticks"] = 2;
        w.Resources[0].Amount = 1;
        PlantAll(w);
        w.Player = new V2(3, -15);
        return w;
    }

    [Fact]
    public void Save_round_trips()
    {
        var a = Progressed();
        var b = Fresh();
        Assert.Null(Save.Apply(b, Save.Serialize(a)));
        Assert.Equal(a.Player, b.Player);
        Assert.Equal(a.Inventory.Where(kv => kv.Value > 0), b.Inventory.Where(kv => kv.Value > 0));
        Assert.Equal(1, b.Resources[0].Amount);
        Assert.Equal(a.Objective, b.Objective);
        Assert.Equal(1, b.RestorationProgress(Deg.Id));
        Assert.Equal(a.Def.Objects.Count(o => o.Type == "flowers"), b.Def.Objects.Count(o => o.Type == "flowers"));
        foreach (var c in a.Creatures) { var d = b.Creatures.Single(x => x.Id == c.Id); Assert.True(d.Pos.DistanceTo(c.Pos) < 1e-9); Assert.Equal(c.Needs.Hunger, d.Needs.Hunger, 9); }
        Assert.Empty(b.Events);
    }

    [Fact]
    public void Save_mid_growth_keeps_growing()
    {
        var a = Fresh(); PlantAll(a, grow: false); Tick(a, 5);
        var pa = a.RestorationProgress(Deg.Id);
        Assert.InRange(pa, 0.01, 0.99);
        var b = Fresh(); Save.Apply(b, Save.Serialize(a));
        Assert.Equal(pa, b.RestorationProgress(Deg.Id), 6);
        Assert.Empty(b.Restored);
        Tick(b, 30);
        Assert.Equal(new[] { Deg.Id }, b.Restored);
    }

    [Theory]
    [InlineData("{broken json", "corrupted")]
    [InlineData("\"garbage\"", "not a save")]
    [InlineData("{\"saveVersion\":99,\"worldId\":\"meadow_01\"}", "newer")]
    [InlineData("{\"saveVersion\":1,\"worldId\":\"other\"}", "different world")]
    public void Save_rejects_bad_input(string json, string reason)
    {
        Assert.Contains(reason, Save.Apply(Fresh(), json));
    }

    [Fact]
    public void Save_tolerates_malformed_fields()
    {
        var w = Fresh();
        var json = """
        {"saveVersion":1,"worldId":"meadow_01","player":{"x":"NaN"},"inventory":{"seeds":-5,"sticks":2,"bogus":"x"},
         "resources":{"berry_bush_1":999,"nope":1},"plantings":{"degraded_patch":[{"x":1},{"x":-4,"y":-12}],"not_a_zone":[]},
         "built":["hide_site","fake"],"objective":999,"creatures":[{"id":"rabbit_1","x":1e999,"y":0},"junk"]}
        """;
        Assert.Null(Save.Apply(w, json));
        Assert.Equal(new V2(0, -16), w.Player);
        Assert.Equal(new Dictionary<string, int> { ["sticks"] = 2 }, w.Inventory);
        Assert.Equal(3, w.Resources.Single(r => r.Id == "berry_bush_1").Amount);
        Assert.Single(w.Plantings["degraded_patch"]);
        Assert.Equal(new[] { "hide_site" }, w.Built);
        Assert.Equal(Meadow.Objectives.Count, w.Objective);
        Tick(w, 2);
        Assert.All(w.Creatures, c => Assert.True(c.Pos.IsFinite));
    }

    [Fact]
    public void Reads_a_save_written_by_the_threejs_build()
    {
        // Same format across engines: key names and shapes match Docs/DATA_SCHEMA.md.
        var ts = """
        {"saveVersion":1,"worldId":"meadow_01","savedAt":"2026-12-09T00:00:00.000Z","time":42.5,"player":{"x":3,"y":-15},
         "inventory":{"seeds":1},"gathered":{"seeds":4},"resources":{"seed_patch_1":0},"plantings":{"degraded_patch":[{"x":-1.5,"y":-12,"t":30}]},
         "built":[],"objective":2,"observeTime":0,"discovered":["pond"],"seenSpecies":["rabbit"],
         "metrics":{"firstSeen":{"rabbit":1.2},"objectiveAt":{"explore":20},"recoveries":0},
         "creatures":[{"id":"rabbit_1","x":6,"y":-12,"hunger":0.3,"thirst":0.2,"fatigue":0.1}]}
        """;
        var w = Fresh();
        Assert.Null(Save.Apply(w, ts));
        Assert.Equal(42.5, w.Time);
        Assert.Equal(2, w.Objective);
        Assert.Equal(1.2, w.Metrics.FirstSeen["rabbit"]);
        Assert.InRange(w.RestorationProgress(Deg.Id), 0.12, 0.13); // (42.5-30)/25 /4
    }
}
