// World state + fixed-step simulation. Port of engines/threejs/src/sim/world.ts.
// S2-M0 subset: player movement/collision, creatures, threats incl. stealth, herd alarm, LOD tiers, NaN guard,
// discovery, gathering. Restoration, build sites, objectives and save arrive in S2-M1.
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;

namespace Wildlife.Sim;

public sealed class Resource { public string Id = "", Kind = ""; public V2 Pos; public int Amount, Max; }

public sealed class World
{
    public const double InteractRange = 1.6, PlayerSpeed = 4, PlayerRadius = 0.45, PlayerAccel = 14;
    public const double SpeciesSight = 9, LandmarkSight = 4, LodFullRange = 22;
    public const int LodReducedEvery = 3;
    static readonly HashSet<string> Active = new() { "alert", "flee", "stalk", "hunt_attempt", "investigate" };

    public readonly WorldDef Def;
    public readonly Env Env;
    public V2 Player, PlayerVel;
    public List<Creature> Creatures = new();
    public readonly List<Resource> Resources = new();
    public readonly Dictionary<string, int> Inventory = new(), Gathered = new();
    public readonly Rng Rng;
    public double Time;
    public long Tick;
    public readonly List<string> Discovered = new(), SeenSpecies = new(), Events = new();
    public int Recoveries;

    public World(IReadOnlyList<SpeciesDef> species, WorldDef sourceDef, uint seed = 1)
    {
        // Deep clone: runtime changes must never mutate shared loaded data.
        Def = JsonSerializer.Deserialize<WorldDef>(JsonSerializer.Serialize(sourceDef, DataJson.Options), DataJson.Options)!;
        Env = Env.FromWorld(Def);
        Rng = new Rng(seed);
        var spawnRng = new Rng(seed ^ 0x9E3779B9u);
        var byId = species.ToDictionary(s => s.Id);
        var counts = new Dictionary<string, int>();
        foreach (var s in Def.Spawns)
        {
            if (s.Kind == "player") { Player = new V2(s.X, s.Y); continue; }
            if (!byId.TryGetValue(s.Kind, out var sp)) throw new InvalidOperationException($"world {Def.Id}: unknown species '{s.Kind}'");
            counts[s.Kind] = counts.GetValueOrDefault(s.Kind) + 1;
            var needs = new Needs { Hunger = 0.1 + spawnRng.Next() * 0.45, Thirst = 0.1 + spawnRng.Next() * 0.45, Fatigue = 0.1 + spawnRng.Next() * 0.45 };
            Creatures.Add(new Creature($"{s.Kind}_{counts[s.Kind]}", sp, new V2(s.X, s.Y), needs));
        }
        foreach (var r in Def.Resources) Resources.Add(new Resource { Id = r.Id, Kind = r.Kind, Pos = new V2(r.X, r.Y), Amount = r.Amount, Max = r.Amount });
    }

    /// <summary>Advance one fixed step. move = desired direction, length 0..1.</summary>
    public void Step(double dt, V2 move)
    {
        Time += dt; Tick++;
        var len = move.Length;
        var targetVel = (len > 1 ? move / len : move) * PlayerSpeed;
        PlayerVel += (targetVel - PlayerVel) * (1 - Math.Exp(-PlayerAccel * dt));
        var prev = Player;
        Player = Env.Resolve(Player + PlayerVel * dt, PlayerRadius, prev);
        Discover();

        var threats = new List<Threat> { new("player", Player) };
        foreach (var c in Creatures)
            if (c.Species.Prey.Count > 0) threats.Add(new(c.Species.Id, c.Pos, c.State == "stalk" ? c.Species.Hunting?.StalkStealth ?? 0 : 0));
        foreach (var c in Creatures)
        {
            // Simulation LOD: distant calm creatures update every Nth tick with accumulated dt.
            c.Tier = c.Pos.DistanceTo(Player) <= LodFullRange || Active.Contains(c.State) ? "full" : "reduced";
            c.LodAcc += dt;
            if (c.Tier == "full" || Tick % LodReducedEvery == 0) { c.Update(c.LodAcc, threats, Env, Rng, Creatures); c.LodAcc = 0; }
            Guard(c);
        }
        foreach (var c in Creatures)
        {
            if (!c.StartedFleeing || c.ThreatPos == null || c.Species.Social == null) continue;
            foreach (var o in Creatures)
                if (o != c && o.Species.Id == c.Species.Id && o.Pos.DistanceTo(c.Pos) <= c.Species.Social.AlarmRange) o.Alarm(c.ThreatPos.Value);
        }
    }

    void Guard(Creature c)
    {
        if (c.Pos.IsFinite && double.IsFinite(c.Needs.Hunger) && double.IsFinite(c.Needs.Thirst) && double.IsFinite(c.Needs.Fatigue)) return;
        c.Pos = c.Home; c.Needs = new Needs { Hunger = 0.3, Thirst = 0.3, Fatigue = 0.3 };
        c.State = "idle"; c.Target = null; c.Quarry = null; c.Timer = 1;
        Recoveries++;
    }

    void Discover()
    {
        void Add(string id) { if (!Discovered.Contains(id)) Discovered.Add(id); }
        var z = Env.ZoneAt(Player);
        if (z != null) Add(z.Id);
        foreach (var zone in Def.Zones) if (zone.BlocksPlayer && Player.DistanceTo(zone.Shape.Center) <= zone.Shape.R + 1.5) Add(zone.Id);
        foreach (var o in Def.Objects) if (o.Type == "landmark_oak" && Player.DistanceTo(o.Pos) <= o.R + LandmarkSight) Add("landmark_oak");
        foreach (var c in Creatures)
        {
            if (SeenSpecies.Contains(c.Species.Id) || c.Pos.DistanceTo(Player) > SpeciesSight) continue;
            SeenSpecies.Add(c.Species.Id);
            Events.Add($"Discovered: {c.Species.DisplayName}");
        }
    }

    public Resource? NearbyResource()
    {
        Resource? best = null; var bd = InteractRange;
        foreach (var r in Resources) { var d = r.Pos.DistanceTo(Player); if (r.Amount > 0 && d <= bd) { best = r; bd = d; } }
        return best;
    }

    public Resource? Interact()
    {
        var r = NearbyResource();
        if (r == null) return null;
        r.Amount--;
        Inventory[r.Kind] = Inventory.GetValueOrDefault(r.Kind) + 1;
        Gathered[r.Kind] = Gathered.GetValueOrDefault(r.Kind) + 1;
        Events.Add($"+1 {r.Kind}");
        return r;
    }
}
