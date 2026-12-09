// Event SFX, footsteps, day/night ambience crossfade. WAVs synced from assets_export/audio (custom overrides applied by tools/gen_audio.py).
using System.Collections.Generic;
using Godot;

namespace Wildlife;

public partial class GameAudio : Node
{
    public bool Enabled = true;
    readonly Dictionary<string, AudioStream> _s = new();
    AudioStreamPlayer _day = null!, _night = null!;
    readonly List<AudioStreamPlayer> _pool = new();
    double _stepT;

    public override void _Ready()
    {
        foreach (var n in new[] { "ambient_day", "ambient_night", "step", "gather", "plant", "discover", "objective", "build", "crythyn", "restored" })
        {
            var p = $"res://game_data/audio/{n}.wav";
            if (ResourceLoader.Exists(p)) _s[n] = GD.Load<AudioStream>(p);
        }
        _day = Loop("ambient_day"); _night = Loop("ambient_night");
        for (int i = 0; i < 6; i++) { var a = new AudioStreamPlayer(); AddChild(a); _pool.Add(a); }
    }

    AudioStreamPlayer Loop(string n)
    {
        var a = new AudioStreamPlayer();
        if (_s.TryGetValue(n, out var st) && st is AudioStreamWav w) { w = (AudioStreamWav)w.Duplicate(); w.LoopMode = AudioStreamWav.LoopModeEnum.Forward; w.LoopEnd = (int)(w.GetLength() * w.MixRate); a.Stream = w; }
        AddChild(a); if (a.Stream != null) a.Play();
        return a;
    }

    public static string? ForEvent(string e) =>
        e.StartsWith("+1") ? "gather" :
        e.StartsWith("Planted") || e.StartsWith("All planted") ? "plant" :
        e.StartsWith("Discovered") ? "discover" :
        e.Contains("senses") ? "crythyn" :
        e.Contains("restored") ? "restored" :
        e.Contains("built") ? "build" :
        e.StartsWith("Objective") || e.StartsWith("All objectives") ? "objective" : null;

    public void Play(string n, float vol = 0.8f)
    {
        if (!Enabled || !_s.TryGetValue(n, out var st)) return;
        foreach (var a in _pool) if (!a.Playing) { a.Stream = st; a.VolumeDb = Mathf.LinearToDb(vol); a.Play(); return; }
    }

    public void Tick(double dt, double daylight, double playerSpeed)
    {
        var d = Mathf.Clamp((float)(daylight - 0.25) / 0.75f, 0, 1);
        var m = Enabled ? 0.35f : 0f;
        _day.VolumeDb = Mathf.LinearToDb(m * d + 1e-4f); _night.VolumeDb = Mathf.LinearToDb(m * (1 - d) + 1e-4f);
        if (false && playerSpeed > 0.5) { // footsteps disabled (user choice) if ((_stepT -= dt) <= 0) { Play("step", 0.35f); _stepT = playerSpeed > 3.2 ? 0.28 : 0.4; } }
        else _stepT = 0;
    }
}
