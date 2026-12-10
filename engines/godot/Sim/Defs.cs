// Engine-agnostic data model mirroring data/schema/*.schema.json. Parsed from the shared /data JSON.
using System.Collections.Generic;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace Wildlife.Sim;

public sealed class SpeciesDef
{
    public int SchemaVersion { get; set; }
    public string Id { get; set; } = "";
    public string DisplayName { get; set; } = "";
    public string Role { get; set; } = "";
    public List<string> Diet { get; set; } = new();
    public MovementDef Movement { get; set; } = new();
    public SensesDef Senses { get; set; } = new();
    public NeedsDef Needs { get; set; } = new();
    public List<string> Behaviors { get; set; } = new();
    public List<string> Threats { get; set; } = new();
    public Dictionary<string, double> HabitatPreference { get; set; } = new();
    public RecoveryDef Recovery { get; set; } = new();
    public SocialDef? Social { get; set; }
    public List<string> Shelter { get; set; } = new();
    public List<string> Prey { get; set; } = new();
    public HuntingDef? Hunting { get; set; }
    public double? StateCooldownSeconds { get; set; }
    public double? ForageImpact { get; set; }
    public List<List<double>>? ActiveHours { get; set; }
}
public sealed class MovementDef { public string Style { get; set; } = ""; public double WalkSpeed { get; set; } public double RunSpeed { get; set; } public bool Flies { get; set; } }
public sealed class SensesDef { public double DetectRange { get; set; } public double Alertness { get; set; } public double FleeDistance { get; set; } }
public sealed class NeedsDef
{
    public double HungerRate { get; set; } public double FatigueRate { get; set; } public double ThirstRate { get; set; }
    public double HungerThreshold { get; set; } public double FatigueThreshold { get; set; } public double ThirstThreshold { get; set; }
}
public sealed class RecoveryDef { public double Feed { get; set; } public double Drink { get; set; } public double Rest { get; set; } }
public sealed class SocialDef { public double AlarmRange { get; set; } }
public sealed class HuntingDef
{
    public double StalkSpeedFactor { get; set; } public double StalkStealth { get; set; } public double PounceRange { get; set; }
    public double ChaseSeconds { get; set; } public double GiveUpDistance { get; set; } public double CooldownSeconds { get; set; }
}

public sealed class WorldDef
{
    public int SchemaVersion { get; set; }
    public string Id { get; set; } = "";
    public string DisplayName { get; set; } = "";
    public BoundsDef Bounds { get; set; } = new();
    public string BaseZone { get; set; } = "meadow";
    public Dictionary<string, Dictionary<string, double>> ZoneDefaults { get; set; } = new();
    public List<ZoneDef> Zones { get; set; } = new();
    public List<ObjectDef> Objects { get; set; } = new();
    public List<ResourceDef> Resources { get; set; } = new();
    public List<SpawnDef> Spawns { get; set; } = new();
    public List<BuildSiteDef> BuildSites { get; set; } = new();
    public List<ObjectiveDef> Objectives { get; set; } = new();
    public EcologyDef? Ecology { get; set; }
    public DayNightDef? DayNight { get; set; }
    public CompanionDef? Companion { get; set; }
    public CampDef? Camp { get; set; }
    public PopulationDef? Population { get; set; }
}
public sealed class BoundsDef { public double MinX { get; set; } public double MinY { get; set; } public double MaxX { get; set; } public double MaxY { get; set; } }
public sealed class ShapeDef
{
    public string Kind { get; set; } = "circle";
    public double X { get; set; } public double Y { get; set; }
    public double R { get; set; } public double W { get; set; } public double H { get; set; } public double Rot { get; set; }
    public V2 Center => new(X, Y);
}
public sealed class ZoneDef
{
    public string Id { get; set; } = "";
    public string Type { get; set; } = "";
    public ShapeDef Shape { get; set; } = new();
    public bool BlocksPlayer { get; set; }
    public Dictionary<string, double>? Habitat { get; set; }
    public RestorationDef? Restoration { get; set; }
}
public sealed class CompanionDef { public string Id { get; set; } = ""; public string Name { get; set; } = ""; public double FollowDistance { get; set; } = 1.6; public double MaxSpeed { get; set; } = 6; public double SenseRange { get; set; } = 14; }
public sealed class DayNightDef { public double DayLengthSeconds { get; set; } = 480; public double StartHour { get; set; } = 8; }
public sealed class EcologyDef
{
    public double GrassCell { get; set; } = 4;
    public double MinFood { get; set; } = 0.2;
    public double DepletionFactor { get; set; } = 1.5;
    public Dictionary<string, double> RegrowPerSecond { get; set; } = new();
}
public sealed class RestorationDef
{
    public string Item { get; set; } = "";
    public int Steps { get; set; }
    public double Spacing { get; set; }
    public double GrowSeconds { get; set; }
    public Dictionary<string, double> RestoredHabitat { get; set; } = new();
    public OnCompleteDef? OnComplete { get; set; }
}
public sealed class OnCompleteDef { public int AddFlowers { get; set; } }
public sealed class BuildSiteDef
{
    public string Id { get; set; } = "";
    public string Structure { get; set; } = "";
    public double X { get; set; } public double Y { get; set; }
    public Dictionary<string, int> Cost { get; set; } = new();
    public double? HideRadius { get; set; }
    public double? HideStealth { get; set; }
    public V2 Pos => new(X, Y);
}
public sealed class ObjectiveDef
{
    public string Id { get; set; } = "";
    public string Type { get; set; } = "";
    public string Text { get; set; } = "";
    public List<string> Targets { get; set; } = new();
    public string? Item { get; set; }
    public int? Count { get; set; }
    public string? Zone { get; set; }
    public string? Site { get; set; }
    public double? Range { get; set; }
    public double? Seconds { get; set; }
}
public sealed class ObjectDef { public string Type { get; set; } = ""; public double X { get; set; } public double Y { get; set; } public double R { get; set; } public bool Blocks { get; set; } public V2 Pos => new(X, Y); }
public sealed class ResourceDef { public string Id { get; set; } = ""; public string Kind { get; set; } = ""; public double X { get; set; } public double Y { get; set; } public int Amount { get; set; } }
public sealed class SpawnDef { public string Kind { get; set; } = ""; public double X { get; set; } public double Y { get; set; } }

public static class DataJson
{
    public static readonly JsonSerializerOptions Options = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true,
        ReadCommentHandling = JsonCommentHandling.Skip,
    };
    public static SpeciesDef Species(string json) => JsonSerializer.Deserialize<SpeciesDef>(json, Options)!;
    public static WorldDef World(string json) => JsonSerializer.Deserialize<WorldDef>(json, Options)!;
}

public sealed class PopulationDef { public double CheckSeconds { get; set; } = 45; public Dictionary<string, PopSpeciesDef> Species { get; set; } = new(); }
public sealed class PopSpeciesDef { public int Min { get; set; } public int Max { get; set; } public double BirthChance { get; set; } = 0.5; }

public sealed class CampDef { public double[]? Workbench { get; set; } public double[]? Anvil { get; set; } public double[]? Target { get; set; } }
