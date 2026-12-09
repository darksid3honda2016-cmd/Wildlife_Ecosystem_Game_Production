// S2-M2 food depletion + regrowth.
using System;
using System.Collections.Generic;
using System.Linq;
using Wildlife.Sim;
using Xunit;

namespace Wildlife.Sim.Tests;

public class EcologyTests
{
    const double Dt = 1.0 / 30;
    static readonly List<SpeciesDef> Species = Repo.Species();
    static readonly WorldDef Meadow = Repo.World("meadow_01");
    static SpeciesDef Sp(string id) => Species.Single(s => s.Id == id);
    static World Fresh() => new(Species, Meadow, 7);
    static Needs Hungry => new() { Hunger = 1, Thirst = 0, Fatigue = 0 };

    [Fact]
    public void Config_loaded_from_world_data()
    {
        var e = Fresh().Food.Cfg;
        Assert.True(e.MinFood > 0 && e.DepletionFactor > 0 && e.RegrowPerSecond["grass"] > 0);
    }

    [Fact]
    public void Feeding_depletes_the_food_source()
    {
        var w = Fresh();
        var r = new Creature("r", Sp("rabbit"), new V2(6, -6), Hungry);
        w.Creatures = new() { r }; w.Player = new V2(-28, 18);
        string? src = null;
        for (int i = 0; i < 20 / Dt && src == null; i++) { w.Step(Dt, V2.Zero); if (r.State == "feed") src = r.FoodSource; }
        Assert.NotNull(src);
        for (int i = 0; i < 3 / Dt; i++) w.Step(Dt, V2.Zero);
        Assert.True(w.Food.StockOf(src!) < 1, $"stock {w.Food.StockOf(src!)}");
    }

    [Fact]
    public void Animal_leaves_an_exhausted_source_and_finds_another()
    {
        var w = Fresh();
        var r = new Creature("r", Sp("rabbit"), new V2(6, -6), Hungry);
        w.Creatures = new() { r }; w.Player = new V2(-28, 18);
        var sources = new HashSet<string>();
        for (int i = 0; i < 60 / Dt; i++)
        {
            w.Step(Dt, V2.Zero);
            if (r.State == "feed" && r.FoodSource != null) { sources.Add(r.FoodSource); r.Needs.Hunger = 1; } // keep it hungry
        }
        Assert.True(sources.Count >= 2, $"fed from {sources.Count} source(s)");
        Assert.True(r.Transitions / 60.0 < 0.5, $"transitions/s {r.Transitions / 60.0:F2}"); // no re-pick ping-pong
        Assert.All(sources, s => Assert.True(w.Food.StockOf(s) < 1));
    }

    [Fact]
    public void Depleted_sources_are_skipped()
    {
        var w = Fresh();
        var from = new V2(6, -6);
        var t1 = w.Env.FoodNear(Sp("rabbit").Diet, from, 18, new Rng(1), out var s1);
        Assert.NotNull(t1); Assert.NotNull(s1);
        w.Food.Deplete(s1!, 1);
        var t2 = w.Env.FoodNear(Sp("rabbit").Diet, from, 18, new Rng(1), out var s2);
        Assert.NotEqual(s1, s2);
    }

    [Fact]
    public void Stocks_regrow_to_full_and_are_forgotten()
    {
        var w = Fresh();
        var key = w.Food.GrassKey(new V2(6, -6));
        w.Food.Deplete(key, 0.8);
        Assert.Equal(0.2, w.Food.StockOf(key), 6);
        var secs = 0.8 / w.Food.Cfg.RegrowPerSecond["grass"] + 1;
        w.Creatures.Clear();
        for (int i = 0; i < secs / Dt; i++) w.Step(Dt, V2.Zero);
        Assert.Equal(1, w.Food.StockOf(key));
        Assert.Empty(w.Food.Grass);
    }

    [Fact]
    public void Grazed_grass_lowers_habitat_food()
    {
        var w = Fresh();
        var p = new V2(6, -6);
        var before = w.Env.HabitatAt(p)["food"];
        w.Food.Deplete(w.Food.GrassKey(p), 1);
        Assert.Equal(before * 0.4, w.Env.HabitatAt(p)["food"], 6);
    }

    [Fact]
    public void Butterflies_barely_deplete_flowers()
    {
        var w = Fresh();
        Assert.True((Sp("butterfly").ForageImpact ?? 1) < 0.5);
    }

    [Fact]
    public void Five_minutes_of_grazing_leaves_visible_depletion_but_nothing_starves()
    {
        var w = new World(Species, Meadow, 11);
        w.PopT = double.MinValue; // fixed cast: grazing test, not population
        w.Player = new V2(-28, 18); // undisturbed: pure ecology
        for (int i = 0; i < 300 / Dt; i++) w.Step(Dt, V2.Zero);
        Assert.True(w.Food.Grass.Count + w.Food.Objects.Count > 0);
        Assert.All(w.Creatures, c => Assert.True(c.Needs.Hunger < 1, $"{c.Id} starving"));
    }

    [Fact]
    public void Food_stocks_survive_save_and_load()
    {
        var a = Fresh();
        a.Food.Deplete("o:5", 0.7);
        a.Food.Deplete(a.Food.GrassKey(new V2(6, -6)), 0.5);
        var b = Fresh();
        Assert.Null(Save.Apply(b, Save.Serialize(a)));
        Assert.Equal(a.Food.StockOf("o:5"), b.Food.StockOf("o:5"), 9);
        Assert.Equal(0.5, b.Food.StockOf(b.Food.GrassKey(new V2(6, -6))), 9);
    }
}
