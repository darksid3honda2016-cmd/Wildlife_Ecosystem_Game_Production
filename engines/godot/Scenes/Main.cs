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
        ["rabbit"] = (0.3f, new("d8c8a8")), ["deer"] = (0.55f, new("9a6a3c")), ["fox"] = (0.4f, new("d8641e")), ["butterfly"] = (0.18f, new("e87de8")), ["frog"] = (0.22f, new("4f9a3a")), ["heron"] = (0.45f, new("8a96a8")), ["squirrel"] = (0.25f, new("a0522d")), ["owl"] = (0.38f, new("6b5236")),
    };
    /// <summary>Top-down sprites rendered from Blender/Rodin models (nose = up). Side length in meters.</summary>
    static readonly Dictionary<string, float> SpriteSize = new() { ["fox"] = 1.8f, ["rabbit"] = 1.1f, ["deer"] = 2.2f, ["butterfly"] = 0.8f, ["heron"] = 1.8f, ["owl"] = 1.3f, ["frog"] = 0.7f, ["squirrel"] = 1.1f };
    static readonly string[] ButterflyVariants = { "monarch", "morpho", "swallowtail", "peacock", "tiger" };
    readonly Dictionary<string, Texture2D?> _sprites = new();
    readonly Dictionary<string, (V2 Last, V2 Face)> _facing = new();
    /// <summary>Procedural step for top-down sprites (true walk cycles are hidden from above): bob scale + sway.</summary>
    static (float Scale, float Sway) Step(double speed, float phase)
    {
        if (speed < 0.2) return (1f, 0f);
        var t = (float)Time.GetTicksMsec() / 1000f * (4f + (float)speed * 2.2f) + phase;
        return (1f + 0.07f * Mathf.Abs(Mathf.Sin(t)), 0.09f * Mathf.Sin(t));
    }
    Texture2D? Sprite(string id)
    {
        if (_sprites.TryGetValue(id, out var t)) return t;
        var path = $"res://game_data/sprites/{id}_top.png";
        return _sprites[id] = ResourceLoader.Exists(path) ? GD.Load<Texture2D>(path) : null;
    }
    static readonly Dictionary<string, Color> StateCol = new() { ["alert"] = new("ffdd33"), ["flee"] = new("ff3333"), ["stalk"] = new("ff7a00"), ["hunt_attempt"] = new("ff0055") };
    static readonly Color[] FlowerCols = { new("f2e15b"), new("e86fb0"), new("ffffff"), new("a87be0") };
    static readonly Dictionary<string, Color> ResCol = new() { ["berries"] = new("c22b4a"), ["seeds"] = new("d9b440"), ["sticks"] = new("a0784a"), ["stone"] = new("9a9a94") };

    World _world = null!;
    Camera2D _cam = null!;
    CanvasModulate _light = null!; // tints the world (not the UI layer) by time of day
    Label _hud = null!, _dbg = null!, _toast = null!;
    Button _act = null!;
    double _acc, _toastT;
    int _stickId = -1;
    Vector2 _stickOrigin;
    V2 _stickVec = V2.Zero;
    bool _debug;
    double _saveT;
    bool _devCapture;
    Node2D _glow = null!;
    GameAudio _audio = null!;
    readonly List<(ProgressBar Bar, System.Func<double> Get)> _vitalBars = new();
    PanelContainer _craft = null!;
    VBoxContainer _craftList = null!;
    Label _tools = null!;

    void DoAct()
    {
        if (_craft.Visible) { _craft.Visible = false; return; }
        if (_world.Act() is { Type: "craft_menu" }) { RefreshCraft(); _craft.Visible = true; }
    }

    void BuildCraft(CanvasLayer layer)
    {
        _craft = new PanelContainer { Visible = false };
        _craft.SetAnchorsPreset(Control.LayoutPreset.Center); _craft.GrowHorizontal = _craft.GrowVertical = Control.GrowDirection.Both;
        _craftList = new VBoxContainer { CustomMinimumSize = new Vector2(320, 0) };
        _craft.AddChild(_craftList); layer.AddChild(_craft);
        _tools = MakeLabel(15, Colors.White, 5);
        _tools.SetAnchorsPreset(Control.LayoutPreset.TopRight); _tools.Position = new Vector2(-226, 150); _tools.HorizontalAlignment = HorizontalAlignment.Left;
        layer.AddChild(_tools);
    }

    void RefreshCraft()
    {
        foreach (var c in _craftList.GetChildren()) c.QueueFree();
        _craftList.AddChild(new Label { Text = "Workbench — craft a tool", HorizontalAlignment = HorizontalAlignment.Center });
        foreach (var r in Crafting.Recipes)
        {
            var owned = Crafting.Has(_world, r.Tool);
            var cost = string.Join(", ", r.Cost.Select(kv => $"{kv.Value} {kv.Key} ({_world.Inventory.GetValueOrDefault(kv.Key)})"));
            var b = new Button { Text = owned ? $"{r.Label} — owned" : $"{r.Label}: {cost}", Disabled = !Crafting.CanCraft(_world, r), CustomMinimumSize = new Vector2(0, 40) };
            var tool = r.Tool;
            b.Pressed += () => { Crafting.Craft(_world, tool); RefreshCraft(); };
            _craftList.AddChild(b);
        }
        var close = new Button { Text = "Close (E)", CustomMinimumSize = new Vector2(0, 36) };
        close.Pressed += () => _craft.Visible = false;
        _craftList.AddChild(close);
    }

    void BuildVitals(CanvasLayer layer)
    {
        var box = new VBoxContainer { CustomMinimumSize = new Vector2(210, 0) };
        box.SetAnchorsPreset(Control.LayoutPreset.TopRight); box.Position = new Vector2(-226, 50);
        layer.AddChild(box);
        void Row(string name, string col, System.Func<double> get)
        {
            var h = new HBoxContainer();
            var l = MakeLabel(14, Colors.White, 4); l.Text = name; l.CustomMinimumSize = new Vector2(78, 0); h.AddChild(l);
            var bar = new ProgressBar { MinValue = 0, MaxValue = 100, ShowPercentage = false, CustomMinimumSize = new Vector2(126, 14), SizeFlagsVertical = Control.SizeFlags.ShrinkCenter };
            bar.AddThemeStyleboxOverride("fill", new StyleBoxFlat { BgColor = new Color(col), CornerRadiusTopLeft = 3, CornerRadiusTopRight = 3, CornerRadiusBottomLeft = 3, CornerRadiusBottomRight = 3 });
            bar.AddThemeStyleboxOverride("background", new StyleBoxFlat { BgColor = new Color(0, 0, 0, 0.45f), CornerRadiusTopLeft = 3, CornerRadiusTopRight = 3, CornerRadiusBottomLeft = 3, CornerRadiusBottomRight = 3 });
            h.AddChild(bar); box.AddChild(h); _vitalBars.Add((bar, get));
        }
        Row("Health", "e0443e", () => _world.Vitals.Health);
        Row("Hunger", "e8a33a", () => _world.Vitals.Hunger);
        Row("Thirst", "3a9be8", () => _world.Vitals.Thirst);
        Row("Energy", "7bd14a", () => _world.Vitals.Energy);
        Row("Warmth", "f2d64b", () => _world.Vitals.Temp);
    }

    void UpdateVitals()
    {
        foreach (var (bar, get) in _vitalBars) bar.Value = get();
        // Warmth bar colour: blue when cold, red when overheating.
        var t = _world.Vitals.Temp;
        var wc = t < Survival.ColdBelow ? new Color("5aa0ff") : t > Survival.HotAbove ? new Color("ff4a2a") : new Color("f2d64b");
        ((StyleBoxFlat)_vitalBars[4].Bar.GetThemeStylebox("fill")).BgColor = wc;
    }
    CanvasLayer _glowLayer = null!;
    Node? _view3d; // PC 3D view of the same world (Scenes3D/test3d.tscn); 2D draw is skipped while active

    void SetView3D(bool on)
    {
        if (on == (_view3d != null)) return;
        if (on)
        {
            Test3D.Shared = _world;
            _view3d = GD.Load<PackedScene>("res://Scenes3D/test3d.tscn").Instantiate();
            AddChild(_view3d);
        }
        else { _view3d!.QueueFree(); _view3d = null; _cam.MakeCurrent(); }
        _light.Visible = !on; _glowLayer.Visible = !on;
        QueueRedraw();
    }
    List<SpeciesDef> _species = null!;
    PanelContainer _menu = null!;
    AcceptDialog _help = null!;
    double _fpsSum; int _fpsN;
    const string Build = "3.4.3-smooth-rig";
    // Crythyn story beats (mirror of web ui/story.ts).
    static readonly (System.Func<string, bool> F, string Line)[] StoryOnce = {
        (e => e.StartsWith("Discovered"), "Crythyn: Every creature here has a story. Let's find them all."),
        (e => e.Contains("was born"), "Crythyn: New life! The land is healing."),
        (e => e.Contains("left to find food"), "Crythyn: Too little food... planting more would help them."),
        (e => e.Contains("restored"), "Crythyn: Can you feel it? The ground remembers how to grow."),
        (e => e.Contains("built"), "Crythyn: A quiet place to watch. Be still, and they will come."),
        (e => e.StartsWith("All objectives"), "Crythyn: You have done so much. But there is always more to watch."),
    };
    readonly HashSet<int> _said = new();
    readonly List<string> _storyQ = new();
    bool _wasDay = true;
    const string CfgPath = "user://settings.cfg";

    void DrawGlow()
    {
        var g = (float)_world.CompanionVisualGlow;
        if (g <= 0.01f) return;
        var cp = Px(_world.CompanionPos);
        var pulse = 0.5f + 0.5f * Mathf.Sin((float)Time.GetTicksMsec() / 1000f * (2f + g * 6f));
        var r = (0.55f + 0.5f * g) * Ppm;
        _glow.DrawCircle(cp, r, new Color(0.4f, 0.85f, 1f, g * (0.18f + 0.18f * pulse)));
        _glow.DrawCircle(cp, r * 0.55f, new Color(0.6f, 0.95f, 1f, g * (0.25f + 0.2f * pulse)));
    }
    string? _watchId; // dev: camera follows this creature (screenshots)
    bool _resetting; // set by New game so no autosave/close handler writes the old world back // screenshot runs never read or write the player's save
    string _loadNote = "New game";
    const string SavePath = "user://save.json";
    const double AutosaveSeconds = 10;
    static readonly Dictionary<string, string> ZoneNames = new() { ["meadow"] = "Meadow", ["forest"] = "Forest", ["water"] = "Pond", ["path"] = "Path", ["degraded"] = "Damaged ground" };

    // ---------- data (synced into res://game_data by tools/sync-godot-data.mjs) ----------
    static string ReadText(string path) => FileAccess.GetFileAsString(path);
    static List<SpeciesDef> LoadSpecies() => DirAccess.GetFilesAt("res://game_data/species").Where(f => f.EndsWith(".json")).OrderBy(f => f)
        .Select(f => DataJson.Species(ReadText("res://game_data/species/" + f))).ToList();

    public override void _Ready()
    {
        _species = LoadSpecies();
        _world = new World(_species, DataJson.World(ReadText("res://game_data/worlds/meadow_01.json")), 42);
        _devCapture = OS.GetCmdlineUserArgs().Any(a => a.StartsWith("--screenshot"));
        if (!_devCapture) LoadSave();
        _cam = new Camera2D { PositionSmoothingEnabled = true, PositionSmoothingSpeed = 6 };
        AddChild(_cam);
        _light = new CanvasModulate();
        AddChild(_light);
        _cam.MakeCurrent();
        // Glow layer: follows the camera but is NOT darkened by the night tint (CanvasModulate is per-layer).
        _glowLayer = new CanvasLayer { FollowViewportEnabled = true, Layer = 1 };
        AddChild(_glowLayer);
        var glowLayer = _glowLayer;
        _glow = new Node2D();
        _glow.Draw += DrawGlow;
        glowLayer.AddChild(_glow);
        _audio = new GameAudio();
        AddChild(_audio);
        var cfg = new ConfigFile(); cfg.Load(CfgPath);
        _audio.Enabled = (bool)cfg.GetValue("audio", "on", true);
        BuildUi();
        var want3d = _devCapture ? OS.GetCmdlineUserArgs().Contains("--3d") : (bool)cfg.GetValue("view", "3d", true);
        if (want3d) SetView3D(true);
        if (!_devCapture && !(bool)cfg.GetValue("ui", "seen_help", false)) _help.CallDeferred(Window.MethodName.PopupCentered, new Vector2I(0, 0));
        DevScreenshotMode();
    }

    // ---------- save (user:// = per-user app data; same JSON format as the web build) ----------
    void LoadSave()
    {
        if (!FileAccess.FileExists(SavePath)) return;
        var reason = Save.Apply(_world, FileAccess.GetFileAsString(SavePath));
        if (reason == null) { _loadNote = "Progress loaded"; return; }
        // Keep the unreadable file for bug reports, then start fresh.
        DirAccess.RenameAbsolute(SavePath, $"user://save.bad.{Time.GetUnixTimeFromSystem():F0}.json");
        _loadNote = $"Could not load save ({reason}) — new game";
        _world.Events.Add("Started a new game");
    }

    void WriteSave()
    {
        if (_devCapture || _resetting) return;
        using var f = FileAccess.Open(SavePath, FileAccess.ModeFlags.Write);
        f?.StoreString(Save.Serialize(_world));
    }

    public override void _Notification(int what)
    {
        // Desktop close, and mobile app going to background (Android may kill it without warning).
        if (what == NotificationWMCloseRequest || what == NotificationApplicationPaused || what == NotificationApplicationFocusOut) WriteSave();
    }

    /// <summary>Follow the player but keep the view inside world bounds (center if the world is smaller than the view).</summary>
    Vector2 ClampedCamera(Vector2 viewPx)
    {
        var b = _world.Def.Bounds;
        var half = viewPx / 2 / Ppm;
        static double Axis(double v, double min, double max, double h) => max - min <= h * 2 ? (min + max) / 2 : System.Math.Clamp(v, min + h, max - h);
        return Px(new V2(Axis(_world.Player.X, b.MinX, b.MaxX, half.X), Axis(_world.Player.Y, b.MinY, b.MaxY, half.Y)));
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
        _act.Pressed += DoAct;
        layer.AddChild(_act);
        var dbgBtn = new Button { Text = "DBG" };
        dbgBtn.SetAnchorsPreset(Control.LayoutPreset.TopRight); dbgBtn.Position = new Vector2(-70, 10);
        dbgBtn.Pressed += () => _debug = !_debug;
        layer.AddChild(dbgBtn);
        var confirm = new ConfirmationDialog { DialogText = "Erase all progress and start a new game?" };
        confirm.Confirmed += () => { _resetting = true; DirAccess.RemoveAbsolute(SavePath); GetTree().ReloadCurrentScene(); };
        layer.AddChild(confirm);
        _help = new AcceptDialog { Title = "Totally Tooned — How to play", OkButtonText = "Start exploring", DialogText =
            "Move: WASD / arrow keys, or touch-drag.\nAction button (bottom right) or E / Space: gather, plant, build when it lights up.\n" +
            "Get close to animals to discover them. Move slowly near them; they react to you.\nFollow the objective top left. Progress saves automatically.\n" +
            "Crythyn glows near species you have not found yet, and softly at night.\nDBG shows what each animal is doing. Esc opens the menu.\n3D view: right-drag to turn the camera, mouse wheel to zoom. Movement follows the camera.\nSurvive: Shift sprints (tires you), E drinks at the pond or eats berries, C lights a campfire (3 sticks) to stay warm at night. T toggles your torch (lights itself at dusk).\nTools: craft at the camp workbench (west of start). Axe chops trees for wood, pickaxe mines rocks for stone, shovel digs roots, rod/spear fish at ponds, the bow shoots at the camp target, cook fish at a fire, repair at the anvil." };
        _help.Confirmed += () => { var c = new ConfigFile(); c.Load(CfgPath); c.SetValue("ui", "seen_help", true); c.Save(CfgPath); };
        layer.AddChild(_help);
        _menu = new PanelContainer { Visible = false };
        _menu.SetAnchorsPreset(Control.LayoutPreset.Center); _menu.GrowHorizontal = _menu.GrowVertical = Control.GrowDirection.Both;
        var box = new VBoxContainer { CustomMinimumSize = new Vector2(260, 0) };
        _menu.AddChild(box);
        Button Item(string text, System.Action onPress) { var bt = new Button { Text = text, CustomMinimumSize = new Vector2(0, 44) }; bt.Pressed += onPress; box.AddChild(bt); return bt; }
        Item("Resume", () => _menu.Visible = false);
        Button sound = null!;
        string SoundText() => $"Sound: {(_audio.Enabled ? "on" : "off")}";
        sound = Item(SoundText(), () => { _audio.Enabled = !_audio.Enabled; var c = new ConfigFile(); c.Load(CfgPath); c.SetValue("audio", "on", _audio.Enabled); c.Save(CfgPath); sound.Text = SoundText(); });
        Button view = null!;
        string ViewText() => $"View: {(_view3d != null ? "3D" : "2D")}";
        view = Item(ViewText(), () => { SetView3D(_view3d == null); var c = new ConfigFile(); c.Load(CfgPath); c.SetValue("view", "3d", _view3d != null); c.Save(CfgPath); view.Text = ViewText(); });
        Item("How to play", () => { _menu.Visible = false; _help.PopupCentered(); });
        Item("Copy test report", () => { DisplayServer.ClipboardSet(Report()); _world.Events.Add("Test report copied"); });
        Item("New game", () => confirm.PopupCentered());
        box.AddChild(new Label { Text = $"Build {Build}", HorizontalAlignment = HorizontalAlignment.Center });
        layer.AddChild(_menu);
        BuildVitals(layer);
        BuildCraft(layer);
        var menuBtn = new Button { Text = "Menu" };
        menuBtn.SetAnchorsPreset(Control.LayoutPreset.TopRight); menuBtn.Position = new Vector2(-150, 10);
        menuBtn.Pressed += () => _menu.Visible = !_menu.Visible;
        layer.AddChild(menuBtn);
    }

    /// <summary>Local-only tester report (never sent anywhere; tester pastes it into the feedback form).</summary>
    string Report()
    {
        var m = _world.Metrics;
        static string Mmss(double s) => $"{(int)(s / 60)}:{(int)(s % 60):00}";
        var seen = string.Join(", ", _species.Select(s => $"{s.DisplayName}: {(m.FirstSeen.TryGetValue(s.Id, out var t) ? Mmss(t) : "not found")}"));
        var objs = string.Join(", ", _world.Def.Objectives.Select(o => $"{o.Id}: {(m.ObjectiveAt.TryGetValue(o.Id, out var t) ? Mmss(t) : "-")}"));
        var ws = DisplayServer.WindowGetSize();
        return string.Join("\n",
            $"Totally Tooned (PC) test report - build {Build} - {System.DateTime.UtcNow:O}",
            $"Device: {OS.GetName()} {OS.GetVersion()} | {RenderingServer.GetVideoAdapterName()} | {OS.GetProcessorName()}",
            $"Window: {ws.X}x{ws.Y}",
            $"Play time: {Mmss(_world.Time)} | avg fps: {(_fpsN > 0 ? (int)(_fpsSum / _fpsN) : 0)}",
            $"Species first seen (play time): {seen}",
            $"Objectives completed at: {objs}",
            $"Objective now: {_world.ObjectiveStatus()?.Text ?? "all complete"}",
            $"Restoration: {(int)(_world.RestorationProgress("degraded_patch") * 100)}% | hide built: {_world.Built.Count > 0}",
            $"Sim recoveries: {m.Recoveries}");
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
                if (k.PhysicalKeycode is Godot.Key.E or Godot.Key.Space) DoAct();
                else if (k.PhysicalKeycode is Godot.Key.Quoteleft or Godot.Key.F3) _debug = !_debug;
                else if (k.PhysicalKeycode is Godot.Key.Escape) _menu.Visible = !_menu.Visible;
                else if (k.PhysicalKeycode is Godot.Key.C) Survival.BuildCampfire(_world);
                else if (k.PhysicalKeycode is Godot.Key.T) _world.ToggleTorch();
                break;
        }
    }

    public override void _Process(double delta)
    {
        var dt = System.Math.Min(delta, 0.1);
        _acc += dt;
        var kb = KeyboardMove();
        var move = kb != V2.Zero ? kb : _stickVec;
        if (_view3d != null) move = Test3D.CameraRelative(move);
        _world.Sprint = Input.IsPhysicalKeyPressed(Godot.Key.Shift);
        while (_acc >= Fixed) { _world.Step(Fixed, move); _acc -= Fixed; }
        if ((_saveT += dt) >= AutosaveSeconds) { _saveT = 0; WriteSave(); }
        var vs = GetViewportRect().Size;
        var z = Mathf.Min(vs.X, vs.Y) / (ViewShort * Ppm);
        _cam.Zoom = new Vector2(z, z);
        _cam.Position = _watchId != null && _world.Creatures.FirstOrDefault(c => c.Id == _watchId) is { } wc ? Px(wc.Pos) : ClampedCamera(vs / z);
        var day = (float)_world.Daylight;
        _light.Color = new Color(0.35f, 0.42f, 0.75f).Lerp(Colors.White, (day - 0.25f) / 0.75f);
        UpdateUi(dt);
        UpdateVitals();
        if (_craft.Visible && !Crafting.AtWorkbench(_world)) _craft.Visible = false;
        _tools.Text = _world.Tools.Count == 0 ? "" : "Tools\n" + string.Join("\n", _world.Tools.Select(kv => $"{kv.Key} {(int)kv.Value}%"));
        _audio.Tick(dt, _world.Daylight, _world.PlayerVel.Length);
        _fpsSum += Engine.GetFramesPerSecond(); _fpsN++;
        QueueRedraw();
        _glow.QueueRedraw();
    }

    void UpdateUi(double dt)
    {
        if (_toastT > 0 && (_toastT -= dt) <= 0) _toast.Text = "";
        foreach (var e in _world.Events)
            for (int i = 0; i < StoryOnce.Length; i++) if (!_said.Contains(i) && StoryOnce[i].F(e) && !_storyQ.Contains(StoryOnce[i].Line)) { _said.Add(i); _storyQ.Add(StoryOnce[i].Line); }
        var isDay = _world.Daylight >= 0.4;
        if (_wasDay && !isDay) _storyQ.Add("Crythyn: The night creatures are waking. Stay close to me.");
        _wasDay = isDay;
        if (_toastT <= 0 && _world.Events.Count == 0 && _storyQ.Count > 0) { _toast.Text = _storyQ[0]; _storyQ.RemoveAt(0); _toastT = 4; }
        if (_toastT <= 0 && _world.Events.Count > 0)
        {
            var ev = _world.Events[0]; _world.Events.RemoveAt(0);
            _toast.Text = ev; _toastT = 1.5;
            if (GameAudio.ForEvent(ev) is { } sfx) _audio.Play(sfx);
            if (ev.StartsWith("Objective") || ev.StartsWith("All objectives") || ev.Contains("restored") || ev.Contains("built")) WriteSave();
        }
        var action = _world.AvailableAction();
        _act.Text = action?.Label.Replace(" ", "\n") ?? "";
        _act.Disabled = action is not { Enabled: true };
        var bag = _world.Inventory.Where(kv => kv.Value > 0).Select(kv => $"{kv.Key}: {kv.Value}").ToList();
        var zone = _world.Env.ZoneAt(_world.Player);
        var zoneName = ZoneNames.GetValueOrDefault(zone?.Type ?? _world.Def.BaseZone, "Meadow");
        if (zone?.Restoration != null) { var p = _world.RestorationProgress(zone.Id); zoneName = p >= 1 ? "Restored meadow" : p > 0 ? "Recovering ground" : zoneName; }
        if (_world.Hidden) zoneName = "In the hide — wildlife can barely see you";
        var obj = _world.ObjectiveStatus();
        var objText = obj is { } o ? $"{o.Index + 1}/{o.Total} · {o.Text}" : "Habitat restored — free play";
        var h = _world.Hour;
        var clock = $"Day {_world.Day} {(int)h:00}:{(int)(h % 1 * 60):00}";
        _hud.Text = $"{objText}\n{clock} · {zoneName} · Species {_world.SeenSpecies.Count}/{_species.Count} · {(bag.Count > 0 ? string.Join(", ", bag) : "Bag empty")}";
        var fps = Engine.GetFramesPerSecond();
        _dbg.Text = _debug
            ? $"{fps} fps · {_loadNote}\n" + string.Join("\n", _world.Creatures.Select(c => $"{c.Id,-12} {c.State,-12} H{c.Needs.Hunger * 100,3:F0} T{c.Needs.Thirst * 100,3:F0} F{c.Needs.Fatigue * 100,3:F0} {c.Tier}"))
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
        if (_view3d != null) return;
        var d = _world.Def; var b = d.Bounds;
        DrawRect(new Rect2(Px(new V2(b.MinX, b.MaxY)), new Vector2((float)(b.MaxX - b.MinX), (float)(b.MaxY - b.MinY)) * Ppm), Col[d.BaseZone]);
        // Grazed grass (drawn under zones so it only shows on open meadow): soft worn patches that fade as they regrow.
        var cell = (float)_world.Food.Cfg.GrassCell;
        foreach (var kv in _world.Food.Grass)
        {
            var a = (float)(1 - kv.Value) * 0.6f;
            var c = Px(new V2((kv.Key.X + 0.5) * cell, (kv.Key.Y + 0.5) * cell));
            DrawCircle(c, cell * 0.62f * Ppm, new Color(0.74f, 0.66f, 0.34f, a * 0.6f));
            DrawCircle(c, cell * 0.4f * Ppm, new Color(0.74f, 0.66f, 0.34f, a));
        }
        foreach (var zn in d.Zones)
        {
            if (zn.Type == "water") DrawCircle(Px(zn.Shape.Center), ((float)zn.Shape.R + 0.4f) * Ppm, new Color("8cc4e8"));
            // Restorable zones shift from damaged brown toward meadow green with progress.
            var col = zn.Restoration != null ? Col[zn.Type].Lerp(new Color("7cbf5a"), (float)_world.RestorationProgress(zn.Id)) : Col[zn.Type];
            DrawShape(zn.Shape, col);
            if (zn.Restoration == null) continue;
            var prog = _world.RestorationProgress(zn.Id);
            for (int k = 0; k < 14; k++)
            {
                if ((double)k / 14 < prog) continue; // dead stubs clear as it recovers
                var a = k * 2.4; var rr = zn.Shape.R * 0.85 * ((k * 37 % 10) / 10.0);
                var sp = Px(zn.Shape.Center + new V2(System.Math.Cos(a) * rr, System.Math.Sin(a) * rr));
                DrawLine(sp, sp + new Vector2(5, -12), new Color("5a4a30"), 2);
            }
            foreach (var pl in _world.Plantings.GetValueOrDefault(zn.Id) ?? new())
            {
                var g = (float)(0.25 + 0.75 * _world.GrowthOf(zn, pl));
                var c = Px(pl.Pos);
                for (int k = 0; k < 5; k++) DrawCircle(c + new Vector2(Mathf.Cos(k * 1.26f), Mathf.Sin(k * 1.26f)) * 0.3f * Ppm * g, 0.16f * Ppm * g, new Color("3f9a3a"));
                DrawCircle(c, 0.12f * Ppm * g, new Color("9be36b"));
            }
        }
        foreach (var s in d.BuildSites)
        {
            var c = Px(s.Pos);
            if (!_world.Built.Contains(s.Id))
            {
                for (int k = 0; k < 12; k++) DrawArc(c, 1.3f * Ppm, k * Mathf.Tau / 12, k * Mathf.Tau / 12 + 0.3f, 4, new Color("f5e6b8"), 3);
                DrawLine(c + new Vector2(0, -10), c + new Vector2(0, 10), new Color("7a5a30"), 4);
            }
            else
            {
                DrawRect(new Rect2(c - new Vector2(1.3f, 1.3f) * Ppm, new Vector2(2.6f, 2.6f) * Ppm), new Color("6b4a2b"));
                var roof = new Color("4e6b2e") { A = _world.Hidden ? 0.35f : 1f };
                DrawRect(new Rect2(c - new Vector2(1.4f, 1.4f) * Ppm, new Vector2(2.8f, 2.8f) * Ppm), roof);
                DrawRect(new Rect2(c + new Vector2(-0.8f, -1.4f) * Ppm, new Vector2(1.6f, 0.18f) * Ppm), new Color("1f1a12"));
            }
        }
        int i = 0;
        foreach (var o in d.Objects)
        {
            var p = Px(o.Pos); var r = (float)o.R * Ppm;
            var stock = (float)_world.Food.ObjectStock(i);
            switch (o.Type)
            {
                case "tree": DrawCircle(p, r, Col["tree"]); break;
                case "landmark_oak": DrawCircle(p, r + 0.25f * Ppm, Col["oak_ring"]); DrawCircle(p, r, Col["oak"]); break;
                case "rock": DrawCircle(p, r, Col["rock"]); break;
                case "chest": DrawRect(new Rect2(p - new Vector2(r * 0.8f, r * 0.55f), new Vector2(r * 1.6f, r * 1.1f)), new Color("8a5a2b")); DrawRect(new Rect2(p - new Vector2(r * 0.8f, r * 0.1f), new Vector2(r * 1.6f, r * 0.2f)), new Color("d9b440")); break;
                case "ore": DrawCircle(p, r, new Color("4a3030")); DrawCircle(p, r * 0.45f, new Color("ff5a1f")); break;
                case "bush": DrawCircle(p, r, Col["bush"].Lerp(new Color("8a7a40"), 1 - stock)); break;
                case "log": DrawLine(p - new Vector2(r, -r * 0.5f), p + new Vector2(r, -r * 0.5f), Col["log"], r * 0.6f); break;
                case "flowers":
                    // Eaten flower patches show fewer blooms.
                    for (int k = 0; k < Mathf.CeilToInt(6 * stock); k++) { var a = k * 1.05f + i; DrawCircle(p + new Vector2(Mathf.Cos(a), Mathf.Sin(a)) * r * 0.6f, 0.12f * Ppm, FlowerCols[k % 4]); }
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
            // Facing from movement (kept when still).
            var f = _facing.TryGetValue(c.Id, out var fv) ? fv : (c.Pos, new V2(0, 1));
            var mv = c.Pos - f.Item1;
            if (mv.Length > 1e-3) f.Item2 = mv / mv.Length;
            _facing[c.Id] = (c.Pos, f.Item2);
            var idx = _world.Creatures.IndexOf(c);
            var key = c.Flies ? $"butterfly_{ButterflyVariants[idx % ButterflyVariants.Length]}" : c.Species.Id;
            var tex = Sprite(key);
            if (tex != null && SpriteSize.TryGetValue(c.Species.Id, out var size))
            {
                // Flyers flap: squeeze sprite width (fast in flight, slow when feeding/resting).
                var still = c.State is "feed" or "rest";
                var flap = c.Flies ? 0.35f + 0.65f * Mathf.Abs(Mathf.Sin((float)Time.GetTicksMsec() / 1000f * (still ? 3f : 18f) + idx * 1.7f)) : 1f;
                // Sprite nose points up (screen −y); rotate to sim heading (x, −y on screen).
                var (sc, sw) = c.Flies ? (1f, 0f) : Step(mv.Length * 30, idx * 1.3f); // mv is per-frame-ish displacement
                DrawSetTransform(p, Mathf.Atan2((float)f.Item2.X, (float)f.Item2.Y) + sw, new Vector2(flap * sc, sc));
                var s = size * Ppm;
                DrawTextureRect(tex, new Rect2(-s / 2, -s / 2, s, s), false);
                DrawSetTransform(Vector2.Zero, 0, Vector2.One);
            }
            else DrawCircle(p, r * Ppm, col);
        }
        // Crythyn: cyan halo that pulses brighter/larger when an undiscovered species is near.
        var cp = Px(_world.CompanionPos);
        var cf = _facing.TryGetValue("__crythyn", out var cfv) ? cfv : (_world.CompanionPos, new V2(0, 1));
        var cmv = _world.CompanionPos - cf.Item1;
        if (cmv.Length > 1e-3) cf.Item2 = cmv / cmv.Length;
        _facing["__crythyn"] = (_world.CompanionPos, cf.Item2);
        var glow = (float)_world.CompanionVisualGlow;
        var pulse = 0.5f + 0.5f * Mathf.Sin((float)Time.GetTicksMsec() / 1000f * (2f + glow * 6f));
        DrawCircle(cp, 0.55f * Ppm, new Color(0.4f, 0.85f, 1f, 0.12f)); // faint base ring; bright glow is on the untinted glow layer
        var ctex = Sprite("crythyn");
        if (ctex != null)
        {
            var (csc, csw) = Step(cmv.Length * 30, 2.1f);
            DrawSetTransform(cp, Mathf.Atan2((float)cf.Item2.X, (float)cf.Item2.Y) + csw, new Vector2(csc, csc));
            var cs = 0.9f * Ppm;
            DrawTextureRect(ctex, new Rect2(-cs / 2, -cs / 2, cs, cs), false);
            DrawSetTransform(Vector2.Zero, 0, Vector2.One);
        }
        // Player: blue ring (always readable) + character sprite turned to heading.
        foreach (var f in _world.Campfires)
        {
            var lit = Survival.FireLit(_world, f); var fp = Px(f.Pos);
            if (lit) DrawCircle(fp, (float)Survival.FireRange * Ppm, new Color(1f, 0.6f, 0.2f, 0.08f));
            DrawCircle(fp, 0.45f * Ppm, lit ? new Color("ff8a2a") : new Color("5a4a3a")); DrawCircle(fp, 0.2f * Ppm, lit ? new Color("ffe066") : new Color("3a3a3a"));
        }
        var pp = Px(_world.Player);
        var pf = _facing.TryGetValue("__player", out var pfv) ? pfv : (_world.Player, new V2(0, 1));
        var pmv = _world.Player - pf.Item1;
        if (pmv.Length > 1e-3) pf.Item2 = pmv / pmv.Length;
        _facing["__player"] = (_world.Player, pf.Item2);
        var ring = _world.Hidden ? new Color("7fa0d8") : Col["player"];
        var ptex = Sprite("player");
        if (ptex != null)
        {
            DrawArc(pp, 0.55f * Ppm, 0, Mathf.Tau, 32, ring, 4);
            var (psc, psw) = Step(_world.PlayerVel.Length, 0);
            DrawSetTransform(pp, Mathf.Atan2((float)pf.Item2.X, (float)pf.Item2.Y) + psw, new Vector2(psc, psc));
            var ps = 1.0f * Ppm;
            DrawTextureRect(ptex, new Rect2(-ps / 2, -ps / 2, ps, ps), false, _world.Hidden ? new Color(1, 1, 1, 0.6f) : Colors.White);
            DrawSetTransform(Vector2.Zero, 0, Vector2.One);
        }
        else DrawCircle(pp, 0.45f * Ppm, ring);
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
        if (args.TryGetValue("watch", out var watch)) { _watchId = watch; _world.Player = new V2(-28, 18); }
        if (args.ContainsKey("demo"))
        {
            // Scripted state for visual verification: half-grown restoration + built hide + grazing marks.
            for (int gx = -1; gx <= 2; gx++) _world.Food.Deplete(_world.Food.GrassKey(new V2(gx * 4 + 1, -9)), 0.3 + 0.2 * (gx + 1));
            _world.Food.Deplete("o:" + _world.Def.Objects.FindIndex(o => o.Type == "flowers"), 0.7);
            var deg = _world.Def.Zones.First(z => z.Restoration != null);
            _world.Inventory["seeds"] = 4;
            for (int k = 0; k < 4; k++) { _world.Player = deg.Shape.Center + new V2(System.Math.Cos(k * 1.57), System.Math.Sin(k * 1.57)) * 2.5; _world.Step(Fixed, V2.Zero); _world.Act(); }
            _world.Built.Add(_world.Def.BuildSites[0].Id);
            _world.Player = _world.Def.BuildSites[0].Pos;
        }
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
