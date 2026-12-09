import { SPECIES, WORLDS } from './sim/data';
import { createWorld, stepWorld, interact, nearbyResource } from './sim/world';
import { createInput } from './input/input';
import { createView } from './render/view';

const $ = (id: string) => document.getElementById(id)!;
const world = createWorld(SPECIES, WORLDS.meadow_01, 42);
const input = createInput($('act'), $('stick'), $('knob'));
const view = createView(world);
const FIXED = 1 / 30; // fixed sim step; render runs per frame
let acc = 0, last = performance.now(), fpsT = 0, frames = 0, fps = 0, toastT = 0;

const ZONE_NAMES: Record<string, string> = { meadow: 'Meadow', forest: 'Forest', water: 'Pond', path: 'Path', degraded: 'Damaged ground' };
const GOALS: [string, string][] = [['pond', 'Find the pond'], ['landmark_oak', 'Find the old oak'], ['degraded_patch', 'Find the damaged ground']];

let debugOn = false;
const pct = (v: number) => String(Math.round(v * 100)).padStart(3);
function toggleDebug() { debugOn = !debugOn; view.setDebug(debugOn); $('dbgbtn').classList.toggle('on', debugOn); }
$('dbgbtn').addEventListener('pointerdown', e => { e.stopPropagation(); toggleDebug(); });
addEventListener('keydown', e => { if (e.code === 'Backquote' || e.code === 'F3') { e.preventDefault(); toggleDebug(); } });

function toast(text: string) { const t = $('toast'); t.textContent = text; t.classList.add('show'); toastT = 1.4; }

function doInteract() {
  const r = interact(world);
  if (r) toast(`+1 ${r.kind}`);
}

function hud() {
  const near = nearbyResource(world);
  const act = $('act');
  act.classList.toggle('on', !!near);
  act.textContent = near ? `Gather ${near.kind}` : 'Gather';
  const zone = world.env.zoneAt(world.player);
  $('zone').textContent = zone ? ZONE_NAMES[zone.type] : ZONE_NAMES[world.def.baseZone];
  const open = GOALS.filter(([id]) => !world.discovered.includes(id));
  const berries = world.inventory.berries ?? 0;
  $('obj').textContent = open.length ? `${open[0][1]} (${GOALS.length - open.length}/${GOALS.length})`
    : berries < 3 ? `Gather berries (${berries}/3)` : 'Habitat explored!';
  $('inv').textContent = Object.entries(world.inventory).map(([k, v]) => `${k}: ${v}`).join(' · ') || 'Bag empty';
  $('debug').textContent = debugOn
    ? `${fps} fps | tier: full\nhabitat here: ` + SPECIES.map(s => `${s.id.slice(0, 4)} ${world.env.suitability(s.habitatPreference, world.player).toFixed(2)}`).join(' ')
      + `\n` + world.creatures.map(c =>
      `${c.id.padEnd(8)} ${c.state.padEnd(10)} H${pct(c.needs.hunger)} T${pct(c.needs.thirst)} F${pct(c.needs.fatigue)}`).join('\n')
    : `${fps} fps`;
  return near;
}

function frame(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  acc += dt;
  const move = input.move();
  while (acc >= FIXED) { stepWorld(world, FIXED, move); acc -= FIXED; }
  if (input.consumeInteract()) doInteract();
  if (toastT > 0 && (toastT -= dt) <= 0) $('toast').classList.remove('show');
  frames++; fpsT += dt;
  if (fpsT >= 0.5) { fps = Math.round(frames / fpsT); frames = 0; fpsT = 0; }
  const near = hud();
  view.render(dt, near?.id ?? null);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Dev-only debug hook: deterministic stepping for automated checks.
if (import.meta.env.DEV) {
  (window as any).__game = {
    world, view, toggleDebug,
    step(seconds: number, move = { x: 0, y: 0 }) {
      for (let t = 0; t < seconds; t += FIXED) stepWorld(world, FIXED, move);
      view.render(1, hud()?.id ?? null);
    },
    interact: () => { doInteract(); return hud(); },
  };
}
