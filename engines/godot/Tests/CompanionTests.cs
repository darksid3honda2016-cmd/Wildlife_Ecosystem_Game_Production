// Crythyn companion: follows the player, senses undiscovered species, ignored by wildlife.
using System.Collections.Generic;
using System.Linq;
using Wildlife.Sim;
using Xunit;

namespace Wildlife.Sim.Tests;

public class CompanionTests
{
    const double Dt = 1.0 / 30;
    static readonly List<SpeciesDef> Species = Repo.Species();
    static readonly WorldDef Meadow = Repo.World("meadow_01");
    static SpeciesDef Sp(string id) => Species.Single(s => s.Id == id);

    [Fact]
    public void Configured_from_world_data()
    {
        Assert.Equal("Crythyn", Meadow.Companion!.Name);
    }

    [Fact]
    public void Follows_the_player_at_follow_distance()
    {
        var w = new World(Species, Meadow, 1);
        w.Creatures.Clear();
        for (int i = 0; i < 4 / Dt; i++) w.Step(Dt, new V2(1, 0));
        for (int i = 0; i < 2 / Dt; i++) w.Step(Dt, V2.Zero);
        var d = w.CompanionPos.DistanceTo(w.Player);
        Assert.InRange(d, 0.5, Meadow.Companion!.FollowDistance + 0.3);
        Assert.False(w.Env.Blocked(w.CompanionPos, 0.29));
    }

    [Fact]
    public void Glows_near_undiscovered_species_and_hints_once()
    {
        var w = new World(Species, Meadow, 1);
        w.Creatures = new() { new Creature("f", Sp("fox"), new V2(6, -10), new Needs { Hunger = 0, Thirst = 0, Fatigue = 0 }) };
        w.Player = new V2(6, -20); w.CompanionPos = new V2(6, -18);
        w.Step(Dt, V2.Zero);
        Assert.InRange(w.CompanionGlow, 0.3, 0.6);
        Assert.Single(w.Events, e => e.Contains("Crythyn senses"));
        w.Step(Dt, V2.Zero);
        Assert.Single(w.Events, e => e.Contains("Crythyn senses"));
        w.SeenSpecies.Add("fox"); w.Step(Dt, V2.Zero);
        Assert.Equal(0, w.CompanionGlow);
    }

    [Fact]
    public void Wildlife_ignores_the_companion()
    {
        var w = new World(Species, Meadow, 1);
        var r = new Creature("r", Sp("rabbit"), new V2(6, -6), new Needs { Hunger = 0, Thirst = 0, Fatigue = 0 });
        w.Creatures = new() { r };
        w.Player = new V2(-28, 18); w.CompanionPos = new V2(7, -6);
        for (int i = 0; i < 10; i++) { w.CompanionPos = new V2(7, -6); w.Step(Dt, V2.Zero); }
        Assert.DoesNotContain(r.State, new[] { "alert", "flee" });
    }

    [Fact]
    public void Glows_softly_at_night_even_with_nothing_to_find()
    {
        var w = new World(Species, Meadow, 1);
        w.SeenSpecies.AddRange(new[] { "rabbit", "deer", "fox", "butterfly" });
        var c = Meadow.DayNight!;
        w.Time = ((13 - c.StartHour + 24) % 24) / 24 * c.DayLengthSeconds; w.Step(Dt, V2.Zero);
        Assert.Equal(0, w.CompanionVisualGlow, 3);
        w.Time = ((23 - c.StartHour + 24) % 24) / 24 * c.DayLengthSeconds; w.Step(Dt, V2.Zero);
        Assert.Equal(World.NightGlow, w.CompanionVisualGlow, 3);
    }
}
