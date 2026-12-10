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
    /// <summary>Rest-pose bounds reach below the feet for some rigs (wing/tail tips): sink these so feet touch the ground.</summary>
    static readonly Dictionary<string, float> FootSink = new() { ["heron"] = 0.07f, ["owl"] = 0.03f };
    static readonly Dictionary<string, float> Length = new() { ["fox"] = 1.0f, ["rabbit"] = 0.45f, ["deer"] = 1.9f, ["heron"] = 1.2f, ["owl"] = 0.6f, ["squirrel"] = 0.55f, ["frog"] = 0.4f };

    World _world = null!;
    /// <summary>Set by the main game: render this world (main scene steps it, owns input/UI/save).</summary>
    public static World? Shared;
    // Inverted-hull outline off: on fur/feather meshes its back faces speckle through. Toon shading alone reads cleaner.
    static readonly bool UseOutline = OS.GetCmdlineUserArgs().Contains("--outline");
    const string TreeModel = "res://game_data/models/props/tree_1.glb", HutModel = "res://game_data/models/props/hut_1.glb",
        RockModel = "res://game_data/models/props/rock_1.glb", ChestModel = "res://game_data/models/props/chest.glb", OreModel = "res://game_data/models/props/lava_ore.glb";
    // Orbit camera: right-drag to rotate/tilt, wheel to zoom. Yaw 0 = behind the player looking north.
    public static float CamYaw;
    float _camPitch = 0.59f, _camDist = 10.8f;

    /// <summary>Screen-relative input (x right, y forward) → world direction for the current camera yaw.</summary>
    public static V2 CameraRelative(V2 m)
    {
        double s = Mathf.Sin(CamYaw), c = Mathf.Cos(CamYaw);
        return new V2(c * m.X - s * m.Y, s * m.X + c * m.Y);
    }

    public override void _UnhandledInput(InputEvent e)
    {
        switch (e)
        {
            case InputEventMouseMotion mm when (mm.ButtonMask & MouseButtonMask.Right) != 0:
                CamYaw -= mm.Relative.X * 0.006f;
                _camPitch = Mathf.Clamp(_camPitch + mm.Relative.Y * 0.004f, 0.2f, 1.3f);
                break;
            case InputEventMouseButton mb when mb.Pressed && mb.ButtonIndex == MouseButton.WheelUp: _camDist = Mathf.Max(4f, _camDist * 0.9f); break;
            case InputEventMouseButton mb when mb.Pressed && mb.ButtonIndex == MouseButton.WheelDown: _camDist = Mathf.Min(24f, _camDist * 1.1f); break;
        }
    }
    Node3D _props = null!;
    string _propSig = "";
    int _baseObjects;
    int _butterflyN;
    Node3D? _torch; OmniLight3D? _torchLight; MeshInstance3D? _torchFlame; BoneAttachment3D? _torchHand;
    const float TorchLen = 0.7f;
    Node3D? _grip;
    readonly Dictionary<string, Node3D> _held = new();
    public static Vector3 GripDeg = new(180, 0, 0); // found by close-up tests: hand bone Y points down the fingers

    /// <summary>Hand torch (CC0 Fantasy Torch Pack) on the player's right hand, with flickering flame + light. Lit when World.TorchOn.</summary>
    void AttachTorch()
    {
        var sk = _player.FindChildren("*", "Skeleton3D", true, false).FirstOrDefault() as Skeleton3D;
        if (sk == null || sk.FindBone("RightHand") < 0) return;
        _torchHand = new BoneAttachment3D { BoneName = "RightHand" };
        sk.AddChild(_torchHand);
        // Torch: Rodin model from the user's torch art + procedural cartoon flame (Shaders/toon_flame.gdshader) + flickering light.
        if (LoadModel("res://game_data/models/props/torch/torch.glb", TorchLen, false) is not { } t) return;
        RemoveChild(t);
        // Grip: child of the hand bone so the item follows every hand/arm movement. Undo the model scale; rotate into the fist.
        _grip = new Node3D(); _torchHand.AddChild(_grip);
        _grip.Scale = Vector3.One / Mathf.Max(sk.GlobalTransform.Basis.Scale.X, 1e-4f);
        _grip.RotationDegrees = GripDeg;
        _grip.AddChild(t); t.Position = new Vector3(0, -TorchLen * 0.45f, 0.03f); // handle 35% up sits in the fist; grip +Y = up
        var fm = new ShaderMaterial { Shader = GD.Load<Shader>("res://Shaders/toon_flame.gdshader") };
        _torchFlame = new MeshInstance3D { Mesh = new QuadMesh { Size = new Vector2(0.32f, 0.5f) }, MaterialOverride = fm, Position = new Vector3(0, TorchLen + 0.17f, 0), CastShadow = GeometryInstance3D.ShadowCastingSetting.Off };
        _torchLight = new OmniLight3D { LightColor = new Color(1f, 0.68f, 0.35f), OmniRange = 9f, LightEnergy = 2.4f, ShadowEnabled = false, Position = new Vector3(0, TorchLen + 0.15f, 0) };
        t.AddChild(_torchFlame); t.AddChild(_torchLight); _torch = t;
        // Tools shown in the same fist during their action (hidden otherwise).
        void Held(string name, Node3D? n, float gripFrac, float len)
        {
            if (n == null) return;
            if (n.GetParent() != null) n.GetParent().RemoveChild(n);
            _grip.AddChild(n); n.Position = new Vector3(0, -len * gripFrac, 0); n.Visible = false; _held[name] = n;
        }
        Held("axe", LoadModel(KS + "tool-axe.glb", 0.7f, false), 0.25f, 0.7f);
        Held("pickaxe", LoadModel(KS + "tool-pickaxe.glb", 0.75f, false), 0.25f, 0.75f);
        Held("shovel", LoadModel(KS + "tool-shovel.glb", 1.0f, false), 0.6f, 1.0f);
        var rod = Rod(); Held("rod", rod, 0.15f, 2.4f);
        var spear = Spear(); Held("spear", spear, 0.45f, 2.0f);
        var bow = LoadModel("res://game_data/models/props/bow/bow.glb", 1.2f, false) ?? Bow(); Held("bow", bow, 0.5f, 1.2f); bow.RotationDegrees = new Vector3(0, 90, 0);
    }
    readonly List<ShaderMaterial> _water = new();
    const string Q = "res://game_data/models/props/quaternius/";
    static readonly string[] TreeVariants = { "NormalTree_1", "NormalTree_2", "NormalTree_3", "NormalTree_4", "NormalTree_5", "MapleTree_1", "MapleTree_2", "MapleTree_3", "MapleTree_4", "MapleTree_5" };
    static int Hash(V2 p) => (int)System.Math.Abs(p.X * 73.0 + p.Y * 151.0);
    Node3D? Nature(string kind, V2 pos, float height)
    {
        var h = Hash(pos);
        var (file, v) = kind switch
        {
            "tree" => (TreeVariants[h % TreeVariants.Length].StartsWith("Maple") ? "Maple Trees.glb" : "Trees.glb", TreeVariants[h % TreeVariants.Length]),
            "oak" => ("Maple Trees.glb", "MapleTree_1"),
            "bush" => ("Bushes.glb", h % 3 == 0 ? "Bush_Flowers" : "Bush"),
            "rock" => ("Rocks.glb", $"Rock_{h % 5 + 1}"),
            "flowers" => ("Flowers.glb", $"Flower_{h % 5 + 1}_Clump"),
            _ => ("Grass.glb", h % 3 == 0 ? "Grass_Large_Extruded" : "Grass_Small"),
        };
        if (LoadModel(Q + file, height, false, v) is not { } n) return null;
        // Round bushes/flowers read as floating if their lowest point just touches the ground: sink them a little.
        n.Position = W(pos, kind is "bush" ? -height * 0.18f : kind is "flowers" or "grass" ? -height * 0.05f : 0); n.RotationDegrees = new Vector3(0, h % 360, 0);
        return n;
    }
    // Trees that may block the view: faded when between camera and player.
    readonly List<(Node3D Node, List<GeometryInstance3D> Geo, float R)> _trees = new();

    void FadeOccluders()
    {
        var cam = new Vector2(_cam.GlobalPosition.X, _cam.GlobalPosition.Z);
        var pl = new Vector2((float)_world.Player.X, -(float)_world.Player.Y);
        var seg = pl - cam; var len2 = Mathf.Max(seg.LengthSquared(), 1e-4f);
        foreach (var (node, geo, r) in _trees)
        {
            var p = new Vector2(node.Position.X, node.Position.Z);
            var t = Mathf.Clamp((p - cam).Dot(seg) / len2, 0, 1);
            var block = t < 0.97f && (cam + seg * t).DistanceTo(p) < r && p.DistanceTo(pl) > 0.8f;
            var target = block ? 0.75f : 0f;
            foreach (var g in geo) g.Transparency = Mathf.MoveToward(g.Transparency, target, 0.08f);
        }
    }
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
    const string AnimIdle = "human_000093", AnimWalk = "human_000089", AnimRun = "human_000049", AnimSprint = "human_000067", AnimSneak = "human_000073", AnimHappy = "human_000025", AnimFish = "human_000016", AnimThrow = "human_000064";
    float _stillT;
    float? _pBaseY;
    /// <summary>Sim runs at 30 Hz, screen at 60+: blend shown positions toward the sim every frame so movers glide instead of stepping (removes the walking "blur"). Big jumps snap.</summary>
    Vector3 Smooth(Vector3 shown, Vector3 sim)
    {
        if (Shared == null || shown.DistanceTo(sim) > 3f) return sim;
        return shown.Lerp(sim, 1f - Mathf.Exp(-22f * (float)GetProcessDeltaTime()));
    }
    // Chibi proportions vs adult animations: push upper arms out from the jacket and relax elbows (applied after the animation each frame).
    public static float ArmSpreadDeg = 0f, ElbowEaseDeg = 0f; // off until tuned in a close-up (dev arg --armspread=N)
    Skeleton3D? _pSkel; int _lArm = -1, _rArm = -1, _lFore = -1, _rFore = -1;
    void FixArms(double dt)
    {
        if (_anim == null) return;
        if (_pSkel == null)
        {
            _pSkel = _player.FindChildren("*", "Skeleton3D", true, false).FirstOrDefault() as Skeleton3D;
            if (_pSkel == null) return;
            _lArm = _pSkel.FindBone("LeftArm"); _rArm = _pSkel.FindBone("RightArm"); _lFore = _pSkel.FindBone("LeftForeArm"); _rFore = _pSkel.FindBone("RightForeArm");
            _anim.CallbackModeProcess = AnimationMixer.AnimationCallbackModeProcess.Manual;
        }
        _anim.Advance(dt);
        void Rot(int b, Vector3 axis, float deg) { if (b >= 0) _pSkel.SetBonePoseRotation(b, _pSkel.GetBonePoseRotation(b) * new Quaternion(axis, Mathf.DegToRad(deg))); }
        Rot(_lArm, Vector3.Back, ArmSpreadDeg); Rot(_rArm, Vector3.Back, -ArmSpreadDeg);
        Rot(_lFore, Vector3.Back, -ElbowEaseDeg * 0.5f); Rot(_rFore, Vector3.Back, ElbowEaseDeg * 0.5f);
    }
    double _arrowShotAt = -1; Node3D? _arrow; Vector3 _arrowFrom, _arrowTo; double _arrowLand;

    /// <summary>Visible arrow: released ~0.45 s into the shot, flies an arc to the target (bullseye/ring/miss), sticks for 6 s.</summary>
    void UpdateArrow()
    {
        if (_world.AnimCue == "shoot" && _world.AnimCueAt != _arrowShotAt && _world.Time - _world.AnimCueAt >= 0.45 && Crafting.Target(_world) is V2 tg)
        {
            _arrowShotAt = _world.AnimCueAt;
            _arrow?.QueueFree();
            _arrow = new Node3D(); AddChild(_arrow);
            _arrow.AddChild(new MeshInstance3D { Mesh = new CylinderMesh { TopRadius = 0.012f, BottomRadius = 0.012f, Height = 0.7f }, MaterialOverride = Mat("c9a46a"), RotationDegrees = new Vector3(90, 0, 0) });
            _arrow.AddChild(new MeshInstance3D { Mesh = new CylinderMesh { TopRadius = 0f, BottomRadius = 0.03f, Height = 0.08f }, MaterialOverride = Mat("6e6a64"), RotationDegrees = new Vector3(-90, 0, 0), Position = new Vector3(0, 0, -0.38f) });
            _arrow.AddChild(new MeshInstance3D { Mesh = new BoxMesh { Size = new Vector3(0.08f, 0.005f, 0.1f) }, MaterialOverride = Mat("d8341e"), Position = new Vector3(0, 0, 0.3f) });
            var face = W(tg, 1.0f);
            var r = _world.ShotResult; var rng = new System.Random((int)(_world.AnimCueAt * 1000));
            var off = r == 0 ? Vector3.Zero : r == 1 ? new Vector3((float)rng.NextDouble() * 0.5f - 0.25f, (float)rng.NextDouble() * 0.5f - 0.25f, 0) : new Vector3(rng.NextDouble() < 0.5 ? -0.9f : 0.9f, -0.6f, 0.4f);
            _arrowFrom = W(_world.Player, 1.3f); _arrowTo = face + new Vector3(0, off.Y, 0) + new Vector3(off.Z, 0, off.X);
            _arrowLand = _world.Time + 0.35;
        }
        if (_arrow == null) return;
        var k = (float)Mathf.Clamp(1 - (_arrowLand - _world.Time) / 0.35, 0, 1);
        var p = _arrowFrom.Lerp(_arrowTo, k) + new Vector3(0, Mathf.Sin(k * Mathf.Pi) * 0.4f, 0);
        if (k < 1) { var dir = (_arrowTo - _arrowFrom).Normalized(); _arrow.LookAtFromPosition(p, p + dir, Vector3.Up); }
        if (_world.Time - _arrowLand > 6) { _arrow.QueueFree(); _arrow = null; }
    }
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
        _world = Shared ?? new World(species, DataJson.World(FileAccess.GetFileAsString("res://game_data/worlds/meadow_01.json")), 42);
        _baseObjects = Shared == null ? _world.Def.Objects.Count : _world.Def.Objects.Count - _world.Def.Zones.Where(z => z.Restoration != null && _world.Restored.Contains(z.Id)).Sum(z => z.Restoration!.OnComplete?.AddFlowers ?? 0);

        _env = new Godot.Environment { BackgroundMode = Godot.Environment.BGMode.Color, BackgroundColor = new Color("8fb8de"), AmbientLightSource = Godot.Environment.AmbientSource.Color, AmbientLightColor = new Color("c8d4e0"), AmbientLightEnergy = 0.6f, TonemapMode = Godot.Environment.ToneMapper.Filmic };
        AddChild(new WorldEnvironment { Environment = _env });
        _sun = new DirectionalLight3D { ShadowEnabled = true };
        AddChild(_sun);
        BuildTerrain();
        _props = new Node3D(); AddChild(_props);
        ScatterGrass();
        BuildCamp();
        ScatterPlants();
        _player = LoadModel("res://game_data/models/player_rigged.glb", height: 1.6f)
            ?? LoadModel("res://game_data/models/player.glb", height: 1.6f)
            ?? new MeshInstance3D { Mesh = new CapsuleMesh { Radius = 0.3f, Height = 1.7f }, MaterialOverride = new StandardMaterial3D { AlbedoColor = new Color("2b6cd6") } };
        if (_player.GetParent() == null) AddChild(_player);
        AttachTorch();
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
        var ground = new MeshInstance3D { Mesh = new PlaneMesh { Size = new Vector2((float)(b.MaxX - b.MinX), (float)(b.MaxY - b.MinY)) }, MaterialOverride = TexMat("leafy_grass", 5f, new Color(0.62f, 0.95f, 0.45f)) };
        // Margin beyond the playable bounds so the camera never sees past the edge.
        AddChild(new MeshInstance3D { Mesh = new PlaneMesh { Size = new Vector2((float)(b.MaxX - b.MinX) + 120, (float)(b.MaxY - b.MinY) + 120) }, MaterialOverride = Mat("4f8a3c"), Position = W(new V2((b.MinX + b.MaxX) / 2, (b.MinY + b.MaxY) / 2), -0.02f) });
        ground.Position = W(new V2((b.MinX + b.MaxX) / 2, (b.MinY + b.MaxY) / 2));
        AddChild(ground);
        foreach (var z in _world.Def.Zones)
        {
            var tex = z.Type switch { "forest" => "forest_leaves_02", "path" => "rocky_trail", "degraded" => "brown_mud_leaves_01", _ => null };
            var mat = tex != null ? TexMat(tex, z.Type == "path" ? 3f : 4f) : Mat(z.Type == "water" ? "3f86c6" : "3d6e35");
            var y = z.Type switch { "forest" => 0.004f, "path" => 0.012f, _ => 0.02f };
            if (z.Type == "water" && z.Shape.Kind == "circle" && ResourceLoader.Exists("res://Shaders/toon_water.gdshader"))
            {
                var wm = new ShaderMaterial { Shader = GD.Load<Shader>("res://Shaders/toon_water.gdshader") };
                wm.SetShaderParameter("radius", (float)z.Shape.R);
                if (ResourceLoader.Exists("res://Shaders/tex/water.png")) wm.SetShaderParameter("water_tex", GD.Load<Texture2D>("res://Shaders/tex/water.png"));
                // Sandy shore ring (Poly Haven damp beach sand) under the water edge.
                AddChild(new MeshInstance3D { Mesh = new CylinderMesh { TopRadius = (float)z.Shape.R + 1.3f, BottomRadius = (float)z.Shape.R + 1.3f, Height = 0.02f, RadialSegments = 64 }, MaterialOverride = TexMat("damp_beach_sand", 3f), Position = W(z.Shape.Center, 0.006f) });
                _water.Add(wm);
                AddChild(new MeshInstance3D { Mesh = new CylinderMesh { TopRadius = (float)z.Shape.R, BottomRadius = (float)z.Shape.R, Height = 0.02f, RadialSegments = 64 }, MaterialOverride = wm, Position = W(z.Shape.Center, 0.012f) });
            }
            else if (z.Shape.Kind == "circle")
                AddChild(new MeshInstance3D { Mesh = new CylinderMesh { TopRadius = (float)z.Shape.R, BottomRadius = (float)z.Shape.R, Height = 0.02f }, MaterialOverride = mat, Position = W(z.Shape.Center, y - 0.01f) });
            else
                AddChild(new MeshInstance3D { Mesh = new PlaneMesh { Size = new Vector2((float)z.Shape.W, (float)z.Shape.H) }, MaterialOverride = mat, Position = W(z.Shape.Center, y), Rotation = new Vector3(0, (float)z.Shape.Rot, 0) });
        }
        foreach (var o in _world.Def.Objects)
        {
            switch (o.Type)
            {
                case "tree": case "landmark_oak":
                    var tn = Nature(o.Type == "tree" ? "tree" : "oak", o.Pos, o.Type == "tree" ? 4.5f + (float)o.R * 1.5f : 8f)
                        ?? LoadModel(TreeModel, o.Type == "tree" ? 4.5f + (float)o.R * 1.5f : 8f, false);
                    if (tn != null)
                    {
                        if (tn.Position == Vector3.Zero) { tn.Position = W(o.Pos); tn.RotationDegrees = new Vector3(0, Hash(o.Pos) % 360, 0); }
                        _trees.Add((tn, tn.FindChildren("*", "GeometryInstance3D", true, false).Cast<GeometryInstance3D>().Concat(tn is GeometryInstance3D gi ? new[] { gi } : System.Array.Empty<GeometryInstance3D>()).ToList(), o.Type == "tree" ? 2.6f : 4f));
                    }
                    break;
                case "chest":
                    if (LoadModel(ChestModel, 0.8f, false) is { } cm) { cm.Position = W(o.Pos); cm.RotationDegrees = new Vector3(0, Hash(o.Pos) % 360, 0); }
                    break;
                case "rock": Nature("rock", o.Pos, (float)o.R * 1.2f); break;
                case "log":
                    if (LoadModel(PH + "dead_tree_trunk/dead_tree_trunk.gltf", 0.7f, false) is { } lg) { lg.Position = W(o.Pos); lg.RotationDegrees = new Vector3(0, Hash(o.Pos) % 360, 0); }
                    break;
                case "bush": Nature("bush", o.Pos, (float)o.R * 1.4f); break;
                case "flowers": Nature("flowers", o.Pos, 0.5f); break;
            }
        }
    }

    /// <summary>Decorative grass tufts on open meadow (deterministic; skips water, paths, damaged ground, objects).</summary>
    void ScatterGrass()
    {
        var rng = new Rng(7); var b = _world.Def.Bounds;
        for (int i = 0, placed = 0; i < 2000 && placed < 220; i++)
        {
            var p = new V2(b.MinX + rng.Next() * (b.MaxX - b.MinX), b.MinY + rng.Next() * (b.MaxY - b.MinY));
            if (_world.Env.Blocked(p, 0.6) || _world.Def.Zones.Any(z => z.Type is "water" or "path" or "degraded" && Geometry.InShape(p, z.Shape, 0.5))) continue;
            Nature("grass", p, 0.35f + (float)rng.Next() * 0.25f); placed++;
        }
    }

    const string HP = "res://game_data/models/props/house_plants/";
    const string PH = "res://game_data/polyhaven/models/";
    const string KS = "res://game_data/models/props/kenney_survival/";
    readonly List<OmniLight3D> _fireLights = new();

    /// <summary>Primal tools from simple shapes (no free model matched): spear, bow + arrows, fishing rod.</summary>
    Node3D Spear() { var n = new Node3D(); n.AddChild(new MeshInstance3D { Mesh = new CylinderMesh { TopRadius = 0.02f, BottomRadius = 0.025f, Height = 1.8f }, MaterialOverride = Mat("8a6a3c"), Position = new Vector3(0, 0.9f, 0) }); n.AddChild(new MeshInstance3D { Mesh = new CylinderMesh { TopRadius = 0f, BottomRadius = 0.05f, Height = 0.22f }, MaterialOverride = Mat("6e6a64"), Position = new Vector3(0, 1.9f, 0) }); return n; }
    Node3D Bow()
    {
        var n = new Node3D();
        n.AddChild(new MeshInstance3D { Mesh = new TorusMesh { InnerRadius = 0.55f, OuterRadius = 0.6f, Rings = 24, RingSegments = 6 }, MaterialOverride = Mat("7a5230"), RotationDegrees = new Vector3(90, 0, 0), Scale = new Vector3(0.45f, 1, 1) });
        n.AddChild(new MeshInstance3D { Mesh = new CylinderMesh { TopRadius = 0.004f, BottomRadius = 0.004f, Height = 1.1f }, MaterialOverride = Mat("e8e0c8"), Position = new Vector3(0.0f, 0, 0) });
        for (int i = 0; i < 3; i++) n.AddChild(new MeshInstance3D { Mesh = new CylinderMesh { TopRadius = 0.008f, BottomRadius = 0.008f, Height = 0.75f }, MaterialOverride = Mat(i == 0 ? "c9a46a" : "b8925a"), Position = new Vector3(0.3f + i * 0.06f, -0.1f, 0.05f), RotationDegrees = new Vector3(0, 0, 8) });
        return n;
    }
    Node3D Rod() { var n = new Node3D(); n.AddChild(new MeshInstance3D { Mesh = new CylinderMesh { TopRadius = 0.008f, BottomRadius = 0.025f, Height = 2.4f }, MaterialOverride = Mat("9a7a4a"), Position = new Vector3(0, 1.2f, 0) }); n.AddChild(new MeshInstance3D { Mesh = new CylinderMesh { TopRadius = 0.002f, BottomRadius = 0.002f, Height = 1.6f }, MaterialOverride = Mat("dddddd"), Position = new Vector3(0, 1.6f, 0.45f), RotationDegrees = new Vector3(-20, 0, 0) }); return n; }

    /// <summary>Camp by the start: workbench, repair bench (anvil), grinder, tent, bedroll, tools.</summary>
    void BuildCamp()
    {
        var camp = new V2(-8, -18);
        void K(string file, V2 off, float h, float yaw) { if (LoadModel(KS + file, h, false) is { } n) { n.Position = W(camp + off); n.RotationDegrees = new Vector3(0, yaw, 0); } }
        K("workbench.glb", new V2(0, 0), 1.0f, 0); K("workbench-anvil.glb", new V2(2.4, 0.2), 0.9f, -10); K("workbench-grind.glb", new V2(-2.2, 0.3), 1.0f, 15);
        K("tent-canvas.glb", new V2(-1.5, 3.2), 2.2f, 200); K("bedroll.glb", new V2(1.6, 3.0), 0.25f, 80);
        K("tool-axe.glb", new V2(-0.4, -0.9), 0.75f, 20); K("tool-pickaxe.glb", new V2(0.3, -1.0), 0.8f, -15); K("tool-shovel.glb", new V2(0.9, -0.9), 1.0f, 5);
        K("tool-hammer.glb", new V2(2.6, -0.8), 0.45f, 40); K("tool-hoe.glb", new V2(-1.0, -1.0), 1.0f, -25);
        K("resource-wood.glb", new V2(3.4, 1.8), 0.5f, 30); K("resource-stone.glb", new V2(-3.2, 1.6), 0.4f, 0); K("barrel.glb", new V2(3.6, -0.5), 0.9f, 0);
        if (Crafting.Target(_world) is V2 tp)
        {
            var tgt = new Node3D { Position = W(tp), RotationDegrees = new Vector3(0, 90, 0) }; AddChild(tgt);
            string[] rc = { "f2efe6", "d8341e", "f2efe6", "d8341e", "f2d64b" };
            for (int i = 0; i < 5; i++)
                tgt.AddChild(new MeshInstance3D { Mesh = new CylinderMesh { TopRadius = 0.5f - i * 0.1f, BottomRadius = 0.5f - i * 0.1f, Height = 0.06f + i * 0.01f }, MaterialOverride = Mat(rc[i]), Position = new Vector3(0, 1.0f, 0), RotationDegrees = new Vector3(90, 0, 0) });
            foreach (var dx in new[] { -0.35f, 0.35f }) tgt.AddChild(new MeshInstance3D { Mesh = new CylinderMesh { TopRadius = 0.04f, BottomRadius = 0.05f, Height = 1.1f }, MaterialOverride = Mat("7a5a30"), Position = new Vector3(dx, 0.55f, 0.05f) });
        }
        var sp = Spear(); AddChild(sp); sp.Position = W(camp + new V2(-2.8, -1.0)); sp.RotationDegrees = new Vector3(0, 0, 12);
        var bw = Bow(); AddChild(bw); bw.Position = W(camp + new V2(1.6, -1.2), 0.62f); bw.RotationDegrees = new Vector3(0, 30, 0);
        // Fishing spot on the meadow pond.
        if (_world.Def.Zones.FirstOrDefault(z => z.Id == "pond") is { } pz)
        {
            var spot = pz.Shape.Center + new V2(0, -(pz.Shape.R + 1.0));
            var rod = Rod(); AddChild(rod); rod.Position = W(spot); rod.RotationDegrees = new Vector3(-35, 0, 0);
            if (LoadModel(KS + "bucket.glb", 0.4f, false) is { } bk) bk.Position = W(spot + new V2(0.7, -0.3));
        }
    }
    /// <summary>Wild undergrowth from the plants set: reed-like sansevieria around ponds, leafy plants in woods, tools by the damaged ground.</summary>
    void ScatterPlants()
    {
        Node3D? Put(string file, V2 p, float h, int yaw)
        {
            if (LoadModel(file.StartsWith("res://") ? file : HP + file, h, false) is not { } n) return null;
            n.Position = W(p); n.RotationDegrees = new Vector3(0, yaw, 0); return n;
        }
        var rng = new Rng(11);
        // Reeds: ring of sansevieria around each water zone edge.
        foreach (var z in _world.Def.Zones.Where(z => z.Type == "water" && z.Shape.Kind == "circle"))
            for (int i = 0; i < 26; i++)
            {
                var a = rng.Next() * Mathf.Tau; var d = z.Shape.R + 0.3 + rng.Next() * 0.9;
                var p = z.Shape.Center + new V2(System.Math.Cos(a) * d, System.Math.Sin(a) * d);
                if (_world.Env.Blocked(p, 0.3) && !Geometry.InShape(p, z.Shape, 0.2)) continue;
                Put(i % 3 == 0 ? "Sansevieria Plant-V1yPemXoOW.glb" : "Sansevieria Plant-2zmROipXIE.glb", p, 0.6f + (float)rng.Next() * 0.5f, (int)(rng.Next() * 360));
            }
        // Woodland undergrowth.
        string[] wood = { "Monstera Plant.glb", "Large Monstera Plant.glb", "Zz Plant-bTRzVhywtU.glb", "Pothos Plant Medium.glb", "Yucca Plant-rR6S0uzgYa.glb", "Small Monstera-5Jmd3e25Sv.glb" };
        var b = _world.Def.Bounds;
        for (int i = 0, placed = 0; i < 1500 && placed < 70; i++)
        {
            var p = new V2(b.MinX + rng.Next() * (b.MaxX - b.MinX), b.MinY + rng.Next() * (b.MaxY - b.MinY));
            if (_world.Env.ZoneAt(p)?.Type != "forest" || _world.Env.Blocked(p, 0.5)) continue;
            Put(wood[placed % wood.Length], p, 0.5f + (float)rng.Next() * 0.5f, (int)(rng.Next() * 360)); placed++;
        }
        // Ferns and stumps (Poly Haven, CC0) in the woods.
        for (int i = 0, placed = 0; i < 1500 && placed < 45; i++)
        {
            var p = new V2(b.MinX + rng.Next() * (b.MaxX - b.MinX), b.MinY + rng.Next() * (b.MaxY - b.MinY));
            if (_world.Env.ZoneAt(p)?.Type != "forest" || _world.Env.Blocked(p, 0.6)) continue;
            if (placed % 6 == 5) Put(PH + "tree_stump_01/tree_stump_01.gltf", p, 0.5f, (int)(rng.Next() * 360));
            else Put(PH + "fern_02/fern_02.gltf", p, 0.6f + (float)rng.Next() * 0.4f, (int)(rng.Next() * 360));
            placed++;
        }
        // Gardening tools left by the damaged ground.
        if (_world.Def.Zones.FirstOrDefault(z => z.Id == "degraded_patch") is { } dz)
        {
            Put("Watering Can.glb", dz.Shape.Center + new V2(dz.Shape.R + 0.8, 0.6), 0.35f, 30);
            Put("Hand Shovel.glb", dz.Shape.Center + new V2(dz.Shape.R + 1.1, -0.3), 0.3f, 110);
        }
    }

    /// <summary>Load a glTF model, normalized to a height (m) with feet on the ground; null if missing.</summary>
    Node3D? LoadModel(string path, float height, bool outline = true, string? variant = null)
    {
        if (!ResourceLoader.Exists(path)) return null;
        var model = GD.Load<PackedScene>(path).Instantiate<Node3D>();
        if (variant != null && model.FindChild(variant, true, false) is Node3D v)
        {
            // Pack files hold several variants side by side: keep one, with its accumulated transform, at the origin.
            var xf = v.Transform; for (var p = v.GetParent() as Node3D; p != null; p = p.GetParent() as Node3D) xf = p.Transform * xf;
            v.GetParent().RemoveChild(v); model.Free();
            v.Transform = new Transform3D(xf.Basis, Vector3.Zero);
            model = new Node3D(); model.AddChild(v); // wrapper keeps the variant's own scale/rotation when we rescale
        }
        var node = new Node3D(); node.AddChild(model); AddChild(node);
        var aabb = Bounds(model);
        var s = height / aabb.Size.Y;
        model.Scale = Vector3.One * s;
        model.Position = new Vector3(-aabb.GetCenter().X * s, -aabb.Position.Y * s, -aabb.GetCenter().Z * s);
        if (Toon) ApplyToon(model, s, outline);
        return node;
    }

    /// <summary>Toon look: banded diffuse + toon specular, and an inverted-hull dark outline (next pass).</summary>
    static void ApplyToon(Node3D model, float worldScale, bool outline3d = true)
    {
        var outline = new StandardMaterial3D
        {
            ShadingMode = BaseMaterial3D.ShadingModeEnum.Unshaded, AlbedoColor = new Color(0.12f, 0.09f, 0.11f),
            CullMode = BaseMaterial3D.CullModeEnum.Front, Grow = true, GrowAmount = 0.014f / Mathf.Max(worldScale, 1e-4f),
        };
        foreach (var mi in model.FindChildren("*", "MeshInstance3D", true, false).Cast<MeshInstance3D>())
            for (int i = 0; i < mi.GetSurfaceOverrideMaterialCount(); i++)
            {
                if (mi.GetActiveMaterial(i)?.Duplicate() is not StandardMaterial3D m) continue;
                m.DiffuseMode = BaseMaterial3D.DiffuseModeEnum.Toon;
                m.SpecularMode = BaseMaterial3D.SpecularModeEnum.Toon;
                m.Roughness = Mathf.Max(m.Roughness, 0.7f);
                // Inverted-hull outline only on creatures: on foliage/props its back faces poke through thin geometry (black speckles).
                if (outline3d && UseOutline) m.NextPass = outline;
                mi.SetSurfaceOverrideMaterial(i, m);
            }
    }

    /// <summary>Poly Haven ground texture (CC0), world-space triplanar so it tiles evenly on any shape; metres per tile = tile.</summary>
    static StandardMaterial3D TexMat(string id, float tile, Color? tint = null)
    {
        var path = $"res://game_data/polyhaven/textures/{id}_diff_1k.jpg";
        var m = Mat("ffffff");
        if (ResourceLoader.Exists(path)) { m.AlbedoTexture = GD.Load<Texture2D>(path); m.Uv1Triplanar = true; m.Uv1WorldTriplanar = true; m.Uv1Scale = Vector3.One / tile; if (tint is { } t) m.AlbedoColor = t; }
        return m;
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
            model.Position = new Vector3(-aabb.GetCenter().X * s, -aabb.Position.Y * s - FootSink.GetValueOrDefault(c.Species.Id), -aabb.GetCenter().Z * s);
            if (Toon) ApplyToon(model, s);
        }
        else
        {
            // Butterflies: flat sprite (same art as 2D) that flaps by squeezing its width; fallback marker if missing.
            string[] bv = { "monarch", "morpho", "swallowtail", "peacock", "tiger" };
            var tex = $"res://game_data/sprites/butterfly_{bv[_butterflyN++ % bv.Length]}_top.png";
            node = ResourceLoader.Exists(tex)
                ? new Sprite3D { Texture = GD.Load<Texture2D>(tex), PixelSize = 0.7f / 256f, Axis = Vector3.Axis.Y, Shaded = false, AlphaCut = SpriteBase3D.AlphaCutMode.Discard, DoubleSided = true }
                : new MeshInstance3D { Mesh = new SphereMesh { Radius = 0.12f, Height = 0.1f }, MaterialOverride = Mat("e87de8") };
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
        if (Shared == null) while (_acc >= Fixed) { _world.Step(Fixed, new V2(k, f)); _acc -= Fixed; }
        UpdateViews();
        UpdateProps();
        FadeOccluders();
        UpdateArrow();
        foreach (var fl in _fireLights) fl.LightEnergy = 1.8f + 0.6f * Mathf.Sin((float)Time.GetTicksMsec() * 0.013f) * Mathf.Sin((float)Time.GetTicksMsec() * 0.007f);
    }

    /// <summary>Resources (by amount), plantings (growing), built hides, flowers added by restoration. Rebuilt only on change.</summary>
    void UpdateProps()
    {
        var gs = _world.Def.Zones.Select(z => z.Restoration?.GrowSeconds ?? 0).DefaultIfEmpty(25).Max();
        var sig = string.Join(",", _world.Resources.Select(r => r.Amount)) + "|" + string.Join(",", _world.Plantings.Values.SelectMany(l => l).Select(p => (int)System.Math.Min(4, (_world.Time - p.T) / gs * 4)))
            + "|" + string.Join(",", _world.Built) + "|" + _world.Def.Objects.Count + "|" + string.Join(",", _world.Campfires.Select(f => Survival.FireLit(_world, f)));
        if (sig == _propSig) return;
        _propSig = sig;
        foreach (var n in _props.GetChildren()) n.QueueFree();
        void Add(Mesh m, string col, V2 p, float y) => _props.AddChild(new MeshInstance3D { Mesh = m, MaterialOverride = Mat(col), Position = W(p, y) });
        foreach (var r in _world.Resources)
        {
            if (r.Amount <= 0) { Add(new CylinderMesh { TopRadius = 0.3f, BottomRadius = 0.35f, Height = 0.05f }, "6b5a2a", r.Pos, 0.03f); continue; }
            var col = r.Kind switch { "berries" => "c22b4a", "seeds" => "d9b440", "stone" => "9a9a94", _ => "a0784a" };
            if (r.Kind == "berries")
            {
                if (LoadModel(Q + "Bushes.glb", 1.0f, false, "Bush") is { } bb) { RemoveChild(bb); _props.AddChild(bb); bb.Position = W(r.Pos, -0.18f); }
                else Add(new SphereMesh { Radius = 0.55f, Height = 0.8f }, "2f6b2a", r.Pos, 0.35f);
            }
            for (int i = 0; i < r.Amount; i++)
            {
                var o = new V2(System.Math.Cos(i * 2.1) * 0.35, System.Math.Sin(i * 2.1) * 0.35);
                if (r.Kind == "sticks") _props.AddChild(new MeshInstance3D { Mesh = new CylinderMesh { TopRadius = 0.04f, BottomRadius = 0.04f, Height = 0.8f }, MaterialOverride = Mat(col), Position = W(r.Pos + o, 0.05f), RotationDegrees = new Vector3(90, i * 47, 0) });
                else Add(new SphereMesh { Radius = 0.12f, Height = 0.24f }, col, r.Pos + o, r.Kind == "berries" ? 0.55f : 0.1f);
            }
        }
        foreach (var p in _world.Plantings.Values.SelectMany(l => l))
        {
            var g = (float)System.Math.Clamp((_world.Time - p.T) / gs, 0.15, 1);
            Add(new CylinderMesh { TopRadius = 0.02f, BottomRadius = 0.04f, Height = 0.6f * g }, "4c9a3a", p.Pos, 0.3f * g);
            Add(new SphereMesh { Radius = 0.18f * g, Height = 0.3f * g }, g >= 1 ? "f2e15b" : "6fbf4a", p.Pos, 0.6f * g);
        }
        foreach (var s in _world.Def.BuildSites)
        {
            if (_world.Built.Contains(s.Id) && ResourceLoader.Exists(HutModel)) continue; // hut model added after toon pass below
            if (_world.Built.Contains(s.Id))
            {
                // Open hide: four posts + roof, so the player stays visible inside.
                foreach (var (dx, dy) in new[] { (-1.0, -1.0), (1.0, -1.0), (-1.0, 1.0), (1.0, 1.0) })
                    Add(new CylinderMesh { TopRadius = 0.07f, BottomRadius = 0.07f, Height = 1.5f }, "7a5a30", s.Pos + new V2(dx, dy), 0.75f);
                _props.AddChild(new MeshInstance3D { Mesh = new PrismMesh { Size = new Vector3(2.6f, 0.9f, 2.6f) }, MaterialOverride = Mat("4a6b2a"), Position = W(s.Pos, 1.95f) });
            }
            else Add(new CylinderMesh { TopRadius = 0.05f, BottomRadius = 0.05f, Height = 0.7f }, "7a5a30", s.Pos, 0.35f);
        }
        var cols = new[] { "f2e15b", "e86fb0", "ffffff", "a87be0" };
        for (int i = _baseObjects; i < _world.Def.Objects.Count; i++)
            if (Nature("flowers", _world.Def.Objects[i].Pos, 0.5f) is { } fl) { RemoveChild(fl); _props.AddChild(fl); }
            else Add(new SphereMesh { Radius = 0.35f, Height = 0.25f }, cols[i % 4], _world.Def.Objects[i].Pos, 0.12f);
        if (Toon) ApplyToon(_props, 1f);
        _fireLights.Clear();
        foreach (var f in _world.Campfires)
        {
            var lit = Survival.FireLit(_world, f);
            if (LoadModel(KS + "campfire-pit.glb", 0.45f, false) is { } fm) { RemoveChild(fm); _props.AddChild(fm); fm.Position = W(f.Pos); }
            if (!lit) continue;
            _props.AddChild(new MeshInstance3D { Mesh = new CylinderMesh { TopRadius = 0f, BottomRadius = 0.28f, Height = 0.7f }, Position = W(f.Pos, 0.5f),
                MaterialOverride = new StandardMaterial3D { AlbedoColor = new Color(1f, 0.55f, 0.15f, 0.85f), EmissionEnabled = true, Emission = new Color(1f, 0.5f, 0.1f), EmissionEnergyMultiplier = 3f, ShadingMode = BaseMaterial3D.ShadingModeEnum.Unshaded, Transparency = BaseMaterial3D.TransparencyEnum.Alpha } });
            var fl = new OmniLight3D { LightColor = new Color(1f, 0.6f, 0.25f), OmniRange = (float)Survival.FireRange + 2, LightEnergy = 2.2f, ShadowEnabled = false, Position = W(f.Pos, 1.0f) };
            _props.AddChild(fl); _fireLights.Add(fl);
        }
        foreach (var s in _world.Def.BuildSites.Where(s => _world.Built.Contains(s.Id)))
            if (LoadModel(HutModel, 2.6f, false) is { } hut) { RemoveChild(hut); _props.AddChild(hut); hut.Position = W(s.Pos); }
    }

    void UpdateViews()
    {
        // Population changes: views for newcomers, free views of animals that left.
        foreach (var c in _world.Creatures) if (!_views.ContainsKey(c)) SpawnView(c);
        foreach (var gone in _views.Keys.Where(c => !_world.Creatures.Contains(c)).ToList()) { _views[gone].Node.QueueFree(); _views.Remove(gone); _anims.Remove(gone); }
        foreach (var c in _world.Creatures)
        {
            var v = _views[c];
            if (v.Node is Sprite3D bf) bf.Scale = new Vector3(0.25f + 0.75f * Mathf.Abs(Mathf.Sin((float)_world.Time * 14f + c.Id.Length)), 1, 1);
            var mv = c.Pos - v.Last;
            // Model nose faces glTF +Z after import → rotate to sim heading (x, y) in 3D (x, -z).
            if (mv.Length > 1e-3) v.Yaw = Mathf.Atan2((float)mv.X, -(float)mv.Y);
            v.Node.Position = Smooth(v.Node.Position, W(c.Pos, c.Flies ? 0.8f : 0));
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
            _crythyn.Position = Smooth(_crythyn.Position, W(_world.CompanionPos));
            _crythyn.Rotation = new Vector3(0, _crYaw + YawOffset, 0);
            _crythynLight.Position = W(_world.CompanionPos, 0.6f);
            _crythynLight.LightEnergy = 0.3f + 2.5f * (float)_world.CompanionVisualGlow;
        }
        var pm = _world.Player - _playerLast;
        if (pm.Length > 1e-3) _playerYaw = Mathf.Atan2((float)pm.X, -(float)pm.Y);
        _playerLast = _world.Player;
        _player.Position = Smooth(_player.Position, W(_world.Player));
        _player.Rotation = new Vector3(0, _playerYaw + YawOffset, 0);
        if (_anim != null)
        {
            var speed = (float)_world.PlayerVel.Length;
            var idle = speed < (_anim.CurrentAnimation == AnimIdle ? 0.6f : 0.25f);
            _stillT = idle ? _stillT + (float)GetProcessDeltaTime() : 0;
            var clip = idle ? (_stillT > 6f ? AnimHappy : AnimIdle) : _world.Hidden ? AnimSneak : speed > 5.2f ? AnimSprint : speed > 3.2f ? AnimRun : AnimWalk;
            float scale = clip is AnimIdle or AnimHappy or AnimSprint ? 1f : Mathf.Max(0.6f, speed / 2.2f);
            // One-shot actions from the sim: fishing cast, bow shot (throw). Moving cancels them.
            var since = _world.Time - _world.AnimCueAt;
            if (_world.AnimCue == "fish" && since < World.FishLockSeconds) { clip = AnimFish; scale = 2.6f; }
            if (_world.AnimCue is "chop" or "mine" && since < 1.4) { clip = "mx_chop"; scale = 1.7f; }
            if (_world.AnimCue == "dig" && since < 2.5) { clip = "mx_dig"; scale = 2.0f; }
            if (_world.AnimCue == "plant" && since < 2.8) { clip = "mx_plant"; scale = 2.0f; }
            // Kneeling clips: hips drop was not retargeted, so lower the body while they play.
            var kneel = clip == "mx_plant" ? -0.42f : 0f;
            if (_player.GetChildCount() > 0 && _player.GetChild(0) is Node3D pm0) { _pBaseY ??= pm0.Position.Y; pm0.Position = new Vector3(pm0.Position.X, Mathf.Lerp(pm0.Position.Y, _pBaseY.Value + kneel, 0.25f), pm0.Position.Z); }
            if (_world.AnimCue == "shoot" && since < 1.6)
            {
                clip = AnimThrow; scale = 1.4f;
                if (Crafting.Target(_world) is V2 tg) { _playerYaw = Mathf.Atan2((float)(tg.X - _world.Player.X), -(float)(tg.Y - _world.Player.Y)); _player.Rotation = new Vector3(0, _playerYaw + YawOffset, 0); }
            }
            if (_anim.CurrentAnimation != clip && _anim.HasAnimation(clip)) _anim.Play(clip, 0.2);
            _anim.SpeedScale = scale;
            FixArms(GetProcessDeltaTime());
        }
        if (_torch != null)
        {
            var cue = _world.AnimCue; var since2 = _world.Time - _world.AnimCueAt;
            var tool = cue == "chop" ? "axe" : cue == "mine" ? "pickaxe" : cue == "dig" ? "shovel" : cue == "shoot" ? "bow" : cue == "fish" ? (_world.Tools.ContainsKey("rod") ? "rod" : "spear") : null;
            var showing = tool != null && since2 < World.LockSeconds(cue!) + 0.2;
            foreach (var (k, n) in _held) n.Visible = showing && k == tool;
            _torch.Visible = _world.TorchOn && !showing;
            // Held upright in the hand: grip 40% up the handle sits at the hand bone; turns with the player.

            var ms = (float)Time.GetTicksMsec();
            _torchLight!.LightEnergy = 2.2f + 0.5f * Mathf.Sin(ms * 0.017f) * Mathf.Sin(ms * 0.011f);
        }
        // Third-person follow camera behind/above the player (looking north).
        var horiz = _camDist * Mathf.Cos(_camPitch);
        var focus = _player.Position; // follow the smoothed player, not the stepping sim position
        _cam.Position = focus + new Vector3(Mathf.Sin(CamYaw) * horiz, _camDist * Mathf.Sin(_camPitch), Mathf.Cos(CamYaw) * horiz);
        _cam.LookAt(focus + new Vector3(0, 0.5f, 0));
        // Sun: elevation follows the day; dim and blue at night.
        var day = (float)_world.Daylight;
        foreach (var wm in _water) wm.SetShaderParameter("daylight", day);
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
        if (Shared != null) return; // main game owns screenshots
        var args = OS.GetCmdlineUserArgs().Select(a => a.TrimPrefix("--").Split('=', 2)).ToDictionary(kv => kv[0], kv => kv.Length > 1 ? kv[1] : "1");
        if (args.ContainsKey("pbr")) Toon = false;
        if (args.TryGetValue("grip", out var gd)) { var g = gd.Split(','); GripDeg = new Vector3(float.Parse(g[0], System.Globalization.CultureInfo.InvariantCulture), float.Parse(g[1], System.Globalization.CultureInfo.InvariantCulture), float.Parse(g[2], System.Globalization.CultureInfo.InvariantCulture)); if (_grip != null) _grip.RotationDegrees = GripDeg; }
        if (args.TryGetValue("camdist", out var cd)) { _camDist = float.Parse(cd, System.Globalization.CultureInfo.InvariantCulture); _camPitch = 0.25f; }
        if (args.TryGetValue("camyaw", out var cy)) CamYaw = Mathf.DegToRad(float.Parse(cy, System.Globalization.CultureInfo.InvariantCulture));
        if (args.TryGetValue("cue", out var cueArg)) { _world.Tools["rod"] = 100; _world.AnimCue = cueArg; _world.AnimCueAt = _world.Time + 0.5; }
        if (args.TryGetValue("armspread", out var asd)) ArmSpreadDeg = float.Parse(asd, System.Globalization.CultureInfo.InvariantCulture);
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
        if (args.ContainsKey("cue")) { _world.AnimCueAt = _world.Time - 0.3; UpdateViews(); }
        for (int i = 0; i < 20; i++) FadeOccluders();
        if (args.ContainsKey("dbg")) foreach (var (hk, hn) in _held) GD.Print($"HELD {hk} vis={hn.IsVisibleInTree()} pos={hn.GlobalPosition} scale={hn.GlobalTransform.Basis.Scale} cue={_world.AnimCue} t={_world.Time - _world.AnimCueAt:F2}");
        if (args.ContainsKey("dbg")) foreach (var c in _world.Creatures) GD.Print($"DBG {c.Id} {c.Pos.X:F1},{c.Pos.Y:F1} {c.State} {(_anims.TryGetValue(c, out var ap) ? ap.CurrentAnimation : "-")}");
        for (int f = 0; f < 6; f++) await ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame);
        await ToSignal(RenderingServer.Singleton, RenderingServer.SignalName.FramePostDraw);
        GetViewport().GetTexture().GetImage().SavePng(outPath);
        GD.Print("screenshot saved: ", outPath);
        GetTree().Quit();
    }
}
