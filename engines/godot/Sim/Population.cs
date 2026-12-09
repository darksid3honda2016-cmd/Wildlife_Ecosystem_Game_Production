// Population dynamics (mirror of web population.ts).
using System.Linq;
using System.Text.RegularExpressions;

namespace Wildlife.Sim;

public static class Population
{
    public static string NewId(World w, string kind)
    {
        int n = 0;
        foreach (var c in w.Creatures) { var m = Regex.Match(c.Id, $"^{kind}_(\\d+)$"); if (m.Success) n = System.Math.Max(n, int.Parse(m.Groups[1].Value)); }
        return $"{kind}_{n + 1}";
    }

    public static void Step(World w, double dt)
    {
        var cfg = w.Def.Population;
        if (cfg == null || (w.PopT += dt) < cfg.CheckSeconds) return;
        w.PopT = 0;
        foreach (var (kind, p) in cfg.Species)
        {
            var sp = w.SpeciesDefs.FirstOrDefault(s => s.Id == kind);
            if (sp == null) continue;
            var name = sp.DisplayName.ToLowerInvariant();
            var list = w.Creatures.Where(c => c.Species.Id == kind).ToList();
            var starving = list.FirstOrDefault(c => c.Needs.Hunger >= 0.98);
            if (starving != null) { w.Creatures.Remove(starving); list.Remove(starving); w.Events.Add($"A {name} left to find food"); }
            if (list.Count < p.Min)
            {
                var spawns = w.Def.Spawns.Where(s => s.Kind == kind).ToList();
                if (spawns.Count == 0) continue;
                var s = spawns[(int)(w.Rng.Next() * spawns.Count)];
                w.Creatures.Add(new Creature(NewId(w, kind), sp, new V2(s.X, s.Y), new Needs { Hunger = 0.3, Thirst = 0.3, Fatigue = 0.2 }));
                w.Events.Add($"A {name} wandered in");
            }
            else if (list.Count >= 2 && list.Count < p.Max && list.Average(c => c.Needs.Hunger) < 0.5 && w.Rng.Next() < p.BirthChance)
            {
                var parent = list[(int)(w.Rng.Next() * list.Count)];
                var pos = parent.Pos + new V2((w.Rng.Next() - 0.5) * 1.5, (w.Rng.Next() - 0.5) * 1.5);
                var at = parent.Flies || !w.Env.Blocked(pos, Creature.Radius) ? pos : parent.Pos;
                w.Creatures.Add(new Creature(NewId(w, kind), sp, at, new Needs { Hunger = 0.2, Thirst = 0.2, Fatigue = 0.2 }));
                w.Events.Add($"A young {name} was born");
            }
        }
    }
}
