import type { SpeciesDef, Vec2 } from './types';
import { dist } from './types';
import type { Env } from './env';

export type CreatureState =
  | 'idle' | 'roam'
  | 'seek_food' | 'feed' | 'seek_water' | 'drink' | 'seek_rest' | 'rest'
  | 'alert' | 'flee' | 'return';

export interface Needs { hunger: number; thirst: number; fatigue: number }

export interface Creature {
  id: string;
  species: SpeciesDef;
  pos: Vec2;
  home: Vec2;
  state: CreatureState;
  stateTime: number;
  target: Vec2 | null;
  timer: number;
  needs: Needs;
  /** Last known threat position (seen directly or via conspecific alarm). */
  threatPos: Vec2 | null;
  /** Set for one tick when the creature starts fleeing; world uses it to raise alarms. */
  startedFleeing: boolean;
  /** Seconds without progress while moving to a target. */
  stuck: number;
  /** Count of state changes; used by tests to detect thrashing. */
  transitions: number;
}

export interface ThreatSource { kind: string; pos: Vec2 }

const HOME_RADIUS = 6;
export const CREATURE_RADIUS = 0.3;
const ARRIVE = 0.4;
/** Needs are "satisfied" once reduced to this level. */
export const SATISFIED = 0.1;
/** Detection range multiplier while resting. */
const REST_SENSE = 0.6;
const SEARCH_RANGE = 18;

const CALM: ReadonlySet<CreatureState> = new Set(['idle', 'roam', 'seek_food', 'feed', 'seek_water', 'drink', 'seek_rest', 'rest', 'return']);

export function createCreature(id: string, species: SpeciesDef, pos: Vec2, needs?: Partial<Needs>): Creature {
  return {
    id, species, pos: { x: pos.x, y: pos.y }, home: { x: pos.x, y: pos.y }, state: 'idle', stateTime: 0, target: null, timer: 2,
    needs: { hunger: 0.2, thirst: 0.2, fatigue: 0.2, ...needs },
    threatPos: null, startedFleeing: false, stuck: 0, transitions: 0,
  };
}

function setState(c: Creature, s: CreatureState, timer = 0) {
  if (c.state === s) return;
  c.state = s; c.stateTime = 0; c.timer = timer; c.stuck = 0; c.transitions++;
  if (s === 'flee') c.startedFleeing = true;
}

const can = (c: Creature, s: CreatureState) => c.species.behaviors.includes(s);

/** Move toward target; returns true on arrival. Tracks lack of progress in c.stuck. */
function travel(c: Creature, to: Vec2, speed: number, dt: number, env: Env): boolean {
  const before = { ...c.pos };
  const dx = to.x - c.pos.x, dy = to.y - c.pos.y, d = Math.hypot(dx, dy);
  if (d <= ARRIVE) return true;
  const step = Math.min(d, speed * dt);
  c.pos.x += (dx / d) * step; c.pos.y += (dy / d) * step;
  env.resolve(c.pos, CREATURE_RADIUS, before);
  c.stuck = dist(before, c.pos) < step * 0.25 ? c.stuck + dt : 0;
  return dist(c.pos, to) <= ARRIVE;
}

function nearestThreat(c: Creature, threats: ThreatSource[]): { t: ThreatSource; d: number } | null {
  const kinds = c.species.threats ?? [];
  // Resting dulls senses; a fleeing animal keeps watching its pursuer out to fleeDistance.
  const range = c.state === 'flee' ? Math.max(c.species.senses.detectRange, c.species.senses.fleeDistance)
    : c.species.senses.detectRange * (c.state === 'rest' ? REST_SENSE : 1);
  let best: { t: ThreatSource; d: number } | null = null;
  for (const t of threats) {
    if (!kinds.includes(t.kind)) continue;
    const d = dist(c.pos, t.pos);
    if (d <= range && (!best || d < best.d)) best = { t, d };
  }
  return best;
}

/** Alarm from a fleeing conspecific: become alert toward the threat they fled from. */
export function alarm(c: Creature, threatPos: Vec2) {
  // Ignore secondhand alarms while calming down, or when already safely far from the threat
  // (prevents alarm ping-pong between herd members).
  if (!CALM.has(c.state) || c.state === 'return') return;
  if (dist(c.pos, threatPos) >= c.species.senses.fleeDistance) return;
  c.threatPos = { ...threatPos };
  setState(c, 'alert', 0.3);
}

/** Pick the most urgent need over threshold that this species can act on. */
function chooseNeed(c: Creature, env: Env, rand: () => number): boolean {
  const n = c.species.needs;
  const options: [number, CreatureState, () => Vec2 | null][] = [];
  if (can(c, 'seek_water') && c.needs.thirst >= n.thirstThreshold) options.push([c.needs.thirst - n.thirstThreshold, 'seek_water', () => env.waterNear(c.pos, SEARCH_RANGE * 2)]);
  if (can(c, 'seek_food') && c.needs.hunger >= n.hungerThreshold) options.push([c.needs.hunger - n.hungerThreshold, 'seek_food', () => env.foodNear(c.species.diet, c.pos, SEARCH_RANGE, rand)]);
  if (can(c, 'seek_rest') && c.needs.fatigue >= n.fatigueThreshold) options.push([c.needs.fatigue - n.fatigueThreshold, 'seek_rest', () => env.shelterNear(c.species.shelter ?? [], c.pos, SEARCH_RANGE) ?? { ...c.pos }]);
  options.sort((a, b) => b[0] - a[0]);
  for (const [, state, find] of options) {
    const t = find();
    if (t) { c.target = t; setState(c, state); return true; }
  }
  return false;
}

function pickRoam(c: Creature, env: Env, rand: () => number): boolean {
  for (let i = 0; i < 6; i++) {
    const a = rand() * Math.PI * 2, r = 1.5 + rand() * (HOME_RADIUS - 1.5);
    const t = { x: c.home.x + Math.cos(a) * r, y: c.home.y + Math.sin(a) * r };
    if (!env.blocked(t, CREATURE_RADIUS + 0.2)) { c.target = t; setState(c, 'roam'); return true; }
  }
  return false;
}

/**
 * Needs-driven state machine.
 * Priority: threat (alert/flee) > most urgent need (water/food/rest) > idle↔roam.
 * stateCooldownSeconds gates voluntary decisions; consuming states run until satisfied.
 */
export function updateCreature(c: Creature, dt: number, threats: ThreatSource[], env: Env, rand: () => number) {
  const sp = c.species, n = sp.needs, rec = sp.recovery;
  const cooldown = sp.stateCooldownSeconds ?? 1;
  c.stateTime += dt;
  c.startedFleeing = false;

  // Needs rise except the one being serviced.
  if (c.state !== 'feed') c.needs.hunger = Math.min(1, c.needs.hunger + n.hungerRate * dt);
  if (c.state !== 'drink') c.needs.thirst = Math.min(1, c.needs.thirst + n.thirstRate * dt);
  if (c.state !== 'rest') c.needs.fatigue = Math.min(1, c.needs.fatigue + n.fatigueRate * dt * (c.state === 'flee' ? 3 : 1));

  const threat = nearestThreat(c, threats);
  if (threat) c.threatPos = { ...threat.t.pos };

  if (threat && CALM.has(c.state)) {
    if (threat.d < sp.senses.detectRange * 0.5) setState(c, 'flee');
    else setState(c, 'alert', 0.2 + (1 - sp.senses.alertness) * 0.6);
  }

  switch (c.state) {
    case 'idle':
      c.timer -= dt;
      if (c.stateTime >= cooldown && (chooseNeed(c, env, rand) || (c.timer <= 0 && pickRoam(c, env, rand)))) break;
      if (c.timer <= 0) c.timer = 1;
      break;
    case 'roam':
      if (!c.target || travel(c, c.target, sp.movement.walkSpeed, dt, env) || c.stuck > 0.5) setState(c, 'idle', 1.5 + rand() * 2.5);
      break;
    case 'seek_food': case 'seek_water': case 'seek_rest': {
      const next = c.state === 'seek_food' ? 'feed' : c.state === 'seek_water' ? 'drink' : 'rest';
      if (c.target && travel(c, c.target, sp.movement.walkSpeed, dt, env)) setState(c, next);
      else if (!c.target || c.stuck > 1.5) setState(c, 'idle', 1);
      break;
    }
    case 'feed':
      c.needs.hunger = Math.max(0, c.needs.hunger - rec.feed * dt);
      if (c.needs.hunger <= SATISFIED) { c.home = { ...c.pos }; setState(c, 'idle', 1 + rand() * 2); }
      break;
    case 'drink':
      c.needs.thirst = Math.max(0, c.needs.thirst - rec.drink * dt);
      if (c.needs.thirst <= SATISFIED) { c.home = { ...c.pos }; setState(c, 'idle', 1 + rand() * 2); }
      break;
    case 'rest':
      c.needs.fatigue = Math.max(0, c.needs.fatigue - rec.rest * dt);
      if (c.needs.fatigue <= SATISFIED) { c.home = { ...c.pos }; setState(c, 'idle', 1 + rand() * 2); }
      break;
    case 'alert':
      c.timer -= dt;
      if (c.timer <= 0) setState(c, threat || c.threatPos ? 'flee' : 'return', cooldown);
      break;
    case 'flee': {
      const src = threat?.t.pos ?? c.threatPos;
      if (!src || (!threat && dist(c.pos, src) >= sp.senses.fleeDistance) || (threat && threat.d >= sp.senses.fleeDistance)) { c.threatPos = null; setState(c, 'return', cooldown); break; }
      const dx = c.pos.x - src.x, dy = c.pos.y - src.y, d = Math.hypot(dx, dy) || 1;
      const before = { ...c.pos }, step = sp.movement.runSpeed * dt;
      c.pos.x += (dx / d) * step; c.pos.y += (dy / d) * step;
      env.resolve(c.pos, CREATURE_RADIUS, before);
      // Cornered (bounds/obstacle): slide perpendicular, choosing a consistent side.
      if (dist(before, c.pos) < step * 0.3) {
        const side = (c.id.charCodeAt(c.id.length - 1) & 1) ? 1 : -1;
        const mid = { ...c.pos };
        c.pos.x += (-dy / d) * step * side; c.pos.y += (dx / d) * step * side;
        env.resolve(c.pos, CREATURE_RADIUS, mid);
      }
      break;
    }
    case 'return':
      c.timer -= dt;
      if (c.timer <= 0) { c.home = { ...c.pos }; setState(c, 'idle', 1 + rand() * 2); }
      break;
  }
}
