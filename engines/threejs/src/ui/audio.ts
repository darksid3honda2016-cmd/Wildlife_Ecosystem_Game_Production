// Web Audio: one-shot SFX, footsteps, and day/night ambience crossfade. Starts on first user gesture (iOS rule).
import ambientDay from '../../../../assets_export/audio/ambient_day.wav?url';
import ambientNight from '../../../../assets_export/audio/ambient_night.wav?url';
import step from '../../../../assets_export/audio/step.wav?url';
import gather from '../../../../assets_export/audio/gather.wav?url';
import plant from '../../../../assets_export/audio/plant.wav?url';
import discover from '../../../../assets_export/audio/discover.wav?url';
import objective from '../../../../assets_export/audio/objective.wav?url';
import build from '../../../../assets_export/audio/build.wav?url';
import crythyn from '../../../../assets_export/audio/crythyn.wav?url';
import restored from '../../../../assets_export/audio/restored.wav?url';

const URLS = { ambientDay, ambientNight, step, gather, plant, discover, objective, build, crythyn, restored };
export type Sfx = Exclude<keyof typeof URLS, 'ambientDay' | 'ambientNight'>;

/** Sim event text → sound. */
export function sfxForEvent(e: string): Sfx | null {
  if (e.startsWith('+1')) return 'gather';
  if (e.startsWith('Planted') || e.startsWith('All planted')) return 'plant';
  if (e.startsWith('Discovered')) return 'discover';
  if (e.includes('senses')) return 'crythyn';
  if (e.includes('restored')) return 'restored';
  if (e.includes('built')) return 'build';
  if (e.startsWith('Objective') || e.startsWith('All objectives')) return 'objective';
  return null;
}

export function createAudio(isEnabled: () => boolean) {
  let ctx: AudioContext | null = null;
  const buffers = new Map<string, AudioBuffer>();
  let dayGain: GainNode | null = null, nightGain: GainNode | null = null, master: GainNode | null = null;
  let stepT = 0;

  async function start() {
    if (ctx) return;
    try { ctx = new AudioContext(); } catch { return; }
    master = ctx.createGain(); master.connect(ctx.destination);
    await Promise.all(Object.entries(URLS).map(async ([k, u]) => {
      try { buffers.set(k, await ctx!.decodeAudioData(await (await fetch(u)).arrayBuffer())); } catch { /* missing sound: stay silent */ }
    }));
    const loop = (k: string, g: GainNode) => {
      const b = buffers.get(k); if (!b) return;
      const s = ctx!.createBufferSource(); s.buffer = b; s.loop = true; s.connect(g); s.start();
    };
    dayGain = ctx.createGain(); nightGain = ctx.createGain(); dayGain.connect(master); nightGain.connect(master);
    loop('ambientDay', dayGain); loop('ambientNight', nightGain);
  }
  const unlock = () => { start(); ctx?.resume(); };
  addEventListener('pointerdown', unlock); addEventListener('keydown', unlock);

  function play(k: Sfx, vol = 0.8) {
    if (!ctx || !master || !isEnabled()) return;
    const b = buffers.get(k); if (!b) return;
    const s = ctx.createBufferSource(); s.buffer = b;
    const g = ctx.createGain(); g.gain.value = vol; s.connect(g); g.connect(master); s.start();
  }

  return {
    play,
    /** Per frame: ambience mix by daylight (0.25 night … 1 day), footsteps by player speed, mute. */
    update(dt: number, daylight: number, playerSpeed: number) {
      if (!ctx || !master || !dayGain || !nightGain) return;
      master.gain.value = isEnabled() ? 1 : 0;
      const d = (daylight - 0.25) / 0.75;
      dayGain.gain.value = 0.35 * d; nightGain.gain.value = 0.35 * (1 - d);
      if (false && playerSpeed > 0.5) { // footsteps disabled (user choice)
        stepT -= dt;
        if (stepT <= 0) { play('step', 0.25); stepT = playerSpeed > 3.2 ? 0.28 : 0.4; }
      } else stepT = 0;
    },
  };
}
