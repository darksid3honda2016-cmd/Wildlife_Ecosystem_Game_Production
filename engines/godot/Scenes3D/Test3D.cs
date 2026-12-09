// S2-M4 3D transition test: the same engine-free sim, rendered in 3D with the Rodin/Blender glTF models.
// Sim (x, y) meters → Godot 3D (x, 0, -y). Third-person follow camera; sun follows the sim clock.
// Run: godot --path engines/godot res://Scenes3D/test3d.tscn  [-- --screenshot=out.png --sim=s --hour=h]
using System.Collections.Generic;
using System.Linq;
using Godot;
using Wildlife.Sim;

namespace Wildlife;

public partial class Test3D : Node3D
{
    const double Fixed = 1.0 / 30;
    /// <summary>Real-world-ish body length (m) per model; models are normalized to this.</summary>
    static readonly Dictionary<string, float> Length = new() { ["fox"] = 1.0f, ["rabbit"] = 0.45f, ["deer"] = 1.9f, ["heron"] = 1.2f, ["owl"] = 0.6f, ["squirrel"] = 0.55f, ["frog"] = 0.4f };

    World _world = null!;
    Camera3D _cam = null!;
    DirectionalLight3D _sun = null!;
    Godot.Environment _env = null!;
    Node3D _player = null!;
    float _playerYaw;
    AnimationPlayer? _anim;
    Node3D? _crythyn;
    OmniLight3D _crythynLight = null!;
    V2 _crLast; float _crYaw; float _crStill;
    AnimationPlayer? _crAnim;
    /// <summary>Rodin human clips: happy idle, walking, jogging, crouched walking.</summary>
    const string AnimIdle = "human_000025", AnimWalk = "human_000089", AnimRun = "human_000029", AnimSneak = "human_000073";
    V2 _playerLast;
    readonly Dictionary<Creature, (Node3D Node, V2 Last, float Yaw)> _views = new();
    readonly Dictionary<Creature, AnimationPlayer> _anims = new();

    /// <summary>Sim state → Rodin clip per species (rigged models). Missing states fall back to idle.</summary>
    static readonly Dictionary<string, Dictionary<string, string>> Clips = new()
    {
        ["fox"] = new() { ["idle"] = "canine_000001", ["walk"] = "canine_000007", ["run"] = "canine_000002", ["feed"] = "canine_000017", ["rest"] = "canine_000026", ["stalk"] = "canine_000021" },
        ["deer"] = new() { ["idle"] = "leanhooved_000014", ["walk"] = "leanhooved_000013", ["run"] = "leanhooved_000005", ["return"] = "leanhooved_000010", ["alert"] = "leanhooved_000007" },
        ["rabbit"] = new() { ["idle"] = "rodentia_000008", ["walk"] = "rodentia_000019", ["run"] = "rodentia_000002", ["feed"] = "rodentia_000004" },
        ["squirrel"] = new() { ["idle"] = "rodentia_000008", ["walk"] = "rodentia_000007", ["run"] = "rodentia_000002", ["feed"] = "rodentia_000004", ["alert"] = "rodentia_000004" },
        ["frog"] = new() { ["idle"] = "rodentia_000008", ["walk"] = "rodentia_000019", ["run"] = "rodentia_000002", ["alert"] = "rodentia_000008" },
        ["heron"] = new() { ["idle"] = "bird_000004", ["walk"] = "bird_000006", ["run"] = "bird_000006", ["stalk"] = "bird_000006", ["flee"] = "bird_000001" },
        ["owl"] = new() { ["idle"] = "bird_000004", ["walk"] = "bird_000006", ["run"] = "bird_000001", ["stalk"] = "bird_000006", ["flee"] = "bird_000001" },
    };
    static string ClipKey(string state) => state switch
    {
        "roam" or "seek_food" or "seek_water" or "seek_rest" or "investigate" => "walk",
        "flee" or "hunt_attempt" => "run",
        "feed" or "drink" => "feed",
        _ => state,
    };
    double _acc;

    static Vector3 W(V2 p, float y = 0) => new((float)p.X, y, -(float)p.Y);

    public override void _Ready()
    {
        Toon = !OS.GetCmdlineUserArgs().Contains("--pbr");
        var species = DirAccess.GetFilesAt("res://game_data/species").Where(f => f.EndsWith(".json"))
            .Select(f => DataJson.Species(FileAccess.GetFileAsString("res://game_data/species/" + f))).ToList();
        _world = new World(species, DataJson.World(FileAccess.GetFileAsString("res://game_data/worlds/meadow_01.json")), 42);

        _env = new Godot.Environment { BackgroundMode = Godot.Environment.BGMode.Color, BackgroundColor = new Color("8fb8de"), AmbientLightSource = Godot.Environment.AmbientSource.Color, AmbientLightColor = new Color("c8d4e0"), AmbientLightEnergy = 0.6f, TonemapMode = Godot.Environment.ToneMapper.Filmic };
        AddChild(new WorldEnvironment { Environment = _env });
        _sun = new DirectionalLight3D { ShadowEnabled = true };
        AddChild(_sun);
        BuildTerrain();
        _player = LoadModel("res://game_data/models/player_rigged.glb", height: 1.6f)
            ?? LoadModel("res://game_data/models/player.glb", height: 1.6f)
            ?? new MeshInstance3D { Mesh = new CapsuleMesh { Radius = 0.3f, Height = 1.7f }, MaterialOverride = new StandardMaterial3D { AlbedoColor = new Color("2b6cd6") } };
        if (_player.GetParent() == null) AddChild(_player);
        _anim = _player.FindChildren("*", "AnimationPlayer", true, false).FirstOrDefault() as AnimationPlayer;
        if (_anim != null)
            foreach (var n in _anim.GetAnimationList()) _anim.GetAnimation(n).LoopMode = Animation.LoopModeEnum.Linear;
        _cam = new Camera3D { Fov = 55 };
        AddChild(_cam);
        _cam.MakeCurrent();
        foreach (var c in _world.Creatures) SpawnView(c);
        _crythyn = LoadModel("res://game_data/models/crythyn_rigged.glb", height: 0.75f);
        _crAnim = _crythyn?.FindChildren("*", "AnimationPlayer", true, false).FirstOrDefault() as AnimationPlayer;
        if (_crAnim != null) foreach (var n in _crAnim.GetAnimationList()) _crAnim.GetAnimation(n).LoopMode = Animation.LoopModeEnum.Linear;
        _crythynLight = new OmniLight3D { LightColor = new Color("66d9ff"), OmniRange = 3f, LightEnergy = 0.3f };
        AddChild(_crythynLight);
        DevCapture();
    }

    void BuildTerrain()
    {
        var b = _world.Def.Bounds;
        var ground = new MeshInstance3D { Mesh = new PlaneMesh { Size = new Vector2((float)(b.MaxX - b.MinX), (float)(b.MaxY - b.MinY)) }, MaterialOverride = Mat("6aa84f") };
        ground.Position = W(new V2((b.MinX + b.MaxX) / 2, (b.MinY + b.MaxY) / 2));
        AddChild(ground);
        foreach (var z in _world.Def.Zones)
        {
            if (z.Shape.Kind != "circle") continue;
            var col = z.Type == "water" ? "3f86c6" : z.Type == "degraded" ? "8a7350" : "3d6e35";
            AddChild(new MeshInstance3D { Mesh = new CylinderMesh { TopRadius = (float)z.Shape.R, BottomRadius = (float)z.Shape.R, Height = 0.02f }, MaterialOverride = Mat(col), Position = W(z.Shape.Center, 0.01f) });
        }
        foreach (var o in _world.Def.Objects)
        {
            switch (o.Type)
            {
                case "tree": case "landmark_oak":
                    var h = o.Type == "tree" ? 4f : 7f;
                    AddChild(new MeshInstance3D { Mesh = new CylinderMesh { TopRadius = 0.15f, BottomRadius = 0.25f, Height = h * 0.5f }, MaterialOverride = Mat("4a3520"), Position = W(o.Pos, h * 0.25f) });
                    AddChild(new MeshInstance3D { Mesh = new SphereMesh { Radius = (float)o.R * 1.6f, Height = (float)o.R * 2.6f }, MaterialOverride = Mat(o.Type == "tree" ? "2e6334" : "1f5e3a"), Position = W(o.Pos, h * 0.65f) });
                    break;
                case "rock":
                    AddChild(new MeshInstance3D { Mesh = new SphereMesh { Radius = (float)o.R, Height = (float)o.R * 1.2f }, MaterialOverride = Mat("8a8a84"), Position = W(o.Pos, (float)o.R * 0.3f) });
                    break;
                case "bush":
                    AddChild(new MeshInstance3D { Mesh = new SphereMesh { Radius = (float)o.R, Height = (float)o.R * 1.3f }, MaterialOverride = Mat("2f6a2c"), Position = W(o.Pos, (float)o.R * 0.5f) });
                    break;
            }
        }
    }

    /// <summary>Load a glTF model, normalized to a height (m) with feet on the ground; null if missing.</summary>
    Node3D? LoadModel(string path, float height)
    {
        if (!ResourceLoader.Exists(path)) return null;
        var model = GD.Load<PackedScene>(path).Instantiate<Node3D>();
        var node = new Node3D(); node.AddChild(model); AddChild(node);
        var aabb = Bounds(model);
        var s = height / aabb.Size.Y;
        model.Scale = Vector3.One * s;
        model.Position = new Vector3(-aabb.GetCenter().X * s, -aabb.Position.Y * s, -aabb.GetCenter().Z * s);
        if (Toon) ApplyToon(model, s);
        return node;
    }

    /// <summary>Toon look: banded diffuse + toon specular, and an inverted-hull dark outline (next pass).</summary>
    static void ApplyToon(Node3D model, float worldScale)
    {
        var outline = new StandardMaterial3D
        {
            ShadingMode = BaseMaterial3D.ShadingModeEnum.Unshaded, AlbedoColor = new Color(0.12f, 0.09f, 0.11f),
            CullMode = BaseMaterial3D.CullModeEnum.Front, Grow = true, GrowAmount = 0.028f / Mathf.Max(worldScale, 1e-4f),
        };
        foreach (var mi in model.FindChildren("*", "MeshInstance3D", true, false).Cast<MeshInstance3D>())
            for (int i = 0; i < mi.GetSurfaceOverrideMaterialCount(); i++)
            {
                if (mi.GetActiveMaterial(i)?.Duplicate() is not StandardMaterial3D m) continue;
                m.DiffuseMode = BaseMaterial3D.DiffuseModeEnum.Toon;
                m.SpecularMode = BaseMaterial3D.SpecularModeEnum.Toon;
                m.Roughness = Mathf.Max(m.Roughness, 0.7f);
                m.NextPass = outline;
                mi.SetSurfaceOverrideMaterial(i, m);
            }
    }

    static StandardMaterial3D Mat(string hex) => new()
    {
        AlbedoColor = new Color(hex), Roughness = 0.9f,
        DiffuseMode = Toon ? BaseMaterial3D.DiffuseModeEnum.Toon : BaseMaterial3D.DiffuseModeEnum.Burley,
        SpecularMode = Toon ? BaseMaterial3D.SpecularModeEnum.Toon : BaseMaterial3D.SpecularModeEnum.SchlickGgx,
    };

    void SpawnView(Creature c)
    {
        Node3D node;
        var rigged = $"res://game_data/models/{c.Species.Id}_rigged.glb";
        var path = ResourceLoader.Exists(rigged) ? rigged : $"res://game_data/models/{c.Species.Id}.glb";
        if (ResourceLoader.Exists(path) && Length.TryGetValue(c.Species.Id, out var len))
        {
            var model = GD.Load<PackedScene>(path).Instantiate<Node3D>();
            node = new Node3D(); node.AddChild(model);
            AddChild(node); // in tree before measuring (global transforms)
            // Normalize: longest horizontal extent → body length; feet on the ground.
            var aabb = Bounds(model);
            var s = len / Mathf.Max(aabb.Size.X, aabb.Size.Z);
            model.Scale = Vector3.One * s;
            model.Position = new Vector3(-aabb.GetCenter().X * s, -aabb.Position.Y * s, -aabb.GetCenter().Z * s);
            if (Toon) ApplyToon(model, s);
        }
        else
        {
            node = new MeshInstance3D { Mesh = new SphereMesh { Radius = 0.12f, Height = 0.1f }, MaterialOverride = Mat("e87de8") }; // butterflies: marker
        }
        if (node.GetParent() == null) AddChild(node);
        _views[c] = (node, c.Pos, 0);
        if (node.FindChildren("*", "AnimationPlayer", true, false).FirstOrDefault() is AnimationPlayer ap)
        {
            foreach (var n in ap.GetAnimationList()) ap.GetAnimation(n).LoopMode = Animation.LoopModeEnum.Linear;
            _anims[c] = ap;
        }
    }

    static Aabb Bounds(Node3D root)
    {
        Aabb? box = null;
        foreach (var mi in root.FindChildren("*", "MeshInstance3D", true, false).Cast<MeshInstance3D>())
        {
            var t = root.GlobalTransform.AffineInverse() * mi.GlobalTransform;
            var b = t * mi.GetAabb();
            box = box == null ? b : box.Value.Merge(b);
        }
        return box ?? new Aabb(Vector3.Zero, Vector3.One);
    }

    public override void _Process(double delta)
    {
        _acc += System.Math.Min(delta, 0.1);
        var k = (float)(Input.IsPhysicalKeyPressed(Key.D) ? 1 : 0) - (Input.IsPhysicalKeyPressed(Key.A) ? 1 : 0);
        var f = (float)(Input.IsPhysicalKeyPressed(Key.W) ? 1 : 0) - (Input.IsPhysicalKeyPressed(Key.S) ? 1 : 0);
        while (_acc >= Fixed) { _world.Step(Fixed, new V2(k, f)); _acc -= Fixed; }
        UpdateViews();
    }

    void UpdateViews()
    {
        foreach (var c in _world.Creatures)
        {
            var v = _views[c];
            var mv = c.Pos - v.Last;
            // Model nose faces glTF +Z after import → rotate to sim heading (x, y) in 3D (x, -z).
            if (mv.Length > 1e-3) v.Yaw = Mathf.Atan2((float)mv.X, -(float)mv.Y);
            v.Node.Position = W(c.Pos, c.Flies ? 0.8f : 0);
            v.Node.Rotation = new Vector3(0, v.Yaw + YawOffset, 0);
            if (_anims.TryGetValue(c, out var ap) && Clips.TryGetValue(c.Species.Id, out var map))
            {
                var clip = map.GetValueOrDefault(ClipKey(c.State)) ?? map["idle"];
                if (ap.CurrentAnimation != clip && ap.HasAnimation(clip)) ap.Play(clip, 0.25);
            }
            _views[c] = (v.Node, c.Pos, v.Yaw);
        }
        if (_crythyn != null)
        {
            var cm = _world.CompanionPos - _crLast;
            if (cm.Length > 1e-3) _crYaw = Mathf.Atan2((float)cm.X, -(float)cm.Y);
            // Clip by speed: sit after a moment still, walk, run when catching up.
            var crSpeed = (float)(cm.Length / Fixed);
            _crStill = crSpeed < 0.2f ? _crStill + (float)Fixed : 0;
            if (_crAnim != null)
            {
                var clip = crSpeed > 3.5f ? "canine_000002" : crSpeed > 0.2f ? "canine_000007" : _crStill > 2f ? "canine_000032" : "canine_000001";
                if (_crAnim.CurrentAnimation != clip && _crAnim.HasAnimation(clip)) _crAnim.Play(clip, 0.25);
            }
            _crLast = _world.CompanionPos;
            _crythyn.Position = W(_world.CompanionPos);
            _crythyn.Rotation = new Vector3(0, _crYaw + YawOffset, 0);
            _crythynLight.Position = W(_world.CompanionPos, 0.6f);
            _crythynLight.LightEnergy = 0.3f + 2.5f * (float)_world.CompanionVisualGlow;
        }
        var pm = _world.Player - _playerLast;
        if (pm.Length > 1e-3) _playerYaw = Mathf.Atan2((float)pm.X, -(float)pm.Y);
        _playerLast = _world.Player;
        _player.Position = W(_world.Player);
        _player.Rotation = new Vector3(0, _playerYaw + YawOffset, 0);
        if (_anim != null)
        {
            var speed = (float)_world.PlayerVel.Length;
            var clip = speed < 0.3f ? AnimIdle : _world.Hidden ? AnimSneak : speed > 3.2f ? AnimRun : AnimWalk;
            if (_anim.CurrentAnimation != clip && _anim.HasAnimation(clip)) _anim.Play(clip, 0.2);
            _anim.SpeedScale = clip == AnimIdle ? 1f : Mathf.Max(0.6f, speed / 2.2f);
        }
        // Third-person follow camera behind/above the player (looking north).
        _cam.Position = W(_world.Player, 6f) + new Vector3(0, 0, 9f);
        _cam.LookAt(W(_world.Player, 0.5f));
        // Sun: elevation follows the day; dim and blue at night.
        var day = (float)_world.Daylight;
        var hour = (float)_world.Hour;
        _sun.Rotation = new Vector3(-Mathf.DegToRad(10 + 70 * Mathf.Sin(Mathf.Pi * Mathf.Clamp((hour - 5) / 14, 0, 1))), Mathf.DegToRad(hour * 15), 0);
        _sun.LightEnergy = 0.15f + 1.1f * (day - 0.25f) / 0.75f;
        _sun.LightColor = new Color("aab8ff").Lerp(new Color("fff4e0"), (day - 0.25f) / 0.75f);
        _env.BackgroundColor = new Color("0e1428").Lerp(new Color("8fb8de"), (day - 0.25f) / 0.75f);
        _env.AmbientLightEnergy = 0.25f + 0.4f * (day - 0.25f) / 0.75f;
    }

    /// <summary>Correction if a model's nose isn't +Z (Rodin models: verified by screenshot).</summary>
    public static float YawOffset = 0f;
    /// <summary>Art style toggle (toon is the game's chosen look; --pbr to compare).</summary>
    public static bool Toon = true;

    async void DevCapture()
    {
        var args = OS.GetCmdlineUserArgs().Select(a => a.TrimPrefix("--").Split('=', 2)).ToDictionary(kv => kv[0], kv => kv.Length > 1 ? kv[1] : "1");
        if (args.ContainsKey("pbr")) Toon = false;
        if (args.TryGetValue("yaw", out var yo)) YawOffset = Mathf.DegToRad(float.Parse(yo, System.Globalization.CultureInfo.InvariantCulture));
        if (!args.TryGetValue("screenshot", out var outPath)) return;
        if (args.TryGetValue("hour", out var h))
        {
            var c = _world.Def.DayNight!;
            _world.Time = ((double.Parse(h, System.Globalization.CultureInfo.InvariantCulture) - c.StartHour + 24) % 24) / 24 * c.DayLengthSeconds;
        }
        if (args.TryGetValue("at", out var at)) { var xy = at.Split(','); _world.Player = new V2(double.Parse(xy[0], System.Globalization.CultureInfo.InvariantCulture), double.Parse(xy[1], System.Globalization.CultureInfo.InvariantCulture)); }
        var sim = double.Parse(args.GetValueOrDefault("sim", "2"), System.Globalization.CultureInfo.InvariantCulture);
        var mv = args.ContainsKey("walk") ? new V2(0.6, 0) : V2.Zero;
        for (int i = 0; i < sim / Fixed; i++) { _world.Step(Fixed, mv); UpdateViews(); }
        if (args.ContainsKey("dbg")) foreach (var c in _world.Creatures) GD.Print($"DBG {c.Id} {c.Pos.X:F1},{c.Pos.Y:F1} {c.State} {(_anims.TryGetValue(c, out var ap) ? ap.CurrentAnimation : "-")}");
        for (int f = 0; f < 6; f++) await ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame);
        await ToSignal(RenderingServer.Singleton, RenderingServer.SignalName.FramePostDraw);
        GetViewport().GetTexture().GetImage().SavePng(outPath);
        GD.Print("screenshot saved: ", outPath);
        GetTree().Quit();
    }
}
