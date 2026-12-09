// Needs-driven creature state machine. Port of engines/threejs/src/sim/creature.ts (same rules, same data).
// Priority: threat (alert/flee) > most urgent need (water/food/rest) > idle<->roam. Predators stalk/hunt; hunts always end safely.
using System;
using System.Collections.Generic;
using System.Linq;

namespace Wildlife.Sim;

public sealed record Threat(string Kind, V2 Pos, double Stealth = 0);

public sealed class Needs { public double Hunger = 0.2, Thirst = 0.2, Fatigue = 0.2; }

public sealed class Creature
{
    /// <summary>Longest continuous flee; then the animal settles and ignores distant threats for BraverySeconds.</summary>
    public const double MaxFleeSeconds = 10, BraverySeconds = 8;
    /// <summary>Give up on unreachable targets (no pathfinding yet): roam / seek trips time out.</summary>
    public const double MaxRoamSeconds = 12, MaxSeekSeconds = 25, InterruptedHuntCooldown = 15, OpportunityFactor = 0.75, HabituationDecaySeconds = 30, MaxBravery = 60;
    const double HomeRadius = 6, Arrive = 0.4, RestSense = 0.6, SearchRange = 18, InvestigateSeconds = 3;
    public const double Radius = 0.3, Satisfied = 0.1, DodgeDistance = 0.8;
    static readonly HashSet<string> Calm = new() { "idle", "roam", "seek_food", "feed", "seek_water", "drink", "seek_rest", "rest", "return", "investigate", "stalk", "hunt_attempt" };

    public readonly string Id;
    public readonly SpeciesDef Species;
    public V2 Pos, Home;
    public string State = "idle";
    public double StateTime, Timer = 2, Stuck, HuntCooldown, LodAcc;
    public V2? Target, ThreatPos;
    public Needs Needs = new();
    public bool StartedFleeing;
    public int Transitions, Hunts;
    public Creature? Quarry;
    public string Tier = "full";
    /// <summary>Ecology key of the food being sought/eaten (null = untracked).</summary>
    public string? FoodSource;
    /// <summary>Seconds left during which only close threats (inside half detect range) trigger a reaction.</summary>
    public double Bravery;
    /// <summary>Habituation level: grows with each flee, decays 1 per HabituationDecaySeconds; scales Bravery after fleeing.</summary>
    public double Habituation;

    public Creature(string id, SpeciesDef species, V2 pos, Needs? needs = null)
    {
        Id = id; Species = species; Pos = pos; Home = pos;
        if (needs != null) Needs = needs;
    }

    public bool Flies => Species.Movement.Flies;
    bool Can(string s) => Species.Behaviors.Contains(s);
    public const double UrgentNeed = 0.85;

    /// <summary>True if hour falls in one of the species' active windows (to &lt; from wraps midnight). No windows = always active.</summary>
    public static bool ActiveAt(SpeciesDef sp, double hour)
    {
        if (sp.ActiveHours == null || sp.ActiveHours.Count == 0) return true;
        foreach (var w in sp.ActiveHours)
        {
            if (w.Count < 2) continue;
            if (w[0] <= w[1] ? hour >= w[0] && hour < w[1] : hour >= w[0] || hour < w[1]) return true;
        }
        return false;
    }
    bool Urgent => Needs.Hunger >= UrgentNeed || Needs.Thirst >= UrgentNeed;

    public void SetState(string s, double timer = 0)
    {
        if (State == s) return;
        State = s; StateTime = 0; Timer = timer; Stuck = 0; Transitions++;
        if (s == "flee") StartedFleeing = true;
    }

    void Settle(Env env, V2 prev) => Pos = Flies ? env.Clamp(Pos, Radius) : env.Resolve(Pos, Radius, prev);

    bool Travel(V2 to, double speed, double dt, Env env)
    {
        var before = Pos; var d = Pos.DistanceTo(to);
        if (d <= Arrive) return true;
        var step = Math.Min(d, speed * dt);
        var dir = (to - Pos) / d;
        Pos += dir * step;
        Settle(env, before);
        if (before.DistanceTo(Pos) < step * 0.25)
        {
            // Blocked: slide around the obstacle (consistent side per animal).
            var side = (Id[^1] & 1) == 1 ? 1.0 : -1.0;
            Pos = before + new V2(-dir.Y, dir.X) * step * side;
            Settle(env, before);
        }
        Stuck = before.DistanceTo(Pos) < step * 0.25 ? Stuck + dt : 0;
        return Pos.DistanceTo(to) <= Arrive;
    }

    (V2 Pos, double D)? NearestThreat(IReadOnlyList<Threat> threats)
    {
        var s = Species.Senses;
        var range = State == "flee" ? Math.Max(s.DetectRange, s.FleeDistance) : s.DetectRange * (State == "rest" ? RestSense : 1);
        (V2, double)? best = null;
        foreach (var t in threats)
        {
            if (!Species.Threats.Contains(t.Kind)) continue;
            var d = Pos.DistanceTo(t.Pos);
            if (d <= range * (1 - t.Stealth) && (best == null || d < best.Value.Item2)) best = (t.Pos, d);
        }
        return best;
    }

    /// <summary>Alarm from a fleeing conspecific. Ignored while calming down or already beyond flee distance (prevents ping-pong).</summary>
    public void Alarm(V2 threatPos)
    {
        if (!Calm.Contains(State) || State == "return") return;
        if (Pos.DistanceTo(threatPos) >= Species.Senses.FleeDistance) return;
        ThreatPos = threatPos;
        SetState("alert", 0.3);
    }

    bool ChooseNeed(Env env, Rng rng)
    {
        var n = Species.Needs;
        var options = new List<(double Urgency, string State)>();
        if (Can("seek_water") && Needs.Thirst >= n.ThirstThreshold) options.Add((Needs.Thirst - n.ThirstThreshold, "seek_water"));
        if (Can("seek_food") && Needs.Hunger >= n.HungerThreshold) options.Add((Needs.Hunger - n.HungerThreshold, "seek_food"));
        if (Can("seek_rest") && Needs.Fatigue >= n.FatigueThreshold) options.Add((Needs.Fatigue - n.FatigueThreshold, "seek_rest"));
        foreach (var (_, s) in options.OrderByDescending(o => o.Urgency))
        {
            V2? t = s switch
            {
                "seek_water" => env.WaterNear(Pos, SearchRange * 2),
                "seek_food" => FindFood(env, rng),  // flyers search twice as far (see FindFood)
                _ => env.ShelterNear(Species.Shelter, Pos, SearchRange) ?? Pos,
            };
            if (t != null) { Target = t; SetState(s); return true; }
        }
        return false;
    }

    V2? FindFood(Env env, Rng rng) { var t = env.FoodNear(Species.Diet, Pos, Flies ? SearchRange * 2 : SearchRange, rng, out var src); FoodSource = src; return t; }

    bool PickRoam(Env env, Rng rng)
    {
        V2? best = null; var bestScore = double.NegativeInfinity;
        for (int i = 0; i < 6; i++)
        {
            var a = rng.Next() * Math.PI * 2; var r = 1.5 + rng.Next() * (HomeRadius - 1.5);
            var t = Home + new V2(Math.Cos(a), Math.Sin(a)) * r;
            if (!Flies && env.Blocked(t, Radius + 0.2)) continue;
            var score = env.Suitability(Species.HabitatPreference, t) + rng.Next() * 0.1;
            if (score > bestScore) { best = t; bestScore = score; }
        }
        if (best == null) return false;
        Target = best; SetState("roam"); return true;
    }

    Creature? FindPrey(IReadOnlyList<Creature> creatures)
    {
        if (Species.Prey.Count == 0) return null;
        Creature? best = null; var bd = Species.Senses.DetectRange;
        foreach (var o in creatures)
            if (o != this && Species.Prey.Contains(o.Species.Id)) { var d = Pos.DistanceTo(o.Pos); if (d < bd) { best = o; bd = d; } }
        return best;
    }

    /// <summary>After any flee: settle, and ignore distant threats for a while (longer each time — habituation).</summary>
    void EndFlee(double cooldown)
    {
        ThreatPos = null;
        Habituation += 1;
        Bravery = Math.Min(MaxBravery, BraverySeconds * Habituation);
        SetState("return", cooldown);
    }

    void EndHunt(double cooldown)
    {
        Quarry = null; Hunts++;
        HuntCooldown = Species.Hunting?.CooldownSeconds ?? 20;
        SetState("return", cooldown);
    }

    bool ChoosePredation(IReadOnlyList<Creature> creatures, Rng rng)
    {
        if (Species.Hunting == null || HuntCooldown > 0) return false;
        var q = FindPrey(creatures);
        if (q == null) return false;
        // Hunt only when hunger is the most pressing need (thirst/fatigue first otherwise).
        var n = Species.Needs;
        var hungerTop = Needs.Hunger - n.HungerThreshold >= Math.Max(Needs.Thirst - n.ThirstThreshold, Needs.Fatigue - n.FatigueThreshold);
        // Opportunistic: only stalk prey that is already fairly close; otherwise forage (ChooseNeed).
        var close = Pos.DistanceTo(q.Pos) <= Species.Senses.DetectRange * OpportunityFactor;
        if (Can("stalk") && Needs.Hunger >= n.HungerThreshold && hungerTop && close) { Quarry = q; SetState("stalk"); return true; }
        if (Can("investigate") && rng.Next() < 0.25) { Quarry = q; Target = q.Pos; SetState("investigate", InvestigateSeconds); return true; }
        return false;
    }

    public void Update(double dt, IReadOnlyList<Threat> threats, Env env, Rng rng, IReadOnlyList<Creature>? creatures = null)
    {
        creatures ??= Array.Empty<Creature>();
        var n = Species.Needs; var rec = Species.Recovery; var mv = Species.Movement;
        var cooldown = Species.StateCooldownSeconds ?? 1;
        StateTime += dt;
        StartedFleeing = false;
        HuntCooldown = Math.Max(0, HuntCooldown - dt);
        Bravery = Math.Max(0, Bravery - dt);
        Habituation = Math.Max(0, Habituation - dt / HabituationDecaySeconds);

        if (State != "feed") Needs.Hunger = Math.Min(1, Needs.Hunger + n.HungerRate * dt);
        if (State != "drink") Needs.Thirst = Math.Min(1, Needs.Thirst + n.ThirstRate * dt);
        if (State != "rest") Needs.Fatigue = Math.Min(1, Needs.Fatigue + n.FatigueRate * dt * (State == "flee" ? 3 : 1));

        var threat = NearestThreat(threats);
        if (threat != null) ThreatPos = threat.Value.Pos;
        // Bravery/habituation only filters reactions of calm animals; a fleeing animal keeps tracking its pursuer.
        if (threat != null && Bravery > 0 && Calm.Contains(State) && threat.Value.D >= Species.Senses.DetectRange * 0.5) threat = null;
        if (threat != null && Calm.Contains(State))
        {
            // A hunt interrupted by danger also starts a cooldown (prevents stalk→flee→stalk loops).
            if (State is "stalk" or "hunt_attempt" or "investigate") HuntCooldown = Math.Max(HuntCooldown, InterruptedHuntCooldown);
            Quarry = null;
            if (threat.Value.D < Species.Senses.DetectRange * 0.5) SetState("flee");
            else SetState("alert", 0.2 + (1 - Species.Senses.Alertness) * 0.6);
        }

        switch (State)
        {
            case "idle":
                Timer -= dt;
                // Outside active hours: settle down to rest (shelter if any) unless a need is urgent.
                if (StateTime >= cooldown && !ActiveAt(Species, env.Hour) && !Urgent && Can("seek_rest"))
                {
                    Target = env.ShelterNear(Species.Shelter, Pos, SearchRange) ?? Pos;
                    SetState("seek_rest");
                    break;
                }
                if (StateTime >= cooldown && (ChoosePredation(creatures, rng) || ChooseNeed(env, rng) || (Timer <= 0 && PickRoam(env, rng)))) break;
                if (Timer <= 0) Timer = 1;
                break;
            case "roam":
                if (Target == null || Travel(Target.Value, mv.WalkSpeed, dt, env) || Stuck > 0.5 || StateTime > MaxRoamSeconds) SetState("idle", 1.5 + rng.Next() * 2.5);
                break;
            case "seek_food": case "seek_water": case "seek_rest":
            {
                var next = State == "seek_food" ? "feed" : State == "seek_water" ? "drink" : "rest";
                if (Target != null && Travel(Target.Value, mv.WalkSpeed, dt, env)) SetState(next);
                else if (Target == null || Stuck > 1.5 || StateTime > MaxSeekSeconds) SetState("idle", 1);
                break;
            }
            case "feed":
            {
                var eaten = Math.Min(Needs.Hunger, rec.Feed * dt);
                Needs.Hunger -= eaten;
                // Eating depletes the source; when it runs low the animal stops and looks elsewhere.
                var ran_out = false;
                if (FoodSource != null && env.Food != null)
                {
                    env.Food.Deplete(FoodSource, eaten * env.Food.Cfg.DepletionFactor * (Species.ForageImpact ?? 1));
                    ran_out = env.Food.StockOf(FoodSource) < env.Food.Cfg.MinFood;
                }
                if (Needs.Hunger <= Satisfied || ran_out) { Home = Pos; FoodSource = null; SetState("idle", 1 + rng.Next() * 2); }
                break;
            }
            case "drink":
                Needs.Thirst = Math.Max(0, Needs.Thirst - rec.Drink * dt);
                if (Needs.Thirst <= Satisfied) { Home = Pos; SetState("idle", 1 + rng.Next() * 2); }
                break;
            case "rest":
                Needs.Fatigue = Math.Max(0, Needs.Fatigue - rec.Rest * dt);
                // Keep resting through inactive hours; wake when active again or a need turns urgent.
                if (Needs.Fatigue <= Satisfied && (ActiveAt(Species, env.Hour) || Urgent)) { Home = Pos; SetState("idle", 1 + rng.Next() * 2); }
                break;
            case "investigate":
                Timer -= dt;
                if (Target == null || Travel(Target.Value, mv.WalkSpeed, dt, env) || Timer <= 0 || Stuck > 1) { Quarry = null; HuntCooldown = 8; SetState("idle", 2); }
                break;
            case "stalk":
            {
                var h = Species.Hunting!; var q = Quarry;
                if (q == null || Pos.DistanceTo(q.Pos) > h.GiveUpDistance) { EndHunt(cooldown); break; }
                if (Pos.DistanceTo(q.Pos) <= h.PounceRange || q.State == "flee") { SetState("hunt_attempt", h.ChaseSeconds); break; }
                Travel(q.Pos, mv.WalkSpeed * h.StalkSpeedFactor, dt, env);
                if (Stuck > 2) EndHunt(cooldown);
                break;
            }
            case "hunt_attempt":
            {
                var h = Species.Hunting!; var q = Quarry;
                Timer -= dt;
                if (q == null || Timer <= 0 || Pos.DistanceTo(q.Pos) > h.GiveUpDistance) { EndHunt(cooldown); break; }
                Travel(q.Pos, mv.RunSpeed, dt, env);
                if (Pos.DistanceTo(q.Pos) <= DodgeDistance) EndHunt(cooldown); // prey dodges: hunt ends safely
                break;
            }
            case "alert":
                Timer -= dt;
                // Flee only if the threat is present or its last known position is still within flee range.
                if (Timer <= 0) SetState(threat != null || (ThreatPos is V2 tp && Pos.DistanceTo(tp) < Species.Senses.FleeDistance) ? "flee" : "return", cooldown);
                break;
            case "flee":
            {
                V2? src = threat?.Pos ?? ThreatPos;
                var fd = Species.Senses.FleeDistance;
                if (src == null || (threat == null && Pos.DistanceTo(src.Value) >= fd) || (threat != null && threat.Value.D >= fd)) { EndFlee(cooldown); break; }
                // Cornered or pursued too long: stop running and hold ground unless the threat comes close.
                if (StateTime > MaxFleeSeconds) { EndFlee(cooldown); break; }
                var away = Pos - src.Value; var len = away.Length; var dir = len > 0 ? away / len : new V2(1, 0);
                var before = Pos; var step = mv.RunSpeed * dt;
                Pos += dir * step;
                Settle(env, before);
                if (before.DistanceTo(Pos) < step * 0.3)
                {
                    var side = (Id[^1] & 1) == 1 ? 1.0 : -1.0;
                    var mid = Pos;
                    Pos += new V2(-dir.Y, dir.X) * step * side;
                    Settle(env, mid);
                }
                break;
            }
            case "return":
                Timer -= dt;
                if (Timer <= 0) { Home = Pos; SetState("idle", 1 + rng.Next() * 2); }
                break;
        }
    }
}
