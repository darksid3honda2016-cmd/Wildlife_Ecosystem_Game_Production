// Player survival: health, hunger, thirst, energy (exhaustion), body temperature (cold/heat), campfires.
// All values 0..100. Rates per real second of sim time. Engine-free; driven from World.Step.
using System;
using System.Collections.Generic;
using System.Linq;

namespace Wildlife.Sim;

public sealed class Vitals
{
    public double Health = 100, Hunger = 100, Thirst = 100, Energy = 100, Temp = 60;
    public Vitals Copy() => (Vitals)MemberwiseClone();
}

public sealed record Campfire(double X, double Y, double LitAt) { public V2 Pos => new(X, Y); }

public static class Survival
{
    public const double HungerRate = 0.11, ThirstRate = 0.17, EnergyWalk = 0.06, EnergySprint = 0.6, EnergyRest = 0.5,
        TempRate = 0.6, ColdBelow = 35, HotAbove = 85, FireRange = 4.5, FireBurnSeconds = 300, FireCost = 3,
        DrinkRange = 1.8, BerryFood = 22, DrinkWater = 35, SprintFactor = 1.6, TiredBelow = 15;

    public static bool FireLit(World w, Campfire f) => w.Time - f.LitAt < FireBurnSeconds;

    /// <summary>Temperature the body drifts toward: daylight warmth, hide shelter, nearby lit campfires.</summary>
    public static double AmbientTemp(World w)
    {
        var t = 30 + 40 * (w.Daylight - 0.25) / 0.75;
        if (w.Hidden) t += 12;
        if (w.TorchOn) t += 6;
        foreach (var f in w.Campfires.Where(f => FireLit(w, f)))
        {
            var d = f.Pos.DistanceTo(w.Player);
            if (d < FireRange) t += 45 * (1 - d / FireRange);
        }
        return t;
    }

    public static bool NearWater(World w) => w.Def.Zones.Any(z => z.Type == "water" && Geometry.InShape(w.Player, z.Shape, DrinkRange));

    public static void Step(World w, double dt)
    {
        if (!w.TorchManual) w.TorchOn = w.Daylight < 0.5;
        var v = w.Vitals;
        var speed = w.PlayerVel.Length;
        v.Hunger = Math.Max(0, v.Hunger - HungerRate * dt);
        v.Thirst = Math.Max(0, v.Thirst - ThirstRate * dt * (v.Temp > HotAbove ? 2 : 1));
        v.Energy = speed > World.PlayerSpeed * 1.05 ? Math.Max(0, v.Energy - EnergySprint * dt)
                 : speed > 0.3 ? Math.Max(0, v.Energy - EnergyWalk * dt)
                 : Math.Min(100, v.Energy + EnergyRest * dt * (w.Hidden || AmbientTemp(w) > 60 ? 1.6 : 1));
        var target = AmbientTemp(w);
        v.Temp += (target - v.Temp) * Math.Min(1, TempRate * dt / 10);

        double dmg = 0;
        if (v.Hunger <= 0) dmg += 0.5;
        if (v.Thirst <= 0) dmg += 0.8;
        if (v.Temp < ColdBelow) dmg += (ColdBelow - v.Temp) * 0.04;
        if (v.Temp > HotAbove) dmg += (v.Temp - HotAbove) * 0.04;
        var comfy = v.Hunger > 50 && v.Thirst > 50 && v.Temp >= ColdBelow + 10 && v.Temp <= HotAbove - 5;
        v.Health = Math.Clamp(v.Health - dmg * dt + (dmg == 0 && comfy ? 0.25 * dt : 0), 0, 100);

        Warn(w, "cold", v.Temp < ColdBelow + 5, "You're getting cold — find a fire or shelter");
        Warn(w, "hot", v.Temp > HotAbove - 3, "Too hot — step away from the fire");
        Warn(w, "hungry", v.Hunger < 20, "You're hungry — eat berries");
        Warn(w, "thirsty", v.Thirst < 20, "You're thirsty — drink at the pond");
        Warn(w, "tired", v.Energy < TiredBelow, "Exhausted — rest a moment");

        if (v.Health <= 0)
        {
            w.Player = w.Def.Spawns.First(s => s.Kind == "player") is var sp ? new V2(sp.X, sp.Y) : w.Player;
            w.PlayerVel = V2.Zero; w.CompanionPos = w.Player + new V2(-1, -1);
            w.Vitals = new Vitals { Health = 60, Hunger = 60, Thirst = 60, Energy = 60, Temp = 60 };
            w.Events.Add("You collapsed — Crythyn led you back to safety");
        }
    }

    // One toast per condition until it clears.
    static void Warn(World w, string key, bool on, string text)
    {
        if (on && w.Warned.Add(key)) w.Events.Add(text);
        else if (!on) w.Warned.Remove(key);
    }

    /// <summary>Light a campfire here (costs sticks). Returns false with a reason event if not possible.</summary>
    public static bool BuildCampfire(World w)
    {
        if (w.Inventory.GetValueOrDefault("sticks") < FireCost) { w.Events.Add($"Need {FireCost} sticks for a campfire"); return false; }
        if (w.Campfires.Any(f => FireLit(w, f) && f.Pos.DistanceTo(w.Player) < 3)) { w.Events.Add("A fire is already burning here"); return false; }
        if (w.Env.Blocked(w.Player, 0.6) || NearWater(w) && w.Def.Zones.Any(z => z.Type == "water" && Geometry.InShape(w.Player, z.Shape, 0.5))) { w.Events.Add("Can't build a fire here"); return false; }
        w.Inventory["sticks"] -= (int)FireCost;
        w.Campfires.Add(new Campfire(w.Player.X, w.Player.Y + 1.2, w.Time));
        w.Events.Add("Campfire lit");
        return true;
    }
}
