// World state + fixed-step simulation. Port of engines/threejs/src/sim/world.ts.
// Player movement/collision, creatures, threats incl. stealth, herd alarm, LOD tiers, NaN guard, discovery,
// gathering, restoration with growth, build sites (observation hide), context actions, data-driven objectives.
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;

namespace Wildlife.Sim;

public sealed class Resource { public string Id = "", Kind = ""; public V2 Pos; public int Amount, Max; }

/// <summary>A planting spot and the sim time it was planted (growth = elapsed / growSeconds).</summary>
public sealed record Planting(double X, double Y, double T) { public V2 Pos => new(X, Y); }

public sealed class Metrics
{
    public Dictionary<string, double> FirstSeen { get; set; } = new();
    public Dictionary<string, double> ObjectiveAt { get; set; } = new();
    public int Recoveries { get; set; }
}

/// <summary>The single context action available to the player (priority: gather > build > plant).</summary>
public sealed record PlayerAction(string Type, string Label, bool Enabled, Resource? Resource = null, BuildSiteDef? Site = null, ZoneDef? Zone = null);

public sealed class World
{
    public const double InteractRange = 1.6, PlayerSpeed = 4, PlayerRadius = 0.45, PlayerAccel = 14;
    public const double SpeciesSight = 9, LandmarkSight = 4, LodFullRange = 22;
    public const int LodReducedEvery = 3;
    static readonly HashSet<string> PredatorAtEase = new() { "rest", "feed", "drink" };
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
    public readonly List<string> Discovered = new(), SeenSpecies = new(), Events = new(), Restored = new(), Built = new();
    public readonly Dictionary<string, List<Planting>> Plantings = new();
    public int Objective;
    public double ObserveTime;
    public bool Hidden;
    public Metrics Metrics = new();
    public Vitals Vitals = new();
    /// <summary>Owned tools → durability 0..100.</summary>
    public readonly Dictionary<string, double> Tools = new();
    /// <summary>Wood/stone left per tree/rock object index (absent = full).</summary>
    public readonly Dictionary<int, double> ObjectStock = new();
    public double FishReadyAt, DigReadyAt, ShootReadyAt;
    /// <summary>One-shot player animation cue for renderers ("fish", "shoot") and when it started.</summary>
    public string? AnimCue; public double AnimCueAt;
    /// <summary>Last bow shot: 0 bullseye, 1 hit, 2 miss (renderers fly the arrow accordingly).</summary>
    public int ShotResult;
    public const double FishLockSeconds = 3.4, ShootLockSeconds = 1.2;
    /// <summary>True while a cast/shot plays: movement input is ignored so the animation finishes.</summary>
    public bool ActionLocked => AnimCue != null && Time - AnimCueAt < LockSeconds(AnimCue);
    public static double LockSeconds(string cue) => cue switch { "fish" => FishLockSeconds, "shoot" => ShootLockSeconds, "chop" or "mine" => 1.4, "dig" => 2.5, "plant" => 2.8, _ => 0 };
    public readonly List<Campfire> Campfires = new();
    public readonly HashSet<string> Warned = new();
    /// <summary>Set by input: sprint (faster, drains energy; unavailable when exhausted).</summary>
    public bool Sprint;
    /// <summary>Hand torch: lights automatically at dusk unless the player toggled it.</summary>
    public bool TorchOn, TorchManual;
    public void ToggleTorch() { TorchManual = true; TorchOn = !TorchOn; Events.Add(TorchOn ? "Torch lit" : "Torch out"); }
    public readonly List<SpeciesDef> SpeciesDefs;
    public double PopT;
    public readonly Ecology Food;

    // ---------- companion (follows player; wildlife ignores it) ----------
    public V2 CompanionPos;
    /// <summary>0–1: how close the nearest undiscovered species is (1 = right here, 0 = none in sense range).</summary>
    public double CompanionGlow;
    readonly HashSet<string> _hinted = new();
    /// <summary>Glow to display: soft ambient glow at night, brighter when sensing undiscovered species.</summary>
    public double CompanionVisualGlow => Math.Max(CompanionGlow, NightGlow * (1 - Daylight) / 0.75);
    public const double NightGlow = 0.45;
    DayNightDef Clock => Def.DayNight ?? new DayNightDef();
    /// <summary>Hour of day 0–24 from sim time.</summary>
    public double Hour => ((Clock.StartHour + Time / Clock.DayLengthSeconds * 24) % 24 + 24) % 24;
    public int Day => 1 + (int)Math.Floor((Clock.StartHour + Time / Clock.DayLengthSeconds * 24) / 24);
    /// <summary>Daylight 0.25 (night) … 1 (day), smooth dawn 5–7 and dusk 17–19.</summary>
    public double Daylight
    {
        get
        {
            var h = Hour;
            double t = h < 5 || h >= 19 ? 0 : h < 7 ? (h - 5) / 2 : h < 17 ? 1 : (19 - h) / 2;
            t = t * t * (3 - 2 * t);
            return 0.25 + 0.75 * t;
        }
    }
    public int Recoveries { get => Metrics.Recoveries; set => Metrics.Recoveries = value; }
    public const double BuildRange = 2;

    public World(IReadOnlyList<SpeciesDef> species, WorldDef sourceDef, uint seed = 1)
    {
        // Deep clone: runtime changes must never mutate shared loaded data.
        Def = JsonSerializer.Deserialize<WorldDef>(JsonSerializer.Serialize(sourceDef, DataJson.Options), DataJson.Options)!;
        Env = Env.FromWorld(Def);
        Env.ProgressOf = RestorationProgress;
        Food = new Ecology(Def);
        Env.Food = Food;
        Rng = new Rng(seed);
        SpeciesDefs = species.ToList();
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
        CompanionPos = Player + new V2(-1, -1);
        foreach (var r in Def.Resources) Resources.Add(new Resource { Id = r.Id, Kind = r.Kind, Pos = new V2(r.X, r.Y), Amount = r.Amount, Max = r.Amount });
    }

    /// <summary>Advance one fixed step. move = desired direction, length 0..1.</summary>
    public void Step(double dt, V2 move)
    {
        Time += dt; Tick++;
        Env.Hour = Hour;
        Food.Regrow(dt);
        Population.Step(this, dt);
        if (ActionLocked) move = V2.Zero;
        var len = move.Length;
        var spd = PlayerSpeed * (Sprint && Vitals.Energy > Survival.TiredBelow ? Survival.SprintFactor : Vitals.Energy < Survival.TiredBelow ? 0.6 : 1);
        var targetVel = (len > 1 ? move / len : move) * spd;
        PlayerVel += (targetVel - PlayerVel) * (1 - Math.Exp(-PlayerAccel * dt));
        var prev = Player;
        Player = Env.Resolve(Player + PlayerVel * dt, PlayerRadius, prev);
        Discover();
        StepCompanion(dt);
        var hide = HideAt();
        Hidden = hide != null;
        Survival.Step(this, dt);
        Crafting.Regrow(this, dt);

        var threats = new List<Threat> { new("player", Player, hide?.HideStealth ?? 0) };
        // Predators that are resting/eating/drinking are not hunting; prey tolerate them.
        foreach (var c in Creatures)
            if (c.Species.Prey.Count > 0 && !PredatorAtEase.Contains(c.State)) threats.Add(new(c.Species.Id, c.Pos, c.State == "stalk" ? c.Species.Hunting?.StalkStealth ?? 0 : 0));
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

        // Completion effects fire once a restorable zone has fully grown.
        foreach (var z in Def.Zones) if (z.Restoration != null && !Restored.Contains(z.Id) && RestorationProgress(z.Id) >= 1) CompleteRestoration(z);
        UpdateObjectives(dt);
    }

    // ---------- restoration ----------
    public double GrowthOf(ZoneDef z, Planting p)
    {
        var g = z.Restoration?.GrowSeconds ?? 0;
        return g <= 0 ? 1 : Math.Clamp((Time - p.T) / g, 0, 1);
    }

    /// <summary>Restoration progress 0–1: summed planting growth over required steps.</summary>
    public double RestorationProgress(string zoneId)
    {
        var z = Def.Zones.FirstOrDefault(z => z.Id == zoneId);
        if (z?.Restoration == null || !Plantings.TryGetValue(zoneId, out var list)) return 0;
        return Math.Min(1, list.Sum(p => GrowthOf(z, p)) / z.Restoration.Steps);
    }

    /// <summary>On full restoration: wildflowers appear (new food for butterflies and rabbits).</summary>
    public void CompleteRestoration(ZoneDef z, bool silent = false)
    {
        if (Restored.Contains(z.Id)) return;
        Restored.Add(z.Id);
        var n = z.Restoration?.OnComplete?.AddFlowers ?? 0; var s = z.Shape;
        var r = (s.Kind == "circle" ? s.R : Math.Min(s.W, s.H) / 2) * 0.55;
        for (int i = 0; i < n; i++)
        {
            var a = (double)i / n * Math.PI * 2 + 0.4;
            Def.Objects.Add(new ObjectDef { Type = "flowers", X = s.X + Math.Cos(a) * r, Y = s.Y + Math.Sin(a) * r, R = 1.1 });
        }
        if (!silent) Events.Add("Damaged ground restored!");
    }

    // ---------- build sites ----------
    public BuildSiteDef? HideAt() => Def.BuildSites.FirstOrDefault(s => Built.Contains(s.Id) && Player.DistanceTo(s.Pos) <= (s.HideRadius ?? 1.5));
    bool CanAfford(Dictionary<string, int> cost) => cost.All(kv => Inventory.GetValueOrDefault(kv.Key) >= kv.Value);
    static string CostText(Dictionary<string, int> cost) => string.Join(", ", cost.Select(kv => $"{kv.Value} {kv.Key}"));

    // ---------- context action ----------
    public PlayerAction? AvailableAction()
    {
        var r = NearbyResource();
        if (r != null) return new("gather", $"Gather {r.Kind}", true, Resource: r);
        foreach (var s in Def.BuildSites)
        {
            if (Built.Contains(s.Id) || s.Pos.DistanceTo(Player) > BuildRange) continue;
            var ok = CanAfford(s.Cost);
            return new("build", ok ? "Build hide" : $"Need {CostText(s.Cost)}", ok, Site: s);
        }
        foreach (var z in Def.Zones)
        {
            var rs = z.Restoration;
            if (rs == null || !Geometry.InShape(Player, z.Shape)) continue;
            var planted = Plantings.GetValueOrDefault(z.Id) ?? new List<Planting>();
            if (planted.Count >= rs.Steps) continue; // all planted; growing
            if (Inventory.GetValueOrDefault(rs.Item) < 1) return new("plant", $"Need {rs.Item}", false, Zone: z);
            var tooClose = planted.Any(p => p.Pos.DistanceTo(Player) < rs.Spacing);
            return new("plant", tooClose ? "Move to bare ground" : $"Plant {rs.Item}", !tooClose, Zone: z);
        }
        if (Crafting.Available(this) is { } ta) return ta;
        if (Vitals.Thirst < 95 && Survival.NearWater(this)) return new("drink", "Drink", true);
        if (Vitals.Hunger < 85 && Crafting.BestFood(this) is { } food) return new("eat", $"Eat {food.Replace('_', ' ')}", true);
        return Crafting.Dig(this);
    }

    /// <summary>Perform the current context action. Returns it, or null if nothing was done.</summary>
    public PlayerAction? Act()
    {
        var a = AvailableAction();
        if (a == null || !a.Enabled) return null;
        switch (a.Type)
        {
            case "gather": Interact(); break;
            case "build":
                foreach (var kv in a.Site!.Cost) Inventory[kv.Key] -= kv.Value;
                Built.Add(a.Site.Id);
                Events.Add("Observation hide built!");
                break;
            case "drink": Vitals.Thirst = Math.Min(100, Vitals.Thirst + Survival.DrinkWater); Events.Add("Refreshing"); break;
            case "eat":
            {
                var f = Crafting.BestFood(this)!; Inventory[f]--;
                Vitals.Hunger = Math.Min(100, Vitals.Hunger + Crafting.FoodValue[f]); Events.Add($"Ate {f.Replace('_', ' ')}"); break;
            }
            case "craft_menu": break; // UI opens the crafting panel
            case "repair": case "cook": case "chop": case "mine": case "fish": case "dig": case "shoot": Crafting.Do(this, a); break;
            case "plant":
                var rs = a.Zone!.Restoration!;
                Inventory[rs.Item]--;
                if (!Plantings.TryGetValue(a.Zone.Id, out var list)) Plantings[a.Zone.Id] = list = new();
                list.Add(new Planting(Player.X, Player.Y, Time)); AnimCue = "plant"; AnimCueAt = Time;
                Events.Add(list.Count >= rs.Steps ? "All planted — watch it grow" : $"Planted {rs.Item} ({list.Count}/{rs.Steps})");
                break;
        }
        return a;
    }

    // ---------- objectives (data-driven chain) ----------
    void UpdateObjectives(double dt)
    {
        if (Objective >= Def.Objectives.Count) return;
        var o = Def.Objectives[Objective];
        var done = false;
        switch (o.Type)
        {
            case "discover": done = o.Targets.All(Discovered.Contains); break;
            case "discover_species": done = o.Targets.All(SeenSpecies.Contains); break;
            case "collect": done = Gathered.GetValueOrDefault(o.Item ?? "") >= (o.Count ?? 1); break;
            case "restore": done = RestorationProgress(o.Zone ?? "") >= 1; break;
            case "build": done = Built.Contains(o.Site ?? ""); break;
            case "observe":
                var site = Def.BuildSites.FirstOrDefault(s => s.Id == o.Site);
                var watching = site != null && HideAt() == site && Creatures.Any(c => !c.Flies && c.Pos.DistanceTo(site.Pos) <= (o.Range ?? 10));
                if (watching) ObserveTime += dt;
                done = ObserveTime >= (o.Seconds ?? 3);
                break;
        }
        if (!done) return;
        Metrics.ObjectiveAt[o.Id] = Time;
        Objective++;
        Events.Add(Objective >= Def.Objectives.Count ? "All objectives complete!" : "Objective complete");
    }

    /// <summary>UI-agnostic text for the current objective, or null when all are complete.</summary>
    public (string Text, int Index, int Total)? ObjectiveStatus()
    {
        if (Objective >= Def.Objectives.Count) return null;
        var o = Def.Objectives[Objective];
        string p = o.Type switch
        {
            "discover" => $"{o.Targets.Count(Discovered.Contains)}/{o.Targets.Count}",
            "discover_species" => SpeciesProgress(o),
            "collect" => $"{Math.Min(Gathered.GetValueOrDefault(o.Item ?? ""), o.Count ?? 1)}/{o.Count ?? 1}",
            "restore" => RestoreProgressText(o),
            "observe" => $"{Math.Min(o.Seconds ?? 3, Math.Floor(ObserveTime))}/{o.Seconds ?? 3}s",
            _ => "",
        };
        return (p != "" ? $"{o.Text} ({p})" : o.Text, Objective, Def.Objectives.Count);
    }

    string SpeciesProgress(ObjectiveDef o)
    {
        var missing = o.Targets.Where(t => !SeenSpecies.Contains(t)).ToList();
        string Name(string id) => Creatures.FirstOrDefault(c => c.Species.Id == id)?.Species.DisplayName ?? id;
        return $"{o.Targets.Count - missing.Count}/{o.Targets.Count}" + (missing.Count > 0 ? " — still to find: " + string.Join(", ", missing.Select(Name)) : "");
    }

    string RestoreProgressText(ObjectiveDef o)
    {
        var planted = Plantings.GetValueOrDefault(o.Zone ?? "")?.Count ?? 0;
        var steps = Def.Zones.FirstOrDefault(z => z.Id == o.Zone)?.Restoration?.Steps ?? 0;
        return planted < steps ? $"planted {planted}/{steps}" : $"growing {Math.Round(RestorationProgress(o.Zone ?? "") * 100)}%";
    }

    void StepCompanion(double dt)
    {
        var cd = Def.Companion;
        if (cd == null) return;
        // Trail the player at followDistance, behind their motion; catch up faster when far.
        var away = CompanionPos - Player;
        var d = away.Length;
        if (d > cd.FollowDistance)
        {
            var target = Player + away / d * cd.FollowDistance;
            var gap = CompanionPos.DistanceTo(target);
            var step = Math.Min(gap, Math.Min(cd.MaxSpeed, 1.5 + gap * 2.5) * dt);
            var prev = CompanionPos;
            CompanionPos = Env.Resolve(CompanionPos + (target - CompanionPos) / gap * step, 0.3, prev);
        }
        if (CompanionPos.DistanceTo(Player) > 12) CompanionPos = Player + new V2(-1, -1); // re-join if stuck far away
        // Sense undiscovered species.
        double best = double.MaxValue; Creature? nearest = null;
        foreach (var c in Creatures)
            if (!SeenSpecies.Contains(c.Species.Id)) { var cdist = c.Pos.DistanceTo(CompanionPos); if (cdist < best) { best = cdist; nearest = c; } }
        CompanionGlow = nearest == null || best > cd.SenseRange ? 0 : 1 - best / cd.SenseRange;
        if (nearest != null && CompanionGlow > 0.4 && _hinted.Add(nearest.Species.Id)) Events.Add($"{cd.Name} senses something nearby…");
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
            Metrics.FirstSeen[c.Species.Id] = Time;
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
