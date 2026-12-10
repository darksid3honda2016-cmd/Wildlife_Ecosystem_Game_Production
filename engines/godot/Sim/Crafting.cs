// Tools: craft at the workbench, use for chopping, mining, digging, fishing; repair at the anvil; cook fish at a campfire.
using System;
using System.Collections.Generic;
using System.Linq;

namespace Wildlife.Sim;

public static class Crafting
{
    public sealed record Recipe(string Tool, string Label, Dictionary<string, int> Cost);
    public static readonly Recipe[] Recipes =
    {
        new("axe", "Stone axe", new() { ["sticks"] = 3, ["stone"] = 2 }),
        new("pickaxe", "Pickaxe", new() { ["sticks"] = 3, ["stone"] = 3 }),
        new("shovel", "Shovel", new() { ["wood"] = 2, ["stone"] = 1 }),
        new("spear", "Fishing spear", new() { ["sticks"] = 2, ["stone"] = 1 }),
        new("rod", "Fishing rod", new() { ["sticks"] = 3, ["seeds"] = 1 }),
        new("bow", "Bow", new() { ["wood"] = 2, ["sticks"] = 2 }),
    };
    public const double UseWear = 8, StationRange = 2.2, ToolRange = 1.4, StockMax = 3, StockRegrowSeconds = 60, DigCooldown = 15, FishCooldown = 3;
    public static readonly Dictionary<string, int> RepairCost = new() { ["stone"] = 1, ["wood"] = 1 };
    public static readonly Dictionary<string, double> FoodValue = new() { ["cooked_fish"] = 40, ["berries"] = 22, ["roots"] = 15, ["fish"] = 10 };

    public static V2? Workbench(World w) => w.Def.Camp?.Workbench is { Length: 2 } p ? new V2(p[0], p[1]) : null;
    public static V2? Target(World w) => w.Def.Camp?.Target is { Length: 2 } p ? new V2(p[0], p[1]) : null;
    public const double ShootRange = 9, ShootCooldown = 2;
    public static V2? Anvil(World w) => w.Def.Camp?.Anvil is { Length: 2 } p ? new V2(p[0], p[1]) : null;
    public static bool Has(World w, string tool) => w.Tools.ContainsKey(tool);
    static bool Affordable(World w, Dictionary<string, int> cost) => cost.All(kv => w.Inventory.GetValueOrDefault(kv.Key) >= kv.Value);
    public static bool CanCraft(World w, Recipe r) => AtWorkbench(w) && !Has(w, r.Tool) && Affordable(w, r.Cost);
    public static bool AtWorkbench(World w) => Workbench(w) is V2 p && p.DistanceTo(w.Player) <= StationRange;
    public static bool AtAnvil(World w) => Anvil(w) is V2 p && p.DistanceTo(w.Player) <= StationRange;

    public static bool Craft(World w, string tool)
    {
        var r = Recipes.FirstOrDefault(x => x.Tool == tool);
        if (r == null || !CanCraft(w, r)) return false;
        foreach (var kv in r.Cost) w.Inventory[kv.Key] -= kv.Value;
        w.Tools[tool] = 100;
        w.Events.Add($"Crafted {r.Label}");
        return true;
    }

    static void Wear(World w, string tool)
    {
        w.Tools[tool] -= UseWear;
        if (w.Tools[tool] <= 0) { w.Tools.Remove(tool); w.Events.Add($"Your {tool} broke — craft a new one or repair sooner"); }
    }

    static void Add(World w, string item, int n = 1) { w.Inventory[item] = w.Inventory.GetValueOrDefault(item) + n; w.Gathered[item] = w.Gathered.GetValueOrDefault(item) + n; }

    /// <summary>Wood/stone left in a tree/rock (object index), regrowing over time.</summary>
    static double Stock(World w, int i) { var s = w.ObjectStock.GetValueOrDefault(i, StockMax); return s; }
    public static void Regrow(World w, double dt)
    {
        foreach (var k in w.ObjectStock.Keys.ToList()) { var v = w.ObjectStock[k] + dt / StockRegrowSeconds; if (v >= StockMax) w.ObjectStock.Remove(k); else w.ObjectStock[k] = v; }
    }

    static int NearObject(World w, params string[] types)
    {
        for (int i = 0; i < w.Def.Objects.Count; i++)
        {
            var o = w.Def.Objects[i];
            if (types.Contains(o.Type) && o.Pos.DistanceTo(w.Player) <= o.R + ToolRange) return i;
        }
        return -1;
    }

    static bool Hot(World w) => w.Campfires.Any(f => Survival.FireLit(w, f) && f.Pos.DistanceTo(w.Player) <= 2.5);
    public static string? BestFood(World w) => FoodValue.Keys.FirstOrDefault(k => w.Inventory.GetValueOrDefault(k) > 0);

    /// <summary>Tool / station actions, in priority order (after gather/build/plant).</summary>
    public static PlayerAction? Available(World w)
    {
        if (AtWorkbench(w)) return new("craft_menu", "Craft", true);
        if (AtAnvil(w) && w.Tools.Values.Any(d => d < 100))
            return Affordable(w, RepairCost) ? new("repair", "Repair tools", true) : new("repair", "Need 1 stone, 1 wood", false);
        if (Hot(w) && w.Inventory.GetValueOrDefault("fish") > 0) return new("cook", "Cook fish", true);
        if (Has(w, "axe") && NearObject(w, "tree") is var t and >= 0)
            return Stock(w, t) >= 1 ? new("chop", "Chop wood", true) : new("chop", "Tree needs time", false);
        if (Has(w, "pickaxe") && NearObject(w, "rock") is var r and >= 0)
            return Stock(w, r) >= 1 ? new("mine", "Mine stone", true) : new("mine", "Rock is bare", false);
        if (Has(w, "bow") && Target(w) is V2 tg && tg.DistanceTo(w.Player) <= ShootRange && tg.DistanceTo(w.Player) > 2.5)
            return w.Time >= w.ShootReadyAt ? new("shoot", "Shoot at target", true) : new("shoot", "Nocking an arrow…", false);
        if ((Has(w, "rod") || Has(w, "spear")) && Survival.NearWater(w))
            return w.Time >= w.FishReadyAt ? new("fish", Has(w, "rod") ? "Fish" : "Spear fish", true) : new("fish", "Waiting for a bite…", false);
        return null;
    }

    /// <summary>Lower-priority than drinking/eating: digging for roots.</summary>
    public static PlayerAction? Dig(World w) =>
        Has(w, "shovel") && w.Env.ZoneAt(w.Player) is null or { Type: "meadow" or "forest" } && w.Vitals.Hunger < 95
            ? (w.Time >= w.DigReadyAt ? new("dig", "Dig for roots", true) : null) : null;

    public static void Do(World w, PlayerAction a)
    {
        switch (a.Type)
        {
            case "repair":
                foreach (var kv in RepairCost) w.Inventory[kv.Key] -= kv.Value;
                foreach (var k in w.Tools.Keys.ToList()) w.Tools[k] = 100;
                w.Events.Add("Tools repaired");
                break;
            case "cook":
                w.Inventory["fish"]--; Add(w, "cooked_fish"); w.Events.Add("Cooked a fish");
                break;
            case "chop":
            {
                var i = NearObject(w, "tree"); w.ObjectStock[i] = Stock(w, i) - 1; Add(w, "wood"); Wear(w, "axe"); w.AnimCue = "chop"; w.AnimCueAt = w.Time; w.Events.Add("+1 wood");
                break;
            }
            case "mine":
            {
                var i = NearObject(w, "rock"); w.ObjectStock[i] = Stock(w, i) - 1; Add(w, "stone"); Wear(w, "pickaxe"); w.AnimCue = "mine"; w.AnimCueAt = w.Time; w.Events.Add("+1 stone");
                break;
            }
            case "fish":
            {
                var rod = Has(w, "rod");
                w.FishReadyAt = w.Time + FishCooldown; w.AnimCue = "fish"; w.AnimCueAt = w.Time;
                if (w.Rng.Next() < (rod ? 0.7 : 0.45)) { Add(w, "fish"); w.Events.Add("Caught a fish!"); } else w.Events.Add("Nothing biting…");
                Wear(w, rod ? "rod" : "spear");
                break;
            }
            case "shoot":
                w.ShootReadyAt = w.Time + ShootCooldown; w.AnimCue = "shoot"; w.AnimCueAt = w.Time;
                var hit = w.Rng.Next(); w.ShotResult = hit < 0.25 ? 0 : hit < 0.7 ? 1 : 2; w.Events.Add(w.ShotResult == 0 ? "Bullseye!" : w.ShotResult == 1 ? "Hit the target" : "Missed");
                w.Tools["bow"] -= UseWear / 2; if (w.Tools["bow"] <= 0) { w.Tools.Remove("bow"); w.Events.Add("Your bow broke — craft a new one or repair sooner"); }
                break;
            case "dig":
                w.DigReadyAt = w.Time + DigCooldown; w.AnimCue = "dig"; w.AnimCueAt = w.Time; Add(w, "roots"); Wear(w, "shovel"); w.Events.Add("Dug up edible roots");
                break;
        }
    }
}
