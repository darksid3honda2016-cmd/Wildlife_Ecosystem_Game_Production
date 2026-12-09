// Engine-free tests for the C# sim: shared scenario fixtures (tests/scenarios) + parity/stability checks.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using Wildlife.Sim;
using Xunit;

namespace Wildlife.Sim.Tests;

public static class Repo
{
    public static readonly string Root = Find();
    static string Find()
    {
        var d = new DirectoryInfo(AppContext.BaseDirectory);
        while (d != null && !Directory.Exists(Path.Combine(d.FullName, "data", "species"))) d = d.Parent;
        return d?.FullName ?? throw new DirectoryNotFoundException("repo root with data/species not found");
    }
    public static List<SpeciesDef> Species() => Directory.GetFiles(Path.Combine(Root, "data", "species"), "*.json").OrderBy(f => f)
        .Select(f => DataJson.Species(File.ReadAllText(f))).ToList();
    public static WorldDef World(string id) => DataJson.World(File.ReadAllText(Path.Combine(Root, "data", "worlds", id + ".json")));
    public static IEnumerable<object[]> Scenarios(string kind) => Directory.GetFiles(Path.Combine(Root, "tests", "scenarios"), "*.json").OrderBy(f => f)
        .Select(f => JsonDocument.Parse(File.ReadAllText(f)).RootElement).Where(e => e.GetProperty("kind").GetString() == kind)
        .Select(e => new object[] { e.GetProperty("id").GetString()! });
    public static JsonElement Scenario(string id) => JsonDocument.Parse(File.ReadAllText(Path.Combine(Root, "tests", "scenarios", id + ".json"))).RootElement;
}

public class SimTests
{
    const double Dt = 1.0 / 30;
    static readonly List<SpeciesDef> Species = Repo.Species();
    static readonly WorldDef Meadow = Repo.World("meadow_01");
    static SpeciesDef Sp(string id) => Species.Single(s => s.Id == id);
    static V2 P(JsonElement e) => new(e.GetProperty("x").GetDouble(), e.GetProperty("y").GetDouble());
    static List<string> Strs(JsonElement e) => e.EnumerateArray().Select(x => x.GetString()!).ToList();
    static bool Ordered(List<string> visited, List<string> expected) { int i = 0; foreach (var s in visited) if (i < expected.Count && s == expected[i]) i++; return i == expected.Count; }

    [Fact]
    public void Rng_matches_threejs_reference()
    {
        var r = new Rng(1);
        Assert.Equal(new[] { "0.627073940588", "0.002735721180", "0.527447039960" }, new[] { r.Next(), r.Next(), r.Next() }.Select(v => v.ToString("F12")));
    }

    [Fact]
    public void Data_loads_all_species_and_world()
    {
        Assert.Equal(new[] { "butterfly", "deer", "fox", "frog", "heron", "owl", "rabbit", "squirrel" }, Species.Select(s => s.Id).OrderBy(x => x));
        Assert.Equal("meadow_01", Meadow.Id);
        Assert.NotEmpty(Meadow.ZoneDefaults);
    }

    public static IEnumerable<object[]> VsPlayer => Repo.Scenarios("creature_vs_player");
    public static IEnumerable<object[]> PredatorPrey => Repo.Scenarios("predator_prey");

    [Theory, MemberData(nameof(VsPlayer))]
    public void Fixture_creature_vs_player(string id)
    {
        var sc = Repo.Scenario(id); var ex = sc.GetProperty("expect");
        var sp = Sp(sc.GetProperty("species").GetString()!);
        var env = Env.Open(-50, -50, 50, 50);
        if (sc.TryGetProperty("hour", out var hr)) env.Hour = hr.GetDouble();
        var c = new Creature("c", sp, P(sc.GetProperty("creatureStart")));
        var rng = new Rng(sc.GetProperty("seed").GetUInt32());
        var player = P(sc.GetProperty("playerStart")); var vel = P(sc.GetProperty("playerVelocity")) * 4;
        var visited = new List<string>(); double fleeEnd = -1; var prev = c.State;
        for (double t = 0; t < sc.GetProperty("simulateSeconds").GetDouble(); t += Dt)
        {
            if (t < sc.GetProperty("playerMoveSeconds").GetDouble()) player += vel * Dt;
            c.Update(Dt, new[] { new Threat("player", player) }, env, rng);
            if (visited.Count == 0 || visited[^1] != c.State) visited.Add(c.State);
            if (prev == "flee" && c.State == "return" && fleeEnd < 0) fleeEnd = c.Pos.DistanceTo(player);
            prev = c.State;
        }
        Assert.True(Ordered(visited, Strs(ex.GetProperty("statesVisited"))), string.Join(">", visited));
        Assert.True(fleeEnd >= sp.Senses.FleeDistance, $"flee ended at {fleeEnd:F2}");
        Assert.Contains(c.State, Strs(ex.GetProperty("finalState")));
    }

    [Theory, MemberData(nameof(PredatorPrey))]
    public void Fixture_predator_prey(string id)
    {
        var sc = Repo.Scenario(id); var ex = sc.GetProperty("expect");
        var w = new World(Species, Repo.World(sc.GetProperty("world").GetString()!), sc.GetProperty("seed").GetUInt32());
        w.Creatures = Strs(sc.GetProperty("only")).Select(sid =>
        {
            var n = sc.GetProperty("needs").GetProperty(sid);
            return new Creature(sid, Sp(sid), P(sc.GetProperty("place").GetProperty(sid)),
                new Needs { Hunger = n.GetProperty("hunger").GetDouble(), Thirst = n.GetProperty("thirst").GetDouble(), Fatigue = n.GetProperty("fatigue").GetDouble() });
        }).ToList();
        w.Player = P(sc.GetProperty("playerAt"));
        var fox = w.Creatures[0]; var rabbit = w.Creatures[1];
        var fv = new List<string>(); var rv = new List<string>();
        for (double t = 0; t < sc.GetProperty("simulateSeconds").GetDouble(); t += Dt)
        {
            w.Step(Dt, V2.Zero);
            if (fv.Count == 0 || fv[^1] != fox.State) fv.Add(fox.State);
            if (rv.Count == 0 || rv[^1] != rabbit.State) rv.Add(rabbit.State);
        }
        Assert.True(Ordered(fv, Strs(ex.GetProperty("foxStatesVisited"))), "fox " + string.Join(">", fv));
        Assert.True(Ordered(rv, Strs(ex.GetProperty("rabbitStatesVisited"))), "rabbit " + string.Join(">", rv));
        Assert.Equal(2, w.Creatures.Count);
        Assert.True(fox.Hunts >= ex.GetProperty("foxHuntsCompletedAtLeast").GetInt32());
        var notIn = Strs(ex.GetProperty("finalStatesNotIn"));
        Assert.DoesNotContain(fox.State, notIn);
        Assert.DoesNotContain(rabbit.State, notIn);
    }

    [Fact]
    public void Spawns_are_in_free_space()
    {
        var w = new World(Species, Meadow, 1);
        Assert.False(w.Env.Blocked(w.Player, World.PlayerRadius));
        foreach (var c in w.Creatures) if (!c.Flies) Assert.False(w.Env.Blocked(c.Pos, Creature.Radius), c.Id);
    }

    [Fact]
    public void Player_cannot_enter_pond()
    {
        var w = new World(Species, Meadow, 1);
        var pond = Meadow.Zones.Single(z => z.Id == "pond").Shape;
        w.Player = pond.Center - new V2(pond.R + 3, 0);
        for (int i = 0; i < 6 / Dt; i++) w.Step(Dt, new V2(1, 0));
        Assert.True(w.Player.DistanceTo(pond.Center) >= pond.R + World.PlayerRadius - 1e-6);
    }

    [Fact]
    public void Ground_creatures_never_inside_blockers()
    {
        var w = new World(Species, Meadow, 3);
        for (int i = 0; i < 120 / Dt; i++)
        {
            w.Step(Dt, new V2(Math.Sin(i * 0.01), Math.Cos(i * 0.013)));
            foreach (var c in w.Creatures) if (!c.Flies) Assert.False(w.Env.Blocked(c.Pos, Creature.Radius - 0.01), $"{c.Id} t={i * Dt:F1}");
        }
    }

    [Theory, InlineData(11u), InlineData(5u), InlineData(23u), InlineData(42u), InlineData(77u)]
    public void No_oscillation_and_everyone_eats(uint seed)
    {
        var w = new World(Species, Meadow, seed);
        w.PopT = double.MinValue; // fixed cast: behavior test, not population
        var fed = new HashSet<string>(); var hist = new Dictionary<string, List<(string S, double T)>>(); var osc = new Dictionary<string, int>();
        for (int i = 0; i < 300 / Dt; i++)
        {
            var t = i * Dt;
            w.Step(Dt, new V2(Math.Cos(t * 0.15), Math.Sin(t * 0.11)));
            foreach (var c in w.Creatures)
            {
                if (c.State == "feed") fed.Add(c.Id);
                var h = hist.TryGetValue(c.Id, out var l) ? l : hist[c.Id] = new();
                if (h.Count == 0 || h[^1].S != c.State)
                {
                    if (h.TakeLast(3).Any(e => e.S == c.State && t - e.T < 1)) osc[c.Id] = osc.GetValueOrDefault(c.Id) + 1;
                    h.Add((c.State, t)); if (h.Count > 4) h.RemoveAt(0);
                }
            }
        }
        foreach (var c in w.Creatures)
        {
            Assert.True(c.Transitions / 300.0 < 0.5, $"{c.Id} transitions/s {c.Transitions / 300.0:F2}");
            // Real loops produce dozens of flips; allow one isolated quick flip per 5 min (see KNOWN_ISSUES).
            Assert.True(osc.GetValueOrDefault(c.Id) <= 1, $"{c.Id} oscillated {osc.GetValueOrDefault(c.Id)}x");
            Assert.Contains(c.Id, fed);
        }
    }

    [Fact]
    public void Gathering_only_within_range()
    {
        var w = new World(Species, Meadow, 1);
        Assert.Null(w.Interact());
        w.Player = w.Resources[0].Pos;
        var r = w.Interact();
        Assert.NotNull(r);
        Assert.Equal(1, w.Inventory[r!.Kind]);
    }

    [Fact]
    public void World_does_not_mutate_shared_definition()
    {
        var before = JsonSerializer.Serialize(Meadow, DataJson.Options);
        var w = new World(Species, Meadow, 1);
        w.Def.Objects.Clear();
        Assert.Equal(before, JsonSerializer.Serialize(Meadow, DataJson.Options));
    }
}
