// Versioned save format — same JSON shape as the Three.js build (Docs/DATA_SCHEMA.md "Save format v1").
// Stores only plain data keyed by stable ids. ApplySave validates every field and never throws on bad input.
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Wildlife.Sim;

public static class Save
{
    public const int Version = 1;

    public static string Serialize(World w)
    {
        var o = new JsonObject
        {
            ["saveVersion"] = Version,
            ["worldId"] = w.Def.Id,
            ["savedAt"] = DateTime.UtcNow.ToString("o"),
            ["time"] = w.Time,
            ["player"] = Pt(w.Player.X, w.Player.Y),
            ["inventory"] = Counts(w.Inventory),
            ["vitals"] = new JsonObject { ["health"] = w.Vitals.Health, ["hunger"] = w.Vitals.Hunger, ["thirst"] = w.Vitals.Thirst, ["energy"] = w.Vitals.Energy, ["temp"] = w.Vitals.Temp },
            ["tools"] = new JsonObject(w.Tools.Select(kv => KeyValuePair.Create(kv.Key, (JsonNode?)kv.Value))),
            ["campfires"] = new JsonArray(w.Campfires.Select(f => (JsonNode?)new JsonObject { ["x"] = f.X, ["y"] = f.Y, ["t"] = f.LitAt }).ToArray()),
            ["gathered"] = Counts(w.Gathered),
            ["resources"] = new JsonObject(w.Resources.Select(r => KeyValuePair.Create(r.Id, (JsonNode?)r.Amount))),
            ["plantings"] = new JsonObject(w.Plantings.Select(kv => KeyValuePair.Create(kv.Key,
                (JsonNode?)new JsonArray(kv.Value.Select(p => (JsonNode?)new JsonObject { ["x"] = p.X, ["y"] = p.Y, ["t"] = p.T }).ToArray())))),
            ["built"] = new JsonArray(w.Built.Select(s => (JsonNode?)s).ToArray()),
            ["objective"] = w.Objective,
            ["observeTime"] = w.ObserveTime,
            ["discovered"] = new JsonArray(w.Discovered.Select(s => (JsonNode?)s).ToArray()),
            ["seenSpecies"] = new JsonArray(w.SeenSpecies.Select(s => (JsonNode?)s).ToArray()),
            ["metrics"] = JsonSerializer.SerializeToNode(w.Metrics, DataJson.Options),
            ["food"] = new JsonObject
            {
                ["objects"] = new JsonObject(w.Food.Objects.Select(kv => KeyValuePair.Create(kv.Key.ToString(), (JsonNode?)kv.Value))),
                ["grass"] = new JsonObject(w.Food.Grass.Select(kv => KeyValuePair.Create($"{kv.Key.X},{kv.Key.Y}", (JsonNode?)kv.Value))),
            },
            ["creatures"] = new JsonArray(w.Creatures.Select(c => (JsonNode?)new JsonObject
            { ["kind"] = c.Species.Id,
                ["id"] = c.Id, ["x"] = c.Pos.X, ["y"] = c.Pos.Y, ["hunger"] = c.Needs.Hunger, ["thirst"] = c.Needs.Thirst, ["fatigue"] = c.Needs.Fatigue,
            }).ToArray()),
        };
        return o.ToJsonString();
    }

    static JsonObject Pt(double x, double y) => new() { ["x"] = x, ["y"] = y };
    static JsonObject Counts(Dictionary<string, int> d) => new(d.Select(kv => KeyValuePair.Create(kv.Key, (JsonNode?)kv.Value)));

    // ---- tolerant readers ----
    static double Num(JsonElement e, string k, double dflt) =>
        e.ValueKind == JsonValueKind.Object && e.TryGetProperty(k, out var v) && v.ValueKind == JsonValueKind.Number && double.IsFinite(v.GetDouble()) ? v.GetDouble() : dflt;
    static JsonElement Get(JsonElement e, string k) =>
        e.ValueKind == JsonValueKind.Object && e.TryGetProperty(k, out var v) ? v : default;
    static V2? PtOf(JsonElement e) =>
        e.ValueKind == JsonValueKind.Object && Get(e, "x").ValueKind == JsonValueKind.Number && Get(e, "y").ValueKind == JsonValueKind.Number
            && double.IsFinite(Get(e, "x").GetDouble()) && double.IsFinite(Get(e, "y").GetDouble())
            ? new V2(Get(e, "x").GetDouble(), Get(e, "y").GetDouble()) : null;
    static List<string> Strs(JsonElement e) =>
        e.ValueKind == JsonValueKind.Array ? e.EnumerateArray().Where(x => x.ValueKind == JsonValueKind.String).Select(x => x.GetString()!).ToList() : new();
    static Dictionary<string, int> CountsOf(JsonElement e) =>
        e.ValueKind != JsonValueKind.Object ? new() : e.EnumerateObject()
            .Where(p => p.Value.ValueKind == JsonValueKind.Number && p.Value.GetDouble() >= 0 && double.IsFinite(p.Value.GetDouble()))
            .ToDictionary(p => p.Name, p => (int)p.Value.GetDouble());
    static Dictionary<string, double> TimesOf(JsonElement e) =>
        e.ValueKind != JsonValueKind.Object ? new() : e.EnumerateObject()
            .Where(p => p.Value.ValueKind == JsonValueKind.Number && double.IsFinite(p.Value.GetDouble()))
            .ToDictionary(p => p.Name, p => p.Value.GetDouble());

    /// <summary>Apply save JSON onto a freshly created world. Returns null on success, or a reason it was rejected.</summary>
    public static string? Apply(World w, string json)
    {
        JsonElement d;
        try { d = JsonDocument.Parse(json).RootElement; } catch (JsonException e) { return $"corrupted save ({e.Message})"; }
        if (Get(d, "saveVersion").ValueKind != JsonValueKind.Number) return "not a save file";
        var ver = Get(d, "saveVersion").GetDouble();
        if (ver > Version) return $"save version {ver} is newer than supported {Version}";
        if (Get(d, "worldId").ValueKind != JsonValueKind.String || Get(d, "worldId").GetString() != w.Def.Id) return "save is for a different world";

        w.Time = Num(d, "time", 0);
        if (PtOf(Get(d, "player")) is V2 p && !w.Env.Blocked(p, World.PlayerRadius)) { w.Player = p; w.CompanionPos = p + new V2(-1, -1); }
        w.Inventory.Clear(); foreach (var kv in CountsOf(Get(d, "inventory"))) w.Inventory[kv.Key] = kv.Value;
        w.Gathered.Clear(); foreach (var kv in CountsOf(Get(d, "gathered"))) w.Gathered[kv.Key] = kv.Value;
        var res = CountsOf(Get(d, "resources"));
        foreach (var r in w.Resources) if (res.TryGetValue(r.Id, out var a)) r.Amount = Math.Min(a, r.Max);

        var plantings = Get(d, "plantings");
        if (plantings.ValueKind == JsonValueKind.Object)
            foreach (var zp in plantings.EnumerateObject())
            {
                var z = w.Def.Zones.FirstOrDefault(z => z.Id == zp.Name && z.Restoration != null);
                if (z == null || zp.Value.ValueKind != JsonValueKind.Array) continue;
                // Planting time t is optional (older saves): missing = fully grown.
                w.Plantings[z.Id] = zp.Value.EnumerateArray().Select(q => PtOf(q) is V2 v ? new Planting(v.X, v.Y, Num(q, "t", -1e9)) : null)
                    .Where(q => q != null).Select(q => q!).Take(z.Restoration!.Steps).ToList();
            }
        foreach (var z in w.Def.Zones) if (z.Restoration != null && w.RestorationProgress(z.Id) >= 1) w.CompleteRestoration(z, silent: true);

        w.Built.Clear(); w.Built.AddRange(Strs(Get(d, "built")).Where(id => w.Def.BuildSites.Any(s => s.Id == id)).Distinct());
        w.Objective = (int)Math.Clamp(Math.Floor(Num(d, "objective", 0)), 0, w.Def.Objectives.Count);
        w.ObserveTime = Num(d, "observeTime", 0);
        w.Discovered.Clear(); w.Discovered.AddRange(Strs(Get(d, "discovered")));
        w.SeenSpecies.Clear(); w.SeenSpecies.AddRange(Strs(Get(d, "seenSpecies")));
        var m = Get(d, "metrics");
        w.Metrics = new Metrics { FirstSeen = TimesOf(Get(m, "firstSeen")), ObjectiveAt = TimesOf(Get(m, "objectiveAt")), Recoveries = (int)Num(m, "recoveries", 0) };

        // Food stocks (optional; absent in older saves = everything full).
        var food = Get(d, "food");
        foreach (var kv in TimesOf(Get(food, "objects")))
            if (int.TryParse(kv.Key, out var i) && i >= 0 && i < w.Def.Objects.Count) w.Food.Objects[i] = Math.Clamp(kv.Value, 0, 1);
        foreach (var kv in TimesOf(Get(food, "grass")))
        {
            var xy = kv.Key.Split(',');
            if (xy.Length == 2 && int.TryParse(xy[0], out var gx) && int.TryParse(xy[1], out var gy)) w.Food.Grass[(gx, gy)] = Math.Clamp(kv.Value, 0, 1);
        }

        var creatures = Get(d, "creatures");
        if (creatures.ValueKind == JsonValueKind.Array)
        {
            // Population changes: drop animals absent from the save, recreate saved ones by kind.
            var saved = creatures.EnumerateArray().Where(e => e.ValueKind == JsonValueKind.Object).ToList();
            string? Str(JsonElement e, string k) => Get(e, k).ValueKind == JsonValueKind.String ? Get(e, k).GetString() : null;
            if (saved.All(e => Str(e, "kind") != null)) w.Creatures.RemoveAll(c => !saved.Any(e => Str(e, "id") == c.Id));
            foreach (var e in saved)
                if (Str(e, "id") is { } id && w.SpeciesDefs.FirstOrDefault(x => x.Id == Str(e, "kind")) is { } sp && !w.Creatures.Any(c => c.Id == id))
                    w.Creatures.Add(new Creature(id, sp, V2.Zero, new Needs()));
        }
        if (creatures.ValueKind == JsonValueKind.Array)
            foreach (var ce in creatures.EnumerateArray())
            {
                if (Get(ce, "id").ValueKind != JsonValueKind.String) continue;
                var c = w.Creatures.FirstOrDefault(c => c.Id == Get(ce, "id").GetString());
                if (c == null || PtOf(ce) is not V2 q) continue;
                if (c.Flies || !w.Env.Blocked(q, Creature.Radius * 0.5)) { c.Pos = q; c.Home = q; }
                double Clamp01(string k, double dflt) => Math.Clamp(Num(ce, k, dflt), 0, 1);
                c.Needs = new Needs { Hunger = Clamp01("hunger", c.Needs.Hunger), Thirst = Clamp01("thirst", c.Needs.Thirst), Fatigue = Clamp01("fatigue", c.Needs.Fatigue) };
                c.State = "idle"; c.Target = null; c.Timer = 1;
            }
        var vt = Get(d, "vitals");
        if (vt.ValueKind == JsonValueKind.Object)
        {
            double V(string k, double dflt) => Math.Clamp(Num(vt, k, dflt), 0, 100);
            w.Vitals = new Vitals { Health = V("health", 100), Hunger = V("hunger", 100), Thirst = V("thirst", 100), Energy = V("energy", 100), Temp = V("temp", 60) };
            if (w.Vitals.Health <= 0) w.Vitals.Health = 60;
        }
        var tl = Get(d, "tools");
        if (tl.ValueKind == JsonValueKind.Object)
            foreach (var tp in tl.EnumerateObject()) if (Crafting.Recipes.Any(r => r.Tool == tp.Name) && tp.Value.ValueKind == JsonValueKind.Number) w.Tools[tp.Name] = Math.Clamp(tp.Value.GetDouble(), 1, 100);
        var cf = Get(d, "campfires");
        if (cf.ValueKind == JsonValueKind.Array)
            foreach (var e in cf.EnumerateArray()) if (PtOf(e) is V2 fp) w.Campfires.Add(new Campfire(fp.X, fp.Y, Num(e, "t", -1e9)));
        w.Events.Clear();
        return null;
    }
}
