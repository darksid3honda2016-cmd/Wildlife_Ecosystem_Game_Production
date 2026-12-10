import { SPECIES, WORLDS } from './sim/data';
import { createWorld, stepWorld, act, availableAction, objectiveStatus, restorationProgress, hourOf, dayOf, daylight } from './sim/world';
import { createInput } from './input/input';
import { createView } from './render/view';
import { createView3D, cameraRelative } from './render/view3d';
import { serialize, applySave } from './sim/save';
import { storage } from './ui/storage';
import { createAudio, sfxForEvent } from './ui/audio';
import { RECIPES, craft, canCraft, atWorkbench, buildCampfire, toggleTorch, S } from './sim/survival';
import { createStory } from './ui/story';
const story = createStory();

const BUILD = '0.10.3-smooth-rig';
const $ = (id: string) => document.getElementById(id)!;

// ---------- Error overlay (installed first so boot failures are visible) ----------
const errors: string[] = [];
function showError(msg: string) {
  errors.push(msg);
  try { save(); } catch { /* best effort */ }
  $('errtext').textContent = `${BUILD}\n${navigator.userAgent}\n\n${errors.join('\n\n')}`;
  $('err').classList.add('show');
}
addEventListener('error', e => showError(`${e.message}\n${e.error?.stack ?? `${e.filename}:${e.lineno}`}`));
addEventListener('unhandledrejection', e => showError(`Unhandled: ${String(e.reason?.stack ?? e.reason)}`));

// ---------- World + save ----------
const world = createWorld(SPECIES, WORLDS.meadow_01, 42);
let loadNote = 'New game';
{
  const s = storage.readSave();
  if (s && 'error' in s) { storage.quarantine(); loadNote = 'Previous save was unreadable — started a new game'; world.events.push(loadNote); }
  else if (s) {
    const r = applySave(world, s.raw);
    if (r.ok) loadNote = 'Progress loaded';
    else { storage.quarantine(); loadNote = `Could not load save (${r.reason}) — started a new game`; world.events.push('Started a new game'); }
  }
}
// Set during "New game" so the unload/hide handlers can't write the old world back before the reload.
let resetting = false;
function save() { if (!resetting) storage.writeSave(serialize(world)); }
const input = createInput($('act'), $('stick'), $('knob'));
const VIEW_KEY = 'wildlife.stage1.view';
const use3d = (() => { try { return localStorage.getItem(VIEW_KEY) !== '2d'; } catch { return true; } })();
const view = use3d ? createView3D(world) : createView(world);
const FIXED = 1 / 30; // fixed sim step; render runs per frame
let acc = 0, last = performance.now(), fpsT = 0, frames = 0, fps = 0, toastT = 0;
let paused = false, saveT = 0, simMs = 0, renderMs = 0, fpsSum = 0, fpsN = 0;
const AUTOSAVE_SECONDS = 10;
const SOUND_KEY = 'wildlife.stage1.sound';
let soundOn = (() => { try { return localStorage.getItem(SOUND_KEY) !== 'off'; } catch { return true; } })();
const audio = createAudio(() => soundOn);

const ZONE_NAMES: Record<string, string> = { meadow: 'Meadow', forest: 'Forest', water: 'Pond', path: 'Path', degraded: 'Damaged ground' };

let debugOn = false;
const pct = (v: number) => String(Math.round(v * 100)).padStart(3);
function toggleDebug() { debugOn = !debugOn; view.setDebug(debugOn); $('dbgbtn').classList.toggle('on', debugOn); }
$('dbgbtn').addEventListener('pointerdown', e => { e.stopPropagation(); toggleDebug(); });
addEventListener('keydown', e => { if (e.code === 'Backquote' || e.code === 'F3') { e.preventDefault(); toggleDebug(); } });

// Toast queue: sim events shown one after another.
const toasts: string[] = [];
function pumpToasts(dt: number) {
  const ev = world.events.splice(0);
  for (const e of ev) { const s = sfxForEvent(e); if (s) audio.play(s); }
  if (ev.some(e => e.startsWith('Objective') || e.startsWith('All objectives') || e.includes('restored') || e.includes('built'))) save();
  toasts.push(...ev, ...story.lines(ev));
  const nl = story.night(daylight(world)); if (nl) toasts.push(nl);
  if (toastT > 0 && (toastT -= dt) > 0) return;
  const t = $('toast');
  if (toasts.length) { t.textContent = toasts.shift()!; t.classList.add('show'); toastT = t.textContent.startsWith('Crythyn:') ? 4 : 1.5; }
  else t.classList.remove('show');
}

function doInteract() {
  if ($('craft').classList.contains('show')) { overlay('craft', false); return; }
  if (act(world)?.type === 'craft_menu') { refreshCraft(); overlay('craft', true); }
}
function refreshCraft() {
  const list = $('craftlist'); list.innerHTML = '';
  for (const r of RECIPES) {
    const owned = r.tool in world.tools;
    const b = document.createElement('button');
    b.textContent = owned ? `${r.label} — owned` : `${r.label}: ` + Object.entries(r.cost).map(([k, v]) => `${v} ${k} (${world.inventory[k] ?? 0})`).join(', ');
    b.disabled = !canCraft(world, r);
    b.addEventListener('click', () => { craft(world, r.tool); refreshCraft(); });
    list.appendChild(b);
  }
}
const VIT: [string, keyof typeof world.vitals, string][] = [['Health', 'health', '#e0443e'], ['Hunger', 'hunger', '#e8a33a'], ['Thirst', 'thirst', '#3a9be8'], ['Energy', 'energy', '#7bd14a'], ['Warmth', 'temp', '#f2d64b']];
$('vitals').innerHTML = VIT.map(([n, k]) => `<div class="r"><span>${n}</span><div class="b"><div class="f" id="v_${k}"></div></div></div>`).join('');
function vitalsUi() {
  for (const [, k, c] of VIT) {
    const el = $(`v_${k}`), v = world.vitals[k];
    el.style.width = `${v}%`;
    el.style.background = k === 'temp' ? (v < S.coldBelow ? '#5aa0ff' : v > S.hotAbove ? '#ff4a2a' : c) : c;
  }
  $('tools').textContent = Object.entries(world.tools).map(([k, v]) => `${k} ${Math.round(v)}%`).join('\n');
  if ($('craft').classList.contains('show') && !atWorkbench(world)) overlay('craft', false);
}

function hud() {
  const action = availableAction(world);
  const btn = $('act');
  btn.classList.toggle('on', !!action?.enabled);
  btn.textContent = action?.label ?? '';
  const zone = world.env.zoneAt(world.player);
  let zoneName = zone ? ZONE_NAMES[zone.type] : ZONE_NAMES[world.def.baseZone];
  if (zone?.restoration) { const p = restorationProgress(world, zone.id); zoneName = p >= 1 ? 'Restored meadow' : p > 0 ? 'Recovering ground' : zoneName; }
  if (world.hidden) zoneName = 'In the hide — wildlife can barely see you';
  const h = hourOf(world);
  $('zone').textContent = `Day ${dayOf(world)} ${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')} · ${zoneName}`;
  const obj = objectiveStatus(world);
  $('obj').textContent = obj ? `${obj.index + 1}/${obj.total} · ${obj.text}` : 'Habitat restored — free play';
  const bag = Object.entries(world.inventory).filter(([, v]) => v > 0).map(([k, v]) => `${k}: ${v}`).join(' · ') || 'Bag empty';
  $('inv').textContent = `${bag} | Species ${world.seenSpecies.length}/${SPECIES.length}`;
  $('debug').textContent = debugOn
    ? `${fps} fps | sim ${simMs.toFixed(2)} ms | render ${renderMs.toFixed(2)} ms | ${BUILD}\nhabitat here: ` + SPECIES.map(s => `${s.id.slice(0, 4)} ${world.env.suitability(s.habitatPreference, world.player).toFixed(2)}`).join(' ')
      + `\n` + world.creatures.map(c =>
      `${c.id.padEnd(11)} ${c.state.padEnd(12)} H${pct(c.needs.hunger)} T${pct(c.needs.thirst)} F${pct(c.needs.fatigue)} ${c.tier}`).join('\n')
    : `${fps} fps`;
  return action?.type === 'gather' ? action.resource : null;
}

const ema = (prev: number, v: number) => prev * 0.9 + v * 0.1;
function frame(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (!paused) {
    acc += dt;
    const raw = input.move();
    const move = use3d ? cameraRelative(raw) : raw;
    const t0 = performance.now();
    let steps = 0;
    while (acc >= FIXED) { stepWorld(world, FIXED, move); acc -= FIXED; steps++; }
    if (steps) simMs = ema(simMs, (performance.now() - t0) / steps);
    if (input.consumeInteract()) doInteract();
    if ((saveT += dt) >= AUTOSAVE_SECONDS) { saveT = 0; save(); }
  } else input.consumeInteract();
  pumpToasts(dt);
  vitalsUi();
  audio.update(dt, daylight(world), Math.hypot(world.playerVel.x, world.playerVel.y));
  frames++; fpsT += dt;
  if (fpsT >= 0.5) { fps = Math.round(frames / fpsT); frames = 0; fpsT = 0; if (!paused && !document.hidden) { fpsSum += fps; fpsN++; } }
  const near = hud();
  const r0 = performance.now();
  view.render(dt, near?.id ?? null);
  renderMs = ema(renderMs, performance.now() - r0);
  requestAnimationFrame(frame);
}

// ---------- Menu / help / report ----------
function overlay(id: string, on: boolean) { $(id).classList.toggle('show', on); paused = ['menu', 'help', 'err'].some(o => $(o).classList.contains('show')); }
for (const id of ['menu', 'help', 'err']) $(id).addEventListener('pointerdown', e => e.stopPropagation());
const tap = (id: string, fn: () => void) => $(id).addEventListener('click', fn);
$('menubtn').addEventListener('pointerdown', e => { e.stopPropagation(); $('menuinfo').textContent = `${loadNote}. Build ${BUILD}.`; overlay('menu', true); });
tap('m_resume', () => overlay('menu', false));
tap('craftclose', () => overlay('craft', false));
$('m_view').textContent = `View: ${use3d ? '3D' : '2D'}`;
tap('m_view', () => { try { localStorage.setItem(VIEW_KEY, use3d ? '2d' : '3d'); } catch { /* ignore */ } save(); location.reload(); });
tap('firebtn', () => buildCampfire(world));
tap('torchbtn', () => toggleTorch(world));
let sprintTouch = false, sprintKey = false;
$('sprintbtn').addEventListener('pointerdown', e => { e.stopPropagation(); sprintTouch = !sprintTouch; $('sprintbtn').classList.toggle('on', sprintTouch); });
addEventListener('keydown', e => { if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') sprintKey = true; if (e.code === 'KeyC' && !e.repeat) buildCampfire(world); if (e.code === 'KeyT' && !e.repeat) toggleTorch(world); });
addEventListener('keyup', e => { if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') sprintKey = false; });
setInterval(() => { world.sprint = sprintKey || sprintTouch; }, 50);
const soundBtn = $('m_sound');
const soundLabel = () => (soundBtn.textContent = `Sound: ${soundOn ? 'on' : 'off'}`);
soundLabel();
tap('m_sound', () => { soundOn = !soundOn; try { localStorage.setItem(SOUND_KEY, soundOn ? 'on' : 'off'); } catch { /* ignore */ } soundLabel(); });
tap('m_help', () => { overlay('menu', false); overlay('help', true); });
tap('helpclose', () => { storage.markHelpSeen(); overlay('help', false); });
tap('m_new', () => {
  if (!confirm('Erase all progress and start a new game?')) return;
  resetting = true;
  storage.clearSave(); location.reload();
});
tap('m_report', async () => {
  const text = report();
  try { await navigator.clipboard.writeText(text); world.events.push('Test report copied'); }
  catch { prompt('Copy this report:', text); }
  overlay('menu', false);
});
tap('e_copy', async () => { try { await navigator.clipboard.writeText($('errtext').textContent ?? ''); } catch { /* ignore */ } });
tap('e_reload', () => location.reload());
addEventListener('keydown', e => { if (e.code === 'Escape') overlay('menu', !$('menu').classList.contains('show')); });

/** Local-only tester report (never sent anywhere; the tester pastes it into the feedback form). */
function report(): string {
  const m = world.metrics, mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const seen = SPECIES.map(s => `${s.displayName}: ${s.id in m.firstSeen ? mmss(m.firstSeen[s.id]) : 'not found'}`).join(', ');
  const objs = world.def.objectives.map(o => `${o.id}: ${o.id in m.objectiveAt ? mmss(m.objectiveAt[o.id]) : '—'}`).join(', ');
  return [
    `Totally Tooned (web) test report — build ${BUILD} — ${new Date().toISOString()}`,
    `Device: ${navigator.userAgent}`,
    `Screen: ${screen.width}x${screen.height} @${devicePixelRatio}x, window ${innerWidth}x${innerHeight}`,
    `Play time: ${mmss(world.time)} | avg fps: ${fpsN ? Math.round(fpsSum / fpsN) : 'n/a'} | sim ${simMs.toFixed(2)} ms/step | render ${renderMs.toFixed(2)} ms`,
    `Species first seen (play time): ${seen}`,
    `Objectives completed at: ${objs}`,
    `Objective now: ${objectiveStatus(world)?.text ?? 'all complete'}`,
    `Restoration: ${Math.round(restorationProgress(world, 'degraded_patch') * 100)}% | hide built: ${world.built.length > 0}`,
    `Sim recoveries: ${m.recoveries} | errors: ${errors.length}`,
  ].join('\n');
}

// Save when the tab is hidden/closed (mobile browsers may kill it without warning).
addEventListener('pagehide', save);
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
if (!storage.seenHelp()) overlay('help', true);
requestAnimationFrame(frame);

// Dev-only debug hook: deterministic stepping for automated checks.
if (import.meta.env.DEV) {
  (window as any).__game = {
    world, view, toggleDebug, save, report, serialize: () => serialize(world),
    step(seconds: number, move = { x: 0, y: 0 }) {
      for (let t = 0; t < seconds; t += FIXED) stepWorld(world, FIXED, move);
      view.render(1, hud()?.id ?? null);
    },
    interact: () => { doInteract(); return hud(); },
  };
}
