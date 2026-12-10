import type { SpeciesDef, Vec2 } from './types';
import { dist } from './types';
import { stepPopulation } from './population';
import { createCreature, updateCreature, alarm, type Creature, type ThreatSource } from './creature';
import { envFromWorld, type Env } from './env';
import type { WorldDef, ZoneDef, BuildSiteDef, ItemKind } from './worldDef';
import { inShape } from './geometry';
import { makeRng } from './rng';
import { Ecology } from './ecology';
import { stepSurvival, speedFactor, toolAction, lowAction, doAction, newVitals, type Vitals, type Campfire } from './survival';

export interface Resource { id: string; kind: string; pos: Vec2; amount: number }

export const INTERACT_RANGE = 1.6;
export const PLAYER_SPEED = 4;
export const PLAYER_RADIUS = 0.45;
/** Velocity smoothing rate (1/s): higher = snappier. */
export const PLAYER_ACCEL = 14;

export interface World {
  def: WorldDef;
  env: Env;
  player: Vec2;
  playerVel: Vec2;
  creatures: Creature[];
  resources: Resource[];
  inventory: Record<string, number>;
  rand: () => number;
  speciesDefs: SpeciesDef[];
  /** Seconds since last population check. */
  popT: number;
  time: number;
  /** Discovered zone ids / landmarks (in discovery order). */
  discovered: string[];
  /** Lifetime gathered counts (collect objectives). */
  gathered: Record<string, number>;
  /** Planting spots per restorable zone id. */
  plantings: Record<string, Planting[]>;
  /** Restorable zone ids whose completion effects have fired. */
  restored: string[];
  built: string[];
  /** Index into def.objectives; === length when all complete. */
  objective: number;
  observeTime: number;
  /** Player is inside a built hide (reduced detectability). */
  hidden: boolean;
  vitals: Vitals;
  campfires: Campfire[];
  warned: Set<string>;
  /** Input: sprint held. */
  sprint: boolean;
  /** Hand torch: auto at dusk unless toggled. */
  torchOn: boolean;
  torchManual: boolean;
  /** Owned tools → durability 0..100. */
  tools: Record<string, number>;
  /** Wood/stone left per tree/rock object index (absent = full). */
  objectStock: Record<number, number>;
  fishReadyAt: number;
  digReadyAt: number;
  shootReadyAt: number;
  /** One-shot player animation cue for the renderer ('fish' | 'shoot') and when it started. */
  animCue: string | null;
  animCueAt: number;
  /** Last bow shot: 0 bullseye, 1 hit, 2 miss. */
  shotResult: number;
  /** Player-facing messages produced by the sim; UI drains them. */
  events: string[];
  /** Species ids the player has seen up close (discovery pillar). */
  seenSpecies: string[];
  /** Local-only session metrics for tester reports (sim seconds). */
  metrics: { firstSeen: Record<string, number>; objectiveAt: Record<string, number>; recoveries: number };
  tick: number;
  food: Ecology;
  /** Companion (Crythyn): follows the player; wildlife ignores it. */
  companionPos: Vec2;
  /** 0–1: closeness of the nearest undiscovered species within senseRange. */
  companionGlow: number;
  companionHinted: string[];
}

/** Distance within which the player "discovers" a species. */
export const SPECIES_SIGHT = 9;
/** Creatures farther than this (and not in an active encounter) update at reduced rate. */
export const LOD_FULL_RANGE = 22;
export const LOD_REDUCED_EVERY = 3;
/** Hour of day 0–24 from sim time (world dayNight data). */
export function hourOf(w: World): number {
  const c = w.def.dayNight ?? { dayLengthSeconds: 480, startHour: 8 };
  return (((c.startHour + (w.time / c.dayLengthSeconds) * 24) % 24) + 24) % 24;
}
export function dayOf(w: World): number {
  const c = w.def.dayNight ?? { dayLengthSeconds: 480, startHour: 8 };
  return 1 + Math.floor((c.startHour + (w.time / c.dayLengthSeconds) * 24) / 24);
}
/** Glow to display: soft ambient glow at night, brighter when sensing undiscovered species. */
export const NIGHT_GLOW = 0.45;
export function companionVisualGlow(w: World): number {
  return Math.max(w.companionGlow, (NIGHT_GLOW * (1 - daylight(w))) / 0.75);
}

/** Daylight 0.25 (night) … 1 (day); smooth dawn 5–7 and dusk 17–19. */
export function daylight(w: World): number {
  const h = hourOf(w);
  let t = h < 5 || h >= 19 ? 0 : h < 7 ? (h - 5) / 2 : h < 17 ? 1 : (19 - h) / 2;
  t = t * t * (3 - 2 * t);
  return 0.25 + 0.75 * t;
}

/** Predators that are resting/eating/drinking are not hunting; prey tolerate them. */
const PREDATOR_AT_EASE = new Set(['rest', 'feed', 'drink']);
const ACTIVE = new Set(['alert', 'flee', 'stalk', 'hunt_attempt', 'investigate']);

export const BUILD_RANGE = 2;

/** A planting spot and the sim time it was planted (growth = elapsed / growSeconds). */
export interface Planting { x: number; y: number; t: number }

/** Growth 0–1 of one planting. */
export function growthOf(w: World, z: ZoneDef, p: Planting): number {
  const g = z.restoration?.growSeconds ?? 0;
  return g <= 0 ? 1 : Math.max(0, Math.min(1, (w.time - p.t) / g));
}

/** Restoration progress 0–1: summed planting growth over required steps. */
function progressFor(def: WorldDef, plantings: Record<string, Planting[]>, time: number, zoneId: string): number {
  const z = def.zones.find(z => z.id === zoneId);
  if (!z?.restoration) return 0;
  const g = z.restoration.growSeconds ?? 0;
  const sum = (plantings[zoneId] ?? []).reduce((a, p) => a + (g <= 0 ? 1 : Math.max(0, Math.min(1, (time - p.t) / g))), 0);
  return Math.min(1, sum / z.restoration.steps);
}

export type Action =
  | { type: 'gather'; label: string; enabled: true; resource: Resource }
  | { type: 'build'; label: string; enabled: boolean; site: BuildSiteDef }
  | { type: 'plant'; label: string; enabled: boolean; zone: ZoneDef }
  | { type: 'craft_menu' | 'repair' | 'cook' | 'chop' | 'mine' | 'fish' | 'drink' | 'eat' | 'dig' | 'shoot'; label: string; enabled: boolean };

export function createWorld(species: SpeciesDef[], sourceDef: WorldDef, seed = 1): World {
  // Clone: restoration adds objects at runtime; never mutate shared imported data.
  const def: WorldDef = structuredClone(sourceDef);
  const byId = new Map(species.map(s => [s.id, s]));
  const playerSpawn = def.spawns.find(s => s.kind === 'player');
  if (!playerSpawn) throw new Error(`world ${def.id}: no player spawn`);
  const rng = makeRng(seed ^ 0x9e3779b9);
  const creatures: Creature[] = [];
  for (const s of def.spawns) {
    if (s.kind === 'player') continue;
    const sp = byId.get(s.kind);
    if (!sp) throw new Error(`world ${def.id}: unknown species '${s.kind}'`);
    const n = creatures.filter(c => c.species.id === s.kind).length + 1;
    creatures.push(createCreature(`${s.kind}_${n}`, sp, s, { hunger: 0.1 + rng() * 0.45, thirst: 0.1 + rng() * 0.45, fatigue: 0.1 + rng() * 0.45 }));
  }
  const plantings: Record<string, Planting[]> = {};
  let w!: World;
  const progressOf = (id: string) => progressFor(def, plantings, w?.time ?? 0, id);
  w = {
    def, env: envFromWorld(def, progressOf),
    player: { x: playerSpawn.x, y: playerSpawn.y }, playerVel: { x: 0, y: 0 },
    creatures,
    resources: def.resources.map(r => ({ id: r.id, kind: r.kind, pos: { x: r.x, y: r.y }, amount: r.amount })),
    inventory: {}, rand: makeRng(seed), speciesDefs: species, popT: 0, time: 0, discovered: [],
    gathered: {}, plantings, restored: [], built: [], objective: 0, observeTime: 0, hidden: false, events: [], vitals: newVitals(), campfires: [], warned: new Set(), sprint: false, torchOn: false, torchManual: false, tools: {}, objectStock: {}, fishReadyAt: 0, digReadyAt: 0, shootReadyAt: 0, animCue: null, animCueAt: 0, shotResult: 0,
    seenSpecies: [], metrics: { firstSeen: {}, objectiveAt: {}, recoveries: 0 }, tick: 0,
    food: new Ecology(def),
    companionPos: { x: playerSpawn.x - 1, y: playerSpawn.y - 1 }, companionGlow: 0, companionHinted: [],
  };
  w.env.food = w.food;
  return w;
}

/** move: desired direction, length 0..1. */
export function stepWorld(w: World, dt: number, move: Vec2) {
  w.time += dt;
  w.env.hour = hourOf(w);
  w.food.regrow(dt);
  stepPopulation(w, dt);
  if (actionLocked(w)) move = { x: 0, y: 0 };
  const len = Math.hypot(move.x, move.y);
  const k = len > 1 ? 1 / len : 1;
  const sf = speedFactor(w);
  const tx = move.x * k * PLAYER_SPEED * sf, ty = move.y * k * PLAYER_SPEED * sf;
  const a = 1 - Math.exp(-PLAYER_ACCEL * dt);
  w.playerVel.x += (tx - w.playerVel.x) * a;
  w.playerVel.y += (ty - w.playerVel.y) * a;
  const prev = { ...w.player };
  w.player.x += w.playerVel.x * dt;
  w.player.y += w.playerVel.y * dt;
  w.env.resolve(w.player, PLAYER_RADIUS, prev);
  discover(w);
  stepCompanion(w, dt);
  w.hidden = hideAt(w) !== null;
  stepSurvival(w, dt);
  // Every creature is a potential threat to others by species id; stalking predators are stealthy.
  const threats: ThreatSource[] = [{ kind: 'player', pos: w.player, stealth: hideAt(w)?.hideStealth ?? 0 }];
  for (const c of w.creatures) if (c.species.prey?.length && !PREDATOR_AT_EASE.has(c.state)) threats.push({ kind: c.species.id, pos: c.pos, stealth: c.state === 'stalk' ? c.species.hunting?.stalkStealth ?? 0 : 0 });
  w.tick++;
  for (const c of w.creatures) {
    // Simulation LOD: distant, calm creatures update every Nth tick with a larger step.
    c.tier = dist(c.pos, w.player) <= LOD_FULL_RANGE || ACTIVE.has(c.state) ? 'full' : 'reduced';
    c.lodAcc += dt;
    if (c.tier === 'full' || w.tick % LOD_REDUCED_EVERY === 0) {
      updateCreature(c, c.lodAcc, threats, w.env, w.rand, w.creatures);
      c.lodAcc = 0;
    }
    guard(w, c);
  }
  // Completion effects fire once a restorable zone has fully grown.
  for (const z of w.def.zones) if (z.restoration && !w.restored.includes(z.id) && restorationProgress(w, z.id) >= 1) completeRestoration(w, z);
  updateObjectives(w, dt);
  // Same-species alarm propagation (one hop per tick).
  for (const c of w.creatures) {
    if (!c.startedFleeing || !c.threatPos || !c.species.social) continue;
    for (const o of w.creatures) if (o !== c && o.species.id === c.species.id && dist(o.pos, c.pos) <= c.species.social.alarmRange) alarm(o, c.threatPos);
  }
}

export function nearbyResource(w: World): Resource | null {
  let best: Resource | null = null, bd = INTERACT_RANGE;
  for (const r of w.resources) { const d = dist(r.pos, w.player); if (r.amount > 0 && d <= bd) { best = r; bd = d; } }
  return best;
}

export function interact(w: World): Resource | null {
  const r = nearbyResource(w);
  if (!r) return null;
  r.amount--;
  w.inventory[r.kind] = (w.inventory[r.kind] ?? 0) + 1;
  w.gathered[r.kind] = (w.gathered[r.kind] ?? 0) + 1;
  return r;
}

export function restorationProgress(w: World, zoneId: string): number {
  const z = w.def.zones.find(z => z.id === zoneId);
  return z?.restoration ? progressFor(w.def, w.plantings, w.time, zoneId) : 0;
}

const costText = (c: Partial<Record<ItemKind, number>>) => Object.entries(c).map(([k, v]) => `${v} ${k}`).join(', ');
const canAfford = (w: World, c: Partial<Record<ItemKind, number>>) => Object.entries(c).every(([k, v]) => (w.inventory[k] ?? 0) >= (v ?? 0));

/** The single context action available to the player right now (priority: gather > build > plant). */
export function availableAction(w: World): Action | null {
  const r = nearbyResource(w);
  if (r) return { type: 'gather', label: `Gather ${r.kind}`, enabled: true, resource: r };
  for (const s of w.def.buildSites) {
    if (w.built.includes(s.id) || dist(s, w.player) > BUILD_RANGE) continue;
    const ok = canAfford(w, s.cost);
    return { type: 'build', label: ok ? 'Build hide' : `Need ${costText(s.cost)}`, enabled: ok, site: s };
  }
  for (const z of w.def.zones) {
    const rs = z.restoration;
    if (!rs || !inShape(w.player, z.shape) || restorationProgress(w, z.id) >= 1) continue;
    if ((w.plantings[z.id]?.length ?? 0) >= rs.steps) continue; // all planted; growing
    if ((w.inventory[rs.item] ?? 0) < 1) return { type: 'plant', label: `Need ${rs.item}`, enabled: false, zone: z };
    const tooClose = (w.plantings[z.id] ?? []).some(p => dist(p, w.player) < rs.spacing);
    return { type: 'plant', label: tooClose ? 'Move to bare ground' : `Plant ${rs.item}`, enabled: !tooClose, zone: z };
  }
  return toolAction(w) ?? lowAction(w);
}

/** Perform the current context action. Returns the action performed, or null. */
export function act(w: World): Action | null {
  const a = availableAction(w);
  if (!a || !a.enabled) return null;
  if (a.type === 'gather') { interact(w); w.events.push(`+1 ${a.resource.kind}`); }
  if (a.type === 'build') {
    for (const [k, v] of Object.entries(a.site.cost)) w.inventory[k] -= v ?? 0;
    w.built.push(a.site.id);
    w.events.push('Observation hide built!');
  }
  if (a.type === 'plant') {
    const rs = a.zone.restoration!;
    w.inventory[rs.item]--;
    (w.plantings[a.zone.id] ??= []).push({ x: w.player.x, y: w.player.y, t: w.time }); w.animCue = 'plant'; w.animCueAt = w.time;
    const n = w.plantings[a.zone.id].length;
    w.events.push(n >= rs.steps ? 'All planted — watch it grow' : `Planted ${rs.item} (${n}/${rs.steps})`);
  }
  if (a.type !== 'gather' && a.type !== 'build' && a.type !== 'plant' && a.type !== 'craft_menu') doAction(w, a.type);
  return a;
}

/** On full restoration: wildflowers appear (new food for butterflies and rabbits). */
export function completeRestoration(w: World, z: ZoneDef, silent = false) {
  if (w.restored.includes(z.id)) return;
  w.restored.push(z.id);
  const n = z.restoration?.onComplete?.addFlowers ?? 0, s = z.shape, r = (s.r ?? Math.min(s.w ?? 0, s.h ?? 0) / 2) * 0.55;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + 0.4;
    w.def.objects.push({ type: 'flowers', x: s.x + Math.cos(a) * r, y: s.y + Math.sin(a) * r, r: 1.1 });
  }
  if (!silent) w.events.push('Damaged ground restored!');
}

/** Built hide the player is standing in, if any. */
function hideAt(w: World): BuildSiteDef | null {
  for (const s of w.def.buildSites) if (w.built.includes(s.id) && dist(s, w.player) <= (s.hideRadius ?? 1.5)) return s;
  return null;
}

/** Advance the data-driven objective chain. */
function updateObjectives(w: World, dt: number) {
  const o = w.def.objectives[w.objective];
  if (!o) return;
  let done = false;
  switch (o.type) {
    case 'discover': done = (o.targets ?? []).every(t => w.discovered.includes(t)); break;
    case 'discover_species': done = (o.targets ?? []).every(t => w.seenSpecies.includes(t)); break;
    case 'collect': done = (w.gathered[o.item ?? ''] ?? 0) >= (o.count ?? 1); break;
    case 'restore': done = restorationProgress(w, o.zone ?? '') >= 1; break;
    case 'build': done = w.built.includes(o.site ?? ''); break;
    case 'observe': {
      const site = w.def.buildSites.find(s => s.id === o.site);
      const watching = !!site && hideAt(w) === site && w.creatures.some(c => !c.species.movement.flies && dist(c.pos, site) <= (o.range ?? 10));
      w.observeTime = watching ? w.observeTime + dt : w.observeTime;
      done = w.observeTime >= (o.seconds ?? 3);
      break;
    }
  }
  if (done) {
    w.metrics.objectiveAt[o.id] = w.time;
    w.objective++;
    w.events.push(w.objective >= w.def.objectives.length ? 'All objectives complete!' : 'Objective complete');
  }
}

/** Progress text for the current objective (UI-agnostic). */
export function objectiveStatus(w: World): { text: string; index: number; total: number } | null {
  const o = w.def.objectives[w.objective], total = w.def.objectives.length;
  if (!o) return null;
  let p = '';
  if (o.type === 'discover') p = `${(o.targets ?? []).filter(t => w.discovered.includes(t)).length}/${o.targets?.length ?? 0}`;
  if (o.type === 'collect') p = `${Math.min(w.gathered[o.item ?? ''] ?? 0, o.count ?? 1)}/${o.count ?? 1}`;
  if (o.type === 'discover_species') {
    const missing = (o.targets ?? []).filter(t => !w.seenSpecies.includes(t));
    const name = (id: string) => w.creatures.find(c => c.species.id === id)?.species.displayName ?? id;
    p = `${(o.targets?.length ?? 0) - missing.length}/${o.targets?.length ?? 0}${missing.length ? ' — still to find: ' + missing.map(name).join(', ') : ''}`;
  }
  if (o.type === 'restore') {
    const planted = w.plantings[o.zone ?? '']?.length ?? 0, steps = w.def.zones.find(z => z.id === o.zone)?.restoration?.steps ?? 0;
    p = planted < steps ? `planted ${planted}/${steps}` : `growing ${Math.round(restorationProgress(w, o.zone ?? '') * 100)}%`;
  }
  if (o.type === 'observe') p = `${Math.min(o.seconds ?? 3, Math.floor(w.observeTime))}/${o.seconds ?? 3}s`;
  return { text: p ? `${o.text} (${p})` : o.text, index: w.objective, total };
}

export const LANDMARK_SIGHT = 4;

/** Mark zones the player enters and landmarks they come near. */
function stepCompanion(w: World, dt: number) {
  const cd = w.def.companion;
  if (!cd) return;
  const dx = w.companionPos.x - w.player.x, dy = w.companionPos.y - w.player.y, d = Math.hypot(dx, dy);
  if (d > cd.followDistance) {
    const t = { x: w.player.x + (dx / d) * cd.followDistance, y: w.player.y + (dy / d) * cd.followDistance };
    const gap = dist(w.companionPos, t), step = Math.min(gap, Math.min(cd.maxSpeed, 1.5 + gap * 2.5) * dt);
    const prev = { ...w.companionPos };
    w.companionPos = { x: w.companionPos.x + ((t.x - w.companionPos.x) / gap) * step, y: w.companionPos.y + ((t.y - w.companionPos.y) / gap) * step };
    w.env.resolve(w.companionPos, 0.3, prev);
  }
  if (dist(w.companionPos, w.player) > 12) w.companionPos = { x: w.player.x - 1, y: w.player.y - 1 };
  let best = Infinity, nearest: Creature | null = null;
  for (const c of w.creatures) if (!w.seenSpecies.includes(c.species.id)) { const k = dist(c.pos, w.companionPos); if (k < best) { best = k; nearest = c; } }
  w.companionGlow = !nearest || best > cd.senseRange ? 0 : 1 - best / cd.senseRange;
  if (nearest && w.companionGlow > 0.4 && !w.companionHinted.includes(nearest.species.id)) {
    w.companionHinted.push(nearest.species.id);
    w.events.push(`${cd.name} senses something nearby…`);
  }
}

/** Recover a creature from invalid numeric state instead of crashing the session. */
function guard(w: World, c: Creature) {
  const n = c.needs;
  if ([c.pos.x, c.pos.y, n.hunger, n.thirst, n.fatigue].every(Number.isFinite)) return;
  console.warn(`[sim] recovered ${c.id} from invalid state`, { ...c.pos }, { ...n });
  c.pos = { ...c.home }; c.needs = { hunger: 0.3, thirst: 0.3, fatigue: 0.3 };
  c.state = 'idle'; c.target = null; c.quarry = null; c.timer = 1;
  w.metrics.recoveries++;
}

function discover(w: World) {
  for (const c of w.creatures) {
    if (w.seenSpecies.includes(c.species.id) || dist(c.pos, w.player) > SPECIES_SIGHT) continue;
    w.seenSpecies.push(c.species.id);
    w.metrics.firstSeen[c.species.id] = w.time;
    w.events.push(`Discovered: ${c.species.displayName}`);
  }
  const add = (id: string) => { if (!w.discovered.includes(id)) w.discovered.push(id); };
  const z = w.env.zoneAt(w.player);
  if (z) add(z.id);
  for (const zone of w.def.zones) if (zone.blocksPlayer && dist(zone.shape, w.player) <= (zone.shape.r ?? 0) + 1.5) add(zone.id);
  for (const o of w.def.objects) if (o.type === 'landmark_oak' && dist(o, w.player) <= o.r + LANDMARK_SIGHT) add('landmark_oak');
}

/** True while a fishing cast / bow shot plays: movement input is ignored so the animation finishes. */
export function actionLocked(w: World): boolean {
  const t = w.time - w.animCueAt;
  return t < lockSeconds(w.animCue);
}
export function lockSeconds(cue: string | null): number {
  return ({ fish: 3.4, shoot: 1.2, chop: 1.4, mine: 1.4, dig: 2.5, plant: 2.8 } as Record<string, number>)[cue ?? ''] ?? 0;
}
