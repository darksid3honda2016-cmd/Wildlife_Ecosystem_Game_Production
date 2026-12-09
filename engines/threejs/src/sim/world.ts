import type { SpeciesDef, Vec2 } from './types';
import { dist } from './types';
import { createCreature, updateCreature, alarm, type Creature, type ThreatSource } from './creature';
import { envFromWorld, type Env } from './env';
import type { WorldDef } from './worldDef';
import { makeRng } from './rng';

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
  time: number;
  /** Discovered zone ids / landmarks (in discovery order). */
  discovered: string[];
}

export function createWorld(species: SpeciesDef[], def: WorldDef, seed = 1): World {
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
  return {
    def, env: envFromWorld(def),
    player: { x: playerSpawn.x, y: playerSpawn.y }, playerVel: { x: 0, y: 0 },
    creatures,
    resources: def.resources.map(r => ({ id: r.id, kind: r.kind, pos: { x: r.x, y: r.y }, amount: r.amount })),
    inventory: {}, rand: makeRng(seed), time: 0, discovered: [],
  };
}

/** move: desired direction, length 0..1. */
export function stepWorld(w: World, dt: number, move: Vec2) {
  w.time += dt;
  const len = Math.hypot(move.x, move.y);
  const k = len > 1 ? 1 / len : 1;
  const tx = move.x * k * PLAYER_SPEED, ty = move.y * k * PLAYER_SPEED;
  const a = 1 - Math.exp(-PLAYER_ACCEL * dt);
  w.playerVel.x += (tx - w.playerVel.x) * a;
  w.playerVel.y += (ty - w.playerVel.y) * a;
  const prev = { ...w.player };
  w.player.x += w.playerVel.x * dt;
  w.player.y += w.playerVel.y * dt;
  w.env.resolve(w.player, PLAYER_RADIUS, prev);
  discover(w);
  // Every creature is a potential threat to others by species id; stalking predators are stealthy.
  const threats: ThreatSource[] = [{ kind: 'player', pos: w.player }];
  for (const c of w.creatures) if (c.species.prey?.length) threats.push({ kind: c.species.id, pos: c.pos, stealth: c.state === 'stalk' ? c.species.hunting?.stalkStealth ?? 0 : 0 });
  for (const c of w.creatures) updateCreature(c, dt, threats, w.env, w.rand, w.creatures);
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
  return r;
}

export const LANDMARK_SIGHT = 4;

/** Mark zones the player enters and landmarks they come near. */
function discover(w: World) {
  const add = (id: string) => { if (!w.discovered.includes(id)) w.discovered.push(id); };
  const z = w.env.zoneAt(w.player);
  if (z) add(z.id);
  for (const zone of w.def.zones) if (zone.blocksPlayer && dist(zone.shape, w.player) <= (zone.shape.r ?? 0) + 1.5) add(zone.id);
  for (const o of w.def.objects) if (o.type === 'landmark_oak' && dist(o, w.player) <= o.r + LANDMARK_SIGHT) add('landmark_oak');
}
