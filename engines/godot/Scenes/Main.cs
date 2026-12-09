// Stage 2 smoke-test scene: top-down 2D view of the engine-free C# sim. Placeholder vector art via _Draw.
// Sim space is meters, +y north; screen = (x, -y) * Ppm.
using System.Collections.Generic;
using System.Linq;
using Godot;
using Wildlife.Sim;

namespace Wildlife;

public partial class Main : Node2D
{
    const float Ppm = 32f;          // pixels per meter
    const float ViewShort = 16f;    // meters visible along the shorter screen side
    const double Fixed = 1.0 / 30;
    const float StickR = 60f;

    static readonly Dictionary<string, Color> Col = new()
    {
        ["meadow"] = new("6aa84f"), ["forest"] = new("3d6e35"), ["path"] = new("c2a878"), ["degraded"] = new("8a7350"),
        ["water"] = new("3f86c6"), ["tree"] = new("24502a"), ["bush"] = new("2f6a2c"), ["rock"] = new("8a8a84"),
        ["log"] = new("6b4a2b"), ["oak"] = new("1f5e3a"), ["oak_ring"] = new("e8d27a"), ["player"] = new("2b6cd6"),
    };
    static readonly Dictionary<string, (float R, Color C)> Look = new()
    {
        ["rabbit"] = (0.3f, new("d8c8a8")), ["deer"] = (0.55f, new("9a6a3c")), ["fox"] = (0.4f, new("d8641e")), ["butterfly"] = (0.18f, new("e87de8")),
    };
    static readonly Dictionary<string, Color> StateCol = new() { ["alert"] = new("ffdd33"), ["flee"] = new("ff3333"), ["stalk"] = new("ff7a00"), ["hunt_attempt"] = new("ff0055") };
    static readonly Color[] FlowerCols = { new("f2e15b"), new("e86fb0"), new("ffffff"), new("a87be0") };
    static readonly Dictionary<string, Color> ResCol = new() { ["berries"] = new("c22b4a"), ["seeds"] = new("d9b440"), ["sticks"] = new("a0784a") };

    World _world = null!;
    Camera2D _cam = null!;
    Label _hud = null!, _dbg = null!, _toast = null!;
    Button _act = null!;
    double _acc, _toastT;
    int _stickId = -1;
    Vector2 _stickOrigin;
    V2 _stickVec = V2.Zero;
    bool _debug;

    // ---------- data (synced into res://game_data by tools/sync-godot-data.mjs) ----------
    static string ReadText(string path) => FileAccess.GetFileAsString(path);
    static List<SpeciesDef> LoadSpecies() => DirAccess.GetFilesAt("res://game_data/species").Where(f => f.EndsWith(".json")).OrderBy(f => f)
        .Select(f => DataJson.Species(ReadText("res://game_data/species/" + f))).ToList();

    public override void _Ready()
    {
        _world = new World(LoadSpecies(), DataJson.World(ReadText("res://game_data/worlds/meadow_01.json")), 42);
        _cam = new Camera2D { PositionSmoothingEnabled = true, PositionSmoothingSpeed = 6 };
        AddChild(_cam);
        _cam.MakeCurrent();
        BuildUi();
        _cam.Position = Px(_world.Player);
        DevScreenshotMode();
    }

    static Vector2 Px(V2 p) => new((float)p.X * Ppm, -(float)p.Y * Ppm);

    Label MakeLabel(int size, Color color, int outline)
    {
        var l = new Label();
        l.AddThemeFontSizeOverride("font_size", size);
        l.AddThemeColorOverride("font_color", color);
        l.AddThemeConstantOverride("outline_size", outline);
        l.AddThemeColorOverride("font_outline_color", Colors.Black);
        return l;
    }

    void BuildUi()
    {
        var layer = new CanvasLayer();
        AddChild(layer);
        _hud = MakeLabel(18, Colors.White, 6); _hud.Position = new Vector2(12, 8); layer.AddChild(_hud);
        _dbg = MakeLabel(13, Colors.Yellow, 4);
        _dbg.SetAnchorsPreset(Control.LayoutPreset.BottomLeft); _dbg.Position = new Vector2(10, -10); _dbg.GrowVertical = Control.GrowDirection.Begin;
        layer.AddChild(_dbg);
        _toast = MakeLabel(26, Colors.White, 8);
        _toast.SetAnchorsPreset(Control.LayoutPreset.CenterTop); _toast.Position = new Vector2(0, 120);
        _toast.GrowHorizontal = Control.GrowDirection.Both; _toast.HorizontalAlignment = HorizontalAlignment.Center;
        layer.AddChild(_toast);
        _act = new Button { CustomMinimumSize = new Vector2(110, 110) };
        _act.SetAnchorsPreset(Control.LayoutPreset.BottomRight); _act.Position = new Vector2(-140, -140);
        _act.Pressed += () => _world.Interact();
        layer.AddChild(_act);
        var dbgBtn = new Button { Text = "DBG" };
        dbgBtn.SetAnchorsPreset(Control.LayoutPreset.TopRight); dbgBtn.Position = new Vector2(-70, 10);
        dbgBtn.Pressed += () => _debug = !_debug;
        layer.AddChild(dbgBtn);
    }

    static float Key(Godot.Key a, Godot.Key b) => Input.IsPhysicalKeyPressed(a) || Input.IsPhysicalKeyPressed(b) ? 1f : 0f;
    static V2 KeyboardMove() => new(Key(Godot.Key.D, Godot.Key.Right) - Key(Godot.Key.A, Godot.Key.Left), Key(Godot.Key.W, Godot.Key.Up) - Key(Godot.Key.S, Godot.Key.Down));

    // Floating virtual joystick: any touch not consumed by UI controls.
    public override void _UnhandledInput(InputEvent e)
    {
        switch (e)
        {
            case InputEventScreenTouch t when t.Pressed && _stickId == -1:
                _stickId = t.Index; _stickOrigin = t.Position; _stickVec = V2.Zero; break;
            case InputEventScreenTouch t when !t.Pressed && t.Index == _stickId:
                _stickId = -1; _stickVec = V2.Zero; break;
            case InputEventScreenDrag d when d.Index == _stickId:
                var v = (d.Position - _stickOrigin).LimitLength(StickR);
                _stickVec = new V2(v.X / StickR, -v.Y / StickR); break;
            case InputEventKey k when k.Pressed && !k.Echo:
                if (k.PhysicalKeycode is Godot.Key.E or Godot.Key.Space) _world.Interact();
                else if (k.PhysicalKeycode is Godot.Key.Quoteleft or Godot.Key.F3) _debug = !_debug;
                break;
        }
    }

    public override void _Process(double delta)
    {
        var dt = System.Math.Min(delta, 0.1);
        _acc += dt;
        var kb = KeyboardMove();
        var move = kb != V2.Zero ? kb : _stickVec;
        while (_acc >= Fixed) { _world.Step(Fixed, move); _acc -= Fixed; }
        var vs = GetViewportRect().Size;
        var z = Mathf.Min(vs.X, vs.Y) / (ViewShort * Ppm);
        _cam.Zoom = new Vector2(z, z);
        _cam.Position = Px(_world.Player);
        UpdateUi(dt);
        QueueRedraw();
    }

    void UpdateUi(double dt)
    {
        if (_toastT > 0 && (_toastT -= dt) <= 0) _toast.Text = "";
        if (_toastT <= 0 && _world.Events.Count > 0) { _toast.Text = _world.Events[0]; _world.Events.RemoveAt(0); _toastT = 1.5; }
        var near = _world.NearbyResource();
        _act.Text = near != null ? $"Gather\n{near.Kind}" : "";
        _act.Disabled = near == null;
        var bag = _world.Inventory.Where(kv => kv.Value > 0).Select(kv => $"{kv.Key}: {kv.Value}").ToList();
        var zone = _world.Env.ZoneAt(_world.Player);
        _hud.Text = $"Stage 2 smoke test · Godot C#\n{(zone?.Type ?? "meadow").Capitalize()} · Species {_world.SeenSpecies.Count}/4 · {(bag.Count > 0 ? string.Join(", ", bag) : "Bag empty")}";
        var fps = Engine.GetFramesPerSecond();
        _dbg.Text = _debug
            ? $"{fps} fps\n" + string.Join("\n", _world.Creatures.Select(c => $"{c.Id,-12} {c.State,-12} H{c.Needs.Hunger * 100,3:F0} T{c.Needs.Thirst * 100,3:F0} F{c.Needs.Fatigue * 100,3:F0} {c.Tier}"))
            : $"{fps} fps";
    }

    void DrawShape(ShapeDef s, Color col)
    {
        if (s.Kind == "circle") { DrawCircle(Px(s.Center), (float)s.R * Ppm, col); return; }
        var pts = new[] { new V2(-s.W / 2, -s.H / 2), new V2(s.W / 2, -s.H / 2), new V2(s.W / 2, s.H / 2), new V2(-s.W / 2, s.H / 2) }
            .Select(c => Px(s.Center + c.Rotated(s.Rot))).ToArray();
        DrawColoredPolygon(pts, col);
    }

    public override void _Draw()
    {
        var d = _world.Def; var b = d.Bounds;
        DrawRect(new Rect2(Px(new V2(b.MinX, b.MaxY)), new Vector2((float)(b.MaxX - b.MinX), (float)(b.MaxY - b.MinY)) * Ppm), Col[d.BaseZone]);
        foreach (var zn in d.Zones)
        {
            if (zn.Type == "water") DrawCircle(Px(zn.Shape.Center), ((float)zn.Shape.R + 0.4f) * Ppm, new Color("8cc4e8"));
            DrawShape(zn.Shape, Col[zn.Type]);
        }
        int i = 0;
        foreach (var o in d.Objects)
        {
            var p = Px(o.Pos); var r = (float)o.R * Ppm;
            switch (o.Type)
            {
                case "tree": DrawCircle(p, r, Col["tree"]); break;
                case "landmark_oak": DrawCircle(p, r + 0.25f * Ppm, Col["oak_ring"]); DrawCircle(p, r, Col["oak"]); break;
                case "rock": DrawCircle(p, r, Col["rock"]); break;
                case "bush": DrawCircle(p, r, Col["bush"]); break;
                case "log": DrawLine(p - new Vector2(r, -r * 0.5f), p + new Vector2(r, -r * 0.5f), Col["log"], r * 0.6f); break;
                case "flowers":
                    for (int k = 0; k < 6; k++) { var a = k * 1.05f + i; DrawCircle(p + new Vector2(Mathf.Cos(a), Mathf.Sin(a)) * r * 0.6f, 0.12f * Ppm, FlowerCols[k % 4]); }
                    break;
            }
            i++;
        }
        var nearRes = _world.NearbyResource();
        foreach (var res in _world.Resources)
        {
            var p = Px(res.Pos);
            DrawCircle(p, 0.65f * Ppm, res.Amount > 0 ? new Color("2f6a2c") : new Color("6b5a2a"));
            for (int k = 0; k < res.Amount; k++) DrawCircle(p + new Vector2(Mathf.Cos(k * 1.3f), Mathf.Sin(k * 1.3f)) * 0.35f * Ppm, 0.13f * Ppm, ResCol.GetValueOrDefault(res.Kind, Colors.White));
            if (res == nearRes) DrawArc(p, 0.9f * Ppm, 0, Mathf.Tau, 32, Colors.White, 3);
        }
        foreach (var c in _world.Creatures)
        {
            var (r, col) = Look.GetValueOrDefault(c.Species.Id, (0.35f, Colors.Magenta));
            var p = Px(c.Pos);
            if (_debug || StateCol.ContainsKey(c.State)) DrawArc(p, (r + 0.12f) * Ppm, 0, Mathf.Tau, 24, StateCol.GetValueOrDefault(c.State, Colors.White), 3);
            DrawCircle(p, r * Ppm, col);
        }
        DrawCircle(Px(_world.Player), 0.45f * Ppm, Col["player"]);
        if (_stickId != -1)
        {
            var inv = GetCanvasTransform().AffineInverse();
            DrawArc(inv * _stickOrigin, StickR / _cam.Zoom.X, 0, Mathf.Tau, 32, new Color(1, 1, 1, 0.5f), 2 / _cam.Zoom.X);
        }
    }

    // Dev verification: `-- --screenshot=out.png [--at=x,y] [--debug] [--sim=seconds]` simulates, captures one frame, quits.
    async void DevScreenshotMode()
    {
        var args = OS.GetCmdlineUserArgs().Select(a => a.TrimPrefix("--").Split('=', 2)).ToDictionary(kv => kv[0], kv => kv.Length > 1 ? kv[1] : "1");
        if (!args.TryGetValue("screenshot", out var outPath)) return;
        if (args.TryGetValue("at", out var at)) { var xy = at.Split(','); _world.Player = new V2(double.Parse(xy[0], System.Globalization.CultureInfo.InvariantCulture), double.Parse(xy[1], System.Globalization.CultureInfo.InvariantCulture)); }
        _debug = args.ContainsKey("debug");
        var sim = double.Parse(args.GetValueOrDefault("sim", "2"), System.Globalization.CultureInfo.InvariantCulture);
        for (int k = 0; k < sim / Fixed; k++) _world.Step(Fixed, V2.Zero);
        _cam.PositionSmoothingEnabled = false;
        for (int f = 0; f < 5; f++) await ToSignal(GetTree(), SceneTree.SignalName.ProcessFrame);
        await ToSignal(RenderingServer.Singleton, RenderingServer.SignalName.FramePostDraw);
        GetViewport().GetTexture().GetImage().SavePng(outPath);
        GD.Print("screenshot saved: ", outPath);
        GetTree().Quit();
    }
}
