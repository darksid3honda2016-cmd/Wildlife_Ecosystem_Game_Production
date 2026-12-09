using System.Collections.Generic;
using System.Linq;
using Wildlife.Sim;
using Xunit;

namespace Wildlife.Sim.Tests;

public class PopulationTests
{
    static readonly List<SpeciesDef> Species = Repo.Species();
    static readonly WorldDef Meadow = Repo.World("meadow_01");
    static void Run(World w, double s) { for (double t = 0; t < s; t += 1.0 / 30) w.Step(1.0 / 30, V2.Zero); }
    static int Count(World w, string k) => w.Creatures.Count(c => c.Species.Id == k);

    [Fact]
    public void Fed_animals_breed_up_to_cap()
    {
        var w = new World(Species, Meadow, 3);
        for (int i = 0; i < 40; i++) { foreach (var c in w.Creatures) c.Needs.Hunger = 0; Run(w, 45); }
        Assert.Equal(8, Count(w, "rabbit"));
        Assert.True(Count(w, "fox") <= 2);
    }

    [Fact]
    public void Starving_leaves_and_newcomer_wanders_in()
    {
        var w = new World(Species, Meadow, 3);
        w.Creatures.RemoveAll(c => c.Species.Id == "deer" && c.Id != "deer_1");
        w.Creatures.Single(c => c.Id == "deer_1").Needs.Hunger = 1;
        w.PopT = 44.99; w.Step(1.0 / 30, V2.Zero);
        Assert.Contains(w.Events, e => e.Contains("left to find food"));
        Assert.Contains(w.Events, e => e.Contains("wandered in"));
        Assert.Equal(1, Count(w, "deer"));
    }

    [Fact]
    public void Save_keeps_population_changes()
    {
        var w = new World(Species, Meadow, 3);
        for (int i = 0; i < 6; i++) { foreach (var c in w.Creatures) c.Needs.Hunger = 0; Run(w, 45); }
        w.Creatures.RemoveAt(0);
        var ids = w.Creatures.Select(c => c.Id).OrderBy(x => x).ToList();
        var w2 = new World(Species, Meadow, 3);
        Assert.Null(Save.Apply(w2, Save.Serialize(w)));
        Assert.Equal(ids, w2.Creatures.Select(c => c.Id).OrderBy(x => x).ToList());
    }
}
