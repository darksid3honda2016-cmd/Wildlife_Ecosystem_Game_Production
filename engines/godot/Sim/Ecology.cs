// Food stocks (0–1) per food object and per grass grid cell. Feeding depletes a source; stocks regrow over time.
// Sources are keyed "o:<object index>" or "g:<cellX>,<cellY>". Missing entries are full (1.0) — only depleted ones are stored.
using System;
using System.Collections.Generic;
using System.Linq;

namespace Wildlife.Sim;

public sealed class Ecology
{
    public readonly EcologyDef Cfg;
    readonly WorldDef _def;
    public readonly Dictionary<int, double> Objects = new();
    public readonly Dictionary<(int X, int Y), double> Grass = new();

    public Ecology(WorldDef def) { _def = def; Cfg = def.Ecology ?? new EcologyDef(); }

    public (int X, int Y) Cell(V2 p) => ((int)Math.Floor(p.X / Cfg.GrassCell), (int)Math.Floor(p.Y / Cfg.GrassCell));
    public double GrassAt(V2 p) => Grass.GetValueOrDefault(Cell(p), 1);
    public double ObjectStock(int i) => Objects.GetValueOrDefault(i, 1);

    public static string ObjectKey(int i) => $"o:{i}";
    public string GrassKey(V2 p) { var c = Cell(p); return $"g:{c.X},{c.Y}"; }

    public double StockOf(string key)
    {
        if (key.StartsWith("o:")) return ObjectStock(int.Parse(key[2..]));
        var xy = key[2..].Split(',');
        return Grass.GetValueOrDefault((int.Parse(xy[0]), int.Parse(xy[1])), 1);
    }

    public void Deplete(string key, double amount)
    {
        if (amount <= 0) return;
        if (key.StartsWith("o:")) { var i = int.Parse(key[2..]); Objects[i] = Math.Max(0, ObjectStock(i) - amount); return; }
        var xy = key[2..].Split(','); var c = (int.Parse(xy[0]), int.Parse(xy[1]));
        Grass[c] = Math.Max(0, Grass.GetValueOrDefault(c, 1) - amount);
    }

    public void Regrow(double dt)
    {
        var rates = Cfg.RegrowPerSecond;
        foreach (var i in Objects.Keys.ToList())
        {
            var v = Objects[i] + rates.GetValueOrDefault(_def.Objects[i].Type) * dt;
            if (v >= 1) Objects.Remove(i); else Objects[i] = v;
        }
        var g = rates.GetValueOrDefault("grass");
        foreach (var c in Grass.Keys.ToList())
        {
            var v = Grass[c] + g * dt;
            if (v >= 1) Grass.Remove(c); else Grass[c] = v;
        }
    }
}
