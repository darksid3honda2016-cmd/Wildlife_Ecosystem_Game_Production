import type { SpeciesDef, Vec2 } from './types';
import { dist } from './types';
import type { Env } from './env';

export type CreatureState =
  | 'idle' | 'roam'
  | 'seek_food' | 'feed' | 'seek_water' | 'drink' | 'seek_rest' | 'rest'
  | 'alert' | 'flee' | 'return'
  | 'investigate' | 'stalk' | 'hunt_attempt';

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
  /** Predator: current quarry. */
  quarry: Creature | null;
  /** Predator: seconds until another hunt may start. */
  huntCooldown: number;
  /** Predator: completed hunts (all end safely; prey escapes). */
  hunts: number;
  /** Ecology key of the food being sought/eaten (null = untracked). */
  foodSource: string | null;
  /** Seconds left during which only close threats (inside half detect range) trigger a reaction. */
  bravery: number;
  /** Grows with each flee, decays 1 per HABITUATION_DECAY s; scales bravery after fleeing. */
  habituation: number;
  /** Simulation LOD tier (set by world). */
  tier: 'full' | 'reduced';
  /** Accumulated time for reduced-tier updates. */
  lodAcc: number;
}

/** stealth 0–1 reduces the observer's effective detection range. */
export interface ThreatSource { kind: string; pos: Vec2; stealth?: number }

const HOME_RADIUS = 6;
/** Longest continuous flee; then the animal settles and ignores distant threats for BRAVERY_SECONDS. */
export const MAX_FLEE_SECONDS = 10, BRAVERY_SECONDS = 8;
export const MAX_ROAM_SECONDS = 12, MAX_SEEK_SECONDS = 25, INTERRUPTED_HUNT_COOLDOWN = 15, OPPORTUNITY_FACTOR = 0.75;
export const HABITUATION_DECAY = 30, MAX_BRAVERY = 60, URGENT_NEED = 0.85;

/** True if hour is inside one of the species' active windows (to < from wraps midnight). None = always active. */
export function activeAt(sp: SpeciesDef, hour: number): boolean {
  if (!sp.activeHours?.length) return true;
  return sp.activeHours.some(([a, b]) => (a <= b ? hour >= a && hour < b : hour >= a || hour < b));
}
const urgent = (c: Creature) => c.needs.hunger >= URGENT_NEED || c.needs.thirst >= URGENT_NEED;
export const CREATURE_RADIUS = 0.3;
const ARRIVE = 0.4;
/** Needs are "satisfied" once reduced to this level. */
export const SATISFIED = 0.1;
/** Detection range multiplier while resting. */
const REST_SENSE = 0.6;
const SEARCH_RANGE = 18;

/** States a threat may interrupt (and an alarm may reach). */
const CALM: ReadonlySet<CreatureState> = new Set(['idle', 'roam', 'seek_food', 'feed', 'seek_water', 'drink', 'seek_rest', 'rest', 'return', 'investigate', 'stalk', 'hunt_attempt']);
const INVESTIGATE_SECONDS = 3;
/** Predator hunt ends (prey dodges) inside this distance — no catch, per spec §15. */
export const DODGE_DISTANCE = 0.8;

export function createCreature(id: string, species: SpeciesDef, pos: Vec2, needs?: Partial<Needs>): Creature {
  return {
    id, species, pos: { x: pos.x, y: pos.y }, home: { x: pos.x, y: pos.y }, state: 'idle', stateTime: 0, target: null, timer: 2,
    needs: { hunger: 0.2, thirst: 0.2, fatigue: 0.2, ...needs },
    threatPos: null, startedFleeing: false, stuck: 0, transitions: 0,
    quarry: null, huntCooldown: 0, hunts: 0, tier: 'full', lodAcc: 0, foodSource: null, bravery: 0, habituation: 0,
  };
}

function setState(c: Creature, s: CreatureState, timer = 0) {
  if (c.state === s) return;
  c.state = s; c.stateTime = 0; c.timer = timer; c.stuck = 0; c.transitions++;
  if (s === 'flee') c.startedFleeing = true;
}

const can = (c: Creature, s: CreatureState) => c.species.behaviors.includes(s);

/** Settle position after movement: flyers only stay in bounds; walkers resolve obstacles. */
function settle(c: Creature, env: Env, prev: Vec2) {
  if (c.species.movement.flies) env.clamp(c.pos, CREATURE_RADIUS);
  else env.resolve(c.pos, CREATURE_RADIUS, prev);
}

/** Move toward target; returns true on arrival. Tracks lack of progress in c.stuck. */
function travel(c: Creature, to: Vec2, speed: number, dt: number, env: Env): boolean {
  const before = { ...c.pos };
  const dx = to.x - c.pos.x, dy = to.y - c.pos.y, d = Math.hypot(dx, dy);
  if (d <= ARRIVE) return true;
  const step = Math.min(d, speed * dt);
  c.pos.x += (dx / d) * step; c.pos.y += (dy / d) * step;
  settle(c, env, before);
  if (dist(before, c.pos) < step * 0.25) {
    // Blocked: slide around the obstacle (consistent side per animal).
    const side = (c.id.charCodeAt(c.id.length - 1) & 1) ? 1 : -1;
    c.pos = { x: before.x + (-dy / d) * step * side, y: before.y + (dx / d) * step * side };
    settle(c, env, before);
  }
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
    if (d <= range * (1 - (t.stealth ?? 0)) && (!best || d < best.d)) best = { t, d };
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
  if (can(c, 'seek_food') && c.needs.hunger >= n.hungerThreshold) options.push([c.needs.hunger - n.hungerThreshold, 'seek_food', () => { const f = env.foodSource(c.species.diet, c.pos, c.species.movement.flies ? SEARCH_RANGE * 2 : SEARCH_RANGE, rand); c.foodSource = f?.source ?? null; return f?.pos ?? null; }]);
  if (can(c, 'seek_rest') && c.needs.fatigue >= n.fatigueThreshold) options.push([c.needs.fatigue - n.fatigueThreshold, 'seek_rest', () => env.shelterNear(c.species.shelter ?? [], c.pos, SEARCH_RANGE) ?? { ...c.pos }]);
  options.sort((a, b) => b[0] - a[0]);
  for (const [, state, find] of options) {
    const t = find();
    if (t) { c.target = t; setState(c, state); return true; }
  }
  return false;
}

/** Roam: sample reachable points around home, prefer the most suitable habitat for this species. */
function pickRoam(c: Creature, env: Env, rand: () => number): boolean {
  let best: Vec2 | null = null, bestScore = -Infinity;
  for (let i = 0; i < 6; i++) {
    const a = rand() * Math.PI * 2, r = 1.5 + rand() * (HOME_RADIUS - 1.5);
    const t = { x: c.home.x + Math.cos(a) * r, y: c.home.y + Math.sin(a) * r };
    if (!c.species.movement.flies && env.blocked(t, CREATURE_RADIUS + 0.2)) continue;
    const score = env.suitability(c.species.habitatPreference, t) + rand() * 0.1;
    if (score > bestScore) { best = t; bestScore = score; }
  }
  if (!best) return false;
  c.target = best; setState(c, 'roam'); return true;
}

/** Nearest visible prey of this predator, or null. */
function findPrey(c: Creature, creatures: Creature[]): Creature | null {
  const prey = c.species.prey;
  if (!prey?.length) return null;
  let best: Creature | null = null, bd = c.species.senses.detectRange;
  for (const o of creatures) if (o !== c && prey.includes(o.species.id)) { const d = dist(c.pos, o.pos); if (d < bd) { best = o; bd = d; } }
  return best;
}

/** After any flee: settle, then ignore distant threats for a while (longer each time — habituation). */
function endFlee(c: Creature, cooldown: number) {
  c.threatPos = null;
  c.habituation += 1;
  c.bravery = Math.min(MAX_BRAVERY, BRAVERY_SECONDS * c.habituation);
  setState(c, 'return', cooldown);
}

function endHunt(c: Creature, cooldown: number) {
  c.quarry = null; c.hunts++;
  c.huntCooldown = c.species.hunting?.cooldownSeconds ?? 20;
  setState(c, 'return', cooldown);
}

/** Predator decision from idle: hunt when hungry, otherwise occasionally investigate prey. */
function choosePredation(c: Creature, creatures: Creature[], rand: () => number): boolean {
  if (!c.species.hunting || c.huntCooldown > 0) return false;
  const q = findPrey(c, creatures);
  if (!q) return false;
  // Hunt only if hunger is the most pressing need and the prey is already fairly close (opportunistic).
  const n = c.species.needs;
  const hungerTop = c.needs.hunger - n.hungerThreshold >= Math.max(c.needs.thirst - n.thirstThreshold, c.needs.fatigue - n.fatigueThreshold);
  const close = dist(c.pos, q.pos) <= c.species.senses.detectRange * OPPORTUNITY_FACTOR;
  if (can(c, 'stalk') && c.needs.hunger >= n.hungerThreshold && hungerTop && close) { c.quarry = q; setState(c, 'stalk'); return true; }
  if (can(c, 'investigate') && rand() < 0.25) { c.quarry = q; c.target = { ...q.pos }; setState(c, 'investigate', INVESTIGATE_SECONDS); return true; }
  return false;
}

/**
 * Needs-driven state machine.
 * Priority: threat (alert/flee) > most urgent need (water/food/rest) > idle↔roam.
 * stateCooldownSeconds gates voluntary decisions; consuming states run until satisfied.
 */
export function updateCreature(c: Creature, dt: number, threats: ThreatSource[], env: Env, rand: () => number, creatures: Creature[] = []) {
  const sp = c.species, n = sp.needs, rec = sp.recovery;
  const cooldown = sp.stateCooldownSeconds ?? 1;
  c.stateTime += dt;
  c.startedFleeing = false;
  c.huntCooldown = Math.max(0, c.huntCooldown - dt);
  c.bravery = Math.max(0, c.bravery - dt);
  c.habituation = Math.max(0, c.habituation - dt / HABITUATION_DECAY);

  // Needs rise except the one being serviced.
  if (c.state !== 'feed') c.needs.hunger = Math.min(1, c.needs.hunger + n.hungerRate * dt);
  if (c.state !== 'drink') c.needs.thirst = Math.min(1, c.needs.thirst + n.thirstRate * dt);
  if (c.state !== 'rest') c.needs.fatigue = Math.min(1, c.needs.fatigue + n.fatigueRate * dt * (c.state === 'flee' ? 3 : 1));

  let threat = nearestThreat(c, threats);
  if (threat) c.threatPos = { ...threat.t.pos };
  // Bravery/habituation only filters reactions of calm animals; a fleeing animal keeps tracking its pursuer.
  if (threat && c.bravery > 0 && CALM.has(c.state) && threat.d >= sp.senses.detectRange * 0.5) threat = null;

  if (threat && CALM.has(c.state)) {
    if (c.state === 'stalk' || c.state === 'hunt_attempt' || c.state === 'investigate') c.huntCooldown = Math.max(c.huntCooldown, INTERRUPTED_HUNT_COOLDOWN);
    c.quarry = null;
    if (threat.d < sp.senses.detectRange * 0.5) setState(c, 'flee');
    else setState(c, 'alert', 0.2 + (1 - sp.senses.alertness) * 0.6);
  }

  switch (c.state) {
    case 'idle':
      c.timer -= dt;
      // Outside active hours: settle down to rest (shelter if any) unless a need is urgent.
      if (c.stateTime >= cooldown && !activeAt(sp, env.hour) && !urgent(c) && can(c, 'seek_rest')) {
        c.target = env.shelterNear(sp.shelter ?? [], c.pos, SEARCH_RANGE) ?? { ...c.pos };
        setState(c, 'seek_rest');
        break;
      }
      if (c.stateTime >= cooldown && (choosePredation(c, creatures, rand) || chooseNeed(c, env, rand) || (c.timer <= 0 && pickRoam(c, env, rand)))) break;
      if (c.timer <= 0) c.timer = 1;
      break;
    case 'roam':
      if (!c.target || travel(c, c.target, sp.movement.walkSpeed, dt, env) || c.stuck > 0.5 || c.stateTime > MAX_ROAM_SECONDS) setState(c, 'idle', 1.5 + rand() * 2.5);
      break;
    case 'seek_food': case 'seek_water': case 'seek_rest': {
      const next = c.state === 'seek_food' ? 'feed' : c.state === 'seek_water' ? 'drink' : 'rest';
      if (c.target && travel(c, c.target, sp.movement.walkSpeed, dt, env)) setState(c, next);
      else if (!c.target || c.stuck > 1.5 || c.stateTime > MAX_SEEK_SECONDS) setState(c, 'idle', 1);
      break;
    }
    case 'feed': {
      const eaten = Math.min(c.needs.hunger, rec.feed * dt);
      c.needs.hunger -= eaten;
      // Eating depletes the source; when it runs low the animal stops and looks elsewhere.
      let ranOut = false;
      if (c.foodSource && env.food) {
        env.food.deplete(c.foodSource, eaten * env.food.cfg.depletionFactor * (sp.forageImpact ?? 1));
        ranOut = env.food.stockOf(c.foodSource) < env.food.cfg.minFood;
      }
      if (c.needs.hunger <= SATISFIED || ranOut) { c.home = { ...c.pos }; c.foodSource = null; setState(c, 'idle', 1 + rand() * 2); }
      break;
    }
    case 'drink':
      c.needs.thirst = Math.max(0, c.needs.thirst - rec.drink * dt);
      if (c.needs.thirst <= SATISFIED) { c.home = { ...c.pos }; setState(c, 'idle', 1 + rand() * 2); }
      break;
    case 'rest':
      c.needs.fatigue = Math.max(0, c.needs.fatigue - rec.rest * dt);
      // Keep resting through inactive hours; wake when active again or a need turns urgent.
      if (c.needs.fatigue <= SATISFIED && (activeAt(sp, env.hour) || urgent(c))) { c.home = { ...c.pos }; setState(c, 'idle', 1 + rand() * 2); }
      break;
    case 'investigate':
      // Curious approach toward prey; lose interest after a few seconds.
      c.timer -= dt;
      if (!c.target || travel(c, c.target, sp.movement.walkSpeed, dt, env) || c.timer <= 0 || c.stuck > 1) { c.quarry = null; c.huntCooldown = 8; setState(c, 'idle', 2); }
      break;
    case 'stalk': {
      const h = sp.hunting!, q = c.quarry;
      if (!q || dist(c.pos, q.pos) > h.giveUpDistance) { endHunt(c, cooldown); break; }
      // Pounce when close, or chase at once if the prey has bolted.
      if (dist(c.pos, q.pos) <= h.pounceRange || q.state === 'flee') { setState(c, 'hunt_attempt', h.chaseSeconds); break; }
      travel(c, q.pos, sp.movement.walkSpeed * h.stalkSpeedFactor, dt, env);
      if (c.stuck > 2) endHunt(c, cooldown);
      break;
    }
    case 'hunt_attempt': {
      const h = sp.hunting!, q = c.quarry;
      c.timer -= dt;
      if (!q || c.timer <= 0 || dist(c.pos, q.pos) > h.giveUpDistance) { endHunt(c, cooldown); break; }
      travel(c, q.pos, sp.movement.runSpeed, dt, env);
      // Prey dodges at the last moment: hunt ends safely, both resume normal behavior.
      if (dist(c.pos, q.pos) <= DODGE_DISTANCE) endHunt(c, cooldown);
      break;
    }
    case 'alert':
      c.timer -= dt;
      if (c.timer <= 0) setState(c, threat || (c.threatPos && dist(c.pos, c.threatPos) < sp.senses.fleeDistance) ? 'flee' : 'return', cooldown);
      break;
    case 'flee': {
      const src = threat?.t.pos ?? c.threatPos;
      if (!src || (!threat && dist(c.pos, src) >= sp.senses.fleeDistance) || (threat && threat.d >= sp.senses.fleeDistance)) { endFlee(c, cooldown); break; }
      // Cornered or pursued too long: stop running and hold ground unless the threat comes close.
      if (c.stateTime > MAX_FLEE_SECONDS) { endFlee(c, cooldown); break; }
      const dx = c.pos.x - src.x, dy = c.pos.y - src.y, d = Math.hypot(dx, dy) || 1;
      const before = { ...c.pos }, step = sp.movement.runSpeed * dt;
      c.pos.x += (dx / d) * step; c.pos.y += (dy / d) * step;
      settle(c, env, before);
      // Cornered (bounds/obstacle): slide perpendicular, choosing a consistent side.
      if (dist(before, c.pos) < step * 0.3) {
        const side = (c.id.charCodeAt(c.id.length - 1) & 1) ? 1 : -1;
        const mid = { ...c.pos };
        c.pos.x += (-dy / d) * step * side; c.pos.y += (dx / d) * step * side;
        settle(c, env, mid);
      }
      break;
    }
    case 'return':
      c.timer -= dt;
      if (c.timer <= 0) { c.home = { ...c.pos }; setState(c, 'idle', 1 + rand() * 2); }
      break;
  }
}
