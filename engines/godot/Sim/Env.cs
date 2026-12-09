// Static world queries shared by player and creatures. Port of engines/threejs/src/sim/env.ts (same rules, same data).
using System;
using System.Collections.Generic;
using System.Linq;

namespace Wildlife.Sim;

public sealed class Env
{
    static readonly Dictionary<string, string[]> DietObjects = new()
    {
        ["flowers"] = new[] { "flowers" }, ["browse"] = new[] { "bush" }, ["nectar"] = new[] { "flowers" }, ["fruit"] = new[] { "bush" },
    };
    static readonly HashSet<string> GrassFree = new() { "water", "path", "degraded", "forest" };
    public static readonly string[] HabitatKeys = { "food", "water", "shelter", "vegetation", "safety" };
    const double WaterReach = 25;

    public readonly BoundsDef Bounds;
    readonly WorldDef? _def;
    readonly List<ObjectDef> _blockers = new();
    readonly List<ZoneDef> _blockZones = new();
    readonly List<ZoneDef> _zonesTopFirst = new();
    readonly List<ZoneDef> _waters = new();
    /// <summary>Restoration progress 0–1 per zone id (supplied by world state).</summary>
    public Func<string, double> ProgressOf = _ => 0;
    /// <summary>Food stocks (null for open test fields: everything full).</summary>
    public Ecology? Food;
    /// <summary>Current hour 0–24 (set by World each step; 12 = always-day default for tests).</summary>
    public double Hour = 12;

    Env(BoundsDef b, WorldDef? def) { Bounds = b; _def = def; }

    /// <summary>Open field with bounds only (fixture tests).</summary>
    public static Env Open(double minX, double minY, double maxX, double maxY) => new(new BoundsDef { MinX = minX, MinY = minY, MaxX = maxX, MaxY = maxY }, null);

    public static Env FromWorld(WorldDef def)
    {
        var e = new Env(def.Bounds, def);
        e._blockers.AddRange(def.Objects.Where(o => o.Blocks));
        e._blockZones.AddRange(def.Zones.Where(z => z.BlocksPlayer && z.Shape.Kind == "circle"));
        e._waters.AddRange(def.Zones.Where(z => z.Type == "water" && z.Shape.Kind == "circle"));
        e._zonesTopFirst.AddRange(Enumerable.Reverse(def.Zones));
        return e;
    }

    public static double SuitabilityOf(IReadOnlyDictionary<string, double> pref, IReadOnlyDictionary<string, double> h)
    {
        double num = 0, den = 0;
        foreach (var k in HabitatKeys) { var w = pref.GetValueOrDefault(k); num += w * h[k]; den += w; }
        return den > 0 ? num / den : 0;
    }

    public V2 Clamp(V2 p, double r) => new(Math.Clamp(p.X, Bounds.MinX + r, Bounds.MaxX - r), Math.Clamp(p.Y, Bounds.MinY + r, Bounds.MaxY - r));

    /// <summary>Resolve a circle out of blockers and into bounds; if still pinched and prev given, returns prev.</summary>
    public V2 Resolve(V2 p, double r, V2? prev = null)
    {
        if (_def == null) return Clamp(p, r);
        for (int i = 0; i < 4; i++)
        {
            var before = p;
            foreach (var o in _blockers) p = Geometry.PushOut(p, r, o.Pos, o.R);
            foreach (var z in _blockZones) p = Geometry.PushOut(p, r, z.Shape.Center, z.Shape.R);
            p = Clamp(p, r);
            if (p == before) break;
        }
        if (prev is V2 pv && Blocked(p, r - 0.01)) return pv;
        return p;
    }

    public bool Blocked(V2 p, double r)
    {
        if (_def == null) return false;
        foreach (var o in _blockers) if (p.DistanceTo(o.Pos) < r + o.R) return true;
        foreach (var z in _blockZones) if (Geometry.InShape(p, z.Shape, r)) return true;
        return false;
    }

    public ZoneDef? ZoneAt(V2 p) => _zonesTopFirst.FirstOrDefault(z => Geometry.InShape(p, z.Shape));

    public Dictionary<string, double> HabitatAt(V2 p)
    {
        var h = HabitatKeys.ToDictionary(k => k, _ => 0.5);
        if (_def == null) return h;
        var z = ZoneAt(p);
        var type = z?.Type ?? _def.BaseZone;
        if (_def.ZoneDefaults.TryGetValue(type, out var dflt)) foreach (var kv in dflt) h[kv.Key] = kv.Value;
        if (z?.Habitat != null) foreach (var kv in z.Habitat) h[kv.Key] = kv.Value;
        // Grazed grass lowers local food value (40% floor: cover and seeds remain).
        if (Food != null && IsGrassy(z)) h["food"] *= 0.4 + 0.6 * Food.GrassAt(p);
        if (z?.Restoration != null)
        {
            // Restoring zones blend toward restoredHabitat (over meadow defaults) by progress.
            var t = ProgressOf(z.Id);
            var to = new Dictionary<string, double>(_def.ZoneDefaults.GetValueOrDefault("meadow") ?? new());
            foreach (var kv in z.Restoration.RestoredHabitat) to[kv.Key] = kv.Value;
            foreach (var k in HabitatKeys) h[k] = h[k] + ((to.TryGetValue(k, out var v) ? v : h[k]) - h[k]) * t;
        }
        foreach (var w in _waters)
        {
            var d = Math.Max(0, p.DistanceTo(w.Shape.Center) - w.Shape.R);
            h["water"] = Math.Max(h["water"], 1 - d / WaterReach);
        }
        return h;
    }

    public double Suitability(IReadOnlyDictionary<string, double> pref, V2 p) => SuitabilityOf(pref, HabitatAt(p));

    static V2 Beside(V2 o, V2 from, double offset)
    {
        var d = from - o; var l = d.Length;
        return o + (l > 0 ? d / l : new V2(1, 0)) * offset;
    }

    bool IsGrassy(ZoneDef? z) => z == null || !GrassFree.Contains(z.Type) || (z.Restoration != null && ProgressOf(z.Id) >= 1);

    public V2? FoodNear(IReadOnlyList<string> diet, V2 from, double range, Rng rng) => FoodNear(diet, from, range, rng, out _);

    /// <summary>Nearest food spot with enough stock; source = ecology key of the food it belongs to.</summary>
    public V2? FoodNear(IReadOnlyList<string> diet, V2 from, double range, Rng rng, out string? source)
    {
        source = null;
        if (_def == null) return null;
        // Hysteresis: feeding stops below MinFood, but a source must regrow to 2× MinFood before it is chosen again.
        var min = (Food?.Cfg.MinFood ?? 0) * 2;
        var types = new HashSet<string>(diet.SelectMany(d => DietObjects.GetValueOrDefault(d) ?? Array.Empty<string>()));
        V2? best = null; var bd = range;
        for (int i = 0; i < _def.Objects.Count; i++)
        {
            var o = _def.Objects[i];
            if (!types.Contains(o.Type) || (Food != null && Food.ObjectStock(i) < min)) continue;
            var d = o.Pos.DistanceTo(from);
            if (d < bd) { var spot = Beside(o.Pos, from, o.Blocks ? o.R + 0.4 : 0); if (!Blocked(spot, 0.3)) { best = spot; bd = d; source = Ecology.ObjectKey(i); } }
        }
        if (best != null) return best;
        var mousing = diet.Contains("small_prey");
        if (diet.Contains("grass") || mousing)
        {
            for (int i = 0; i < 12; i++)
            {
                var a = rng.Next() * Math.PI * 2; var r = 2 + rng.Next() * (range - 2);
                var p = from + new V2(Math.Cos(a), Math.Sin(a)) * r;
                if (p.X < Bounds.MinX + 1 || p.X > Bounds.MaxX - 1 || p.Y < Bounds.MinY + 1 || p.Y > Bounds.MaxY - 1) continue;
                if (!IsGrassy(ZoneAt(p)) || Blocked(p, 0.4)) continue;
                // Small prey (voles/insects) are foraged in open grass off-screen: no grass depletion.
                if (mousing) { source = null; return p; }
                if (Food == null || Food.GrassAt(p) >= min) { source = Food?.GrassKey(p); return p; }
            }
        }
        return null;
    }

    public V2? WaterNear(V2 from, double range)
    {
        V2? best = null; var bd = range;
        foreach (var z in _waters)
        {
            var d = from.DistanceTo(z.Shape.Center) - z.Shape.R;
            if (d < bd) { best = Beside(z.Shape.Center, from, z.Shape.R + 0.45); bd = d; }
        }
        return best;
    }

    public V2? ShelterNear(IReadOnlyList<string> types, V2 from, double range)
    {
        if (_def == null) return null;
        V2? best = null; var bd = range;
        foreach (var o in _def.Objects)
        {
            if (!types.Contains(o.Type)) continue;
            var d = o.Pos.DistanceTo(from);
            if (d < bd) { var spot = Beside(o.Pos, from, o.R + 0.45); if (!Blocked(spot, 0.3)) { best = spot; bd = d; } }
        }
        return best;
    }
}

public static class Geometry
{
    public static bool InShape(V2 p, ShapeDef s, double inflate = 0)
    {
        var d = p - s.Center;
        if (s.Kind == "circle") return d.Length < s.R + inflate;
        var l = d.Rotated(-s.Rot);
        return Math.Abs(l.X) < s.W / 2 + inflate && Math.Abs(l.Y) < s.H / 2 + inflate;
    }

    public static V2 PushOut(V2 p, double r, V2 c, double cr)
    {
        var d = p - c; var dist = d.Length; var min = r + cr;
        if (dist >= min) return p;
        var n = dist > 1e-6 ? d / dist : new V2(1, 0);
        return c + n * min;
    }
}
