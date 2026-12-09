"""Generate the game's free placeholder sound set (original, synthesized — no licences needed),
then copy any user files from assets_source/audio/custom/ over them.
Usage: python tools/gen_audio.py   → assets_export/audio/*.wav"""
import numpy as np, wave, pathlib, shutil
ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = ROOT / "assets_export/audio"; CUSTOM = ROOT / "assets_source/audio/custom"
SR = 22050
rng = np.random.default_rng(7)

def write(name, x):
    x = np.clip(x / (np.max(np.abs(x)) + 1e-9) * 0.85, -1, 1)
    with wave.open(str(OUT / f"{name}.wav"), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((x * 32767).astype(np.int16).tobytes())

t = lambda s: np.arange(int(SR * s)) / SR
env = lambda n, a, r: np.minimum(np.linspace(0, 1, n) / max(a, 1e-6), 1) * np.exp(-np.linspace(0, 1, n) / max(r, 1e-6))
def lowpass(x, k): return np.convolve(x, np.ones(k) / k, mode="same")
def loop_fade(x, f=0.5):  # crossfade end into start so the loop is seamless
    n = int(SR * f); x = x.copy(); x[:n] = x[:n] * np.linspace(0, 1, n) + x[-n:] * np.linspace(1, 0, n); return x[:-n]

def tone(freq, dur, decay=0.3, harm=(1, 0.3, 0.1)):
    tt = t(dur); y = sum(a * np.sin(2 * np.pi * freq * (i + 1) * tt) for i, a in enumerate(harm))
    return y * env(len(tt), 0.01, decay)

def chirp(f0, f1, dur):
    tt = t(dur); f = np.linspace(f0, f1, len(tt)); return np.sin(2 * np.pi * np.cumsum(f) / SR) * env(len(tt), 0.05, 0.4)

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    # Day ambience: soft wind (filtered noise, slow swell) + scattered bird chirps. 12 s loop.
    n = int(SR * 12.5); wind = lowpass(rng.standard_normal(n), 60) * (0.6 + 0.4 * np.sin(2 * np.pi * np.arange(n) / SR / 6))
    birds = np.zeros(n)
    for _ in range(9):
        s = rng.integers(0, n - SR); f = rng.uniform(2200, 3600)
        for k in range(rng.integers(2, 5)):
            c = chirp(f, f * rng.uniform(1.1, 1.4), 0.09); o = s + k * int(SR * 0.13); birds[o:o + len(c)] += c * 0.5
    write("ambient_day", loop_fade(birds))  # wind noise removed (sounded like a jet/torch)
    # Night ambience: crickets (pulsed high tones) + low wind. 12 s loop.
    tt = np.arange(n) / SR
    crick = np.sin(2 * np.pi * 4300 * tt) * (np.sin(2 * np.pi * 28 * tt) > 0.3) * (np.sin(2 * np.pi * 0.7 * tt) > -0.2)
    crick2 = np.sin(2 * np.pi * 3900 * tt) * (np.sin(2 * np.pi * 24 * tt + 1) > 0.4) * (np.sin(2 * np.pi * 0.5 * tt + 2) > 0)
    write("ambient_night", loop_fade(crick * 0.25 + crick2 * 0.2))  # no wind
    # Footstep: soft grass rustle (high-passed noise, slow attack, no low thump).
    s = t(0.16); n = rng.standard_normal(len(s)); n = n - lowpass(n, 6)
    write("step", lowpass(n, 2) * env(len(s), 0.03, 0.13) * 0.35)
    # Gather: bright pluck.
    write("gather", tone(880, 0.25, 0.2) + tone(1320, 0.25, 0.15) * 0.5)
    # Plant: soft dig + rising sparkle.
    d = t(0.35); dig = lowpass(rng.standard_normal(len(d)), 20) * env(len(d), 0.01, 0.2)
    write("plant", np.concatenate([dig, chirp(600, 1200, 0.25) * 0.5]))
    # Discover: 3-note rising chime (C E G).
    write("discover", np.concatenate([tone(f, 0.22, 0.35, (1, 0.4, 0.15)) for f in (523, 659, 784)]))
    # Objective: 4-note fanfare.
    write("objective", np.concatenate([tone(f, 0.18, 0.3) for f in (523, 659, 784)] + [tone(1047, 0.6, 0.5)]))
    # Build: two wooden knocks.
    k = lowpass(rng.standard_normal(int(SR * 0.08)), 4) * env(int(SR * 0.08), 0.002, 0.08)
    write("build", np.concatenate([k, np.zeros(int(SR * 0.12)), k, np.zeros(int(SR * 0.1))]))
    # Crythyn: shimmering crystal bell.
    b = t(1.2); write("crythyn", sum(np.sin(2 * np.pi * f * b) * np.exp(-b * d_) for f, d_ in ((1568, 2.5), (2349, 3.5), (3136, 5))) * env(len(b), 0.01, 1.0))
    # Restored: warm major chord swell.
    c = t(1.6); write("restored", sum(np.sin(2 * np.pi * f * c) for f in (262, 330, 392, 523)) * env(len(c), 0.3, 0.8))
    # User overrides.
    n_custom = 0
    for f in CUSTOM.glob("*.wav"):
        shutil.copy(f, OUT / f.name); n_custom += 1
    print(f"generated {len(list(OUT.glob('*.wav')))} sounds; {n_custom} custom override(s)")

if __name__ == "__main__":
    main()
