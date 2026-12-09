import type { SpeciesDef, Vec2 } from './types';
import { dist } from './types';

export type CreatureState = 'idle' | 'roam' | 'alert' | 'flee' | 'return';

export interface Bounds { minX: number; minY: number; maxX: number; maxY: number }

export interface Creature {
  id: string;
  species: SpeciesDef;
  pos: Vec2;
  home: Vec2;
  state: CreatureState;
  stateTime: number;
  target: Vec2 | null;
  timer: number;
  /** Count of state changes; used by tests to detect thrashing. */
  transitions: number;
}

export interface ThreatSource { kind: string; pos: Vec2 }

const HOME_RADIUS = 6;

export function createCreature(id: string, species: SpeciesDef, pos: Vec2): Creature {
  return { id, species, pos: { ...pos }, home: { ...pos }, state: 'idle', stateTime: 0, target: null, timer: 2, transitions: 0 };
}

function setState(c: Creature, s: CreatureState, timer = 0) {
  if (c.state === s) return;
  c.state = s; c.stateTime = 0; c.timer = timer; c.transitions++;
}

function moveToward(c: Creature, to: Vec2, speed: number, dt: number): boolean {
  const dx = to.x - c.pos.x, dy = to.y - c.pos.y, d = Math.hypot(dx, dy);
  const step = speed * dt;
  if (d <= step) { c.pos.x = to.x; c.pos.y = to.y; return true; }
  c.pos.x += (dx / d) * step; c.pos.y += (dy / d) * step;
  return false;
}

function clamp(c: Creature, b: Bounds) {
  c.pos.x = Math.min(b.maxX, Math.max(b.minX, c.pos.x));
  c.pos.y = Math.min(b.maxY, Math.max(b.minY, c.pos.y));
}

/** Nearest threat inside detect range, if any. */
function nearestThreat(c: Creature, threats: ThreatSource[]): { t: ThreatSource; d: number } | null {
  const kinds = c.species.threats ?? [];
  let best: { t: ThreatSource; d: number } | null = null;
  for (const t of threats) {
    if (!kinds.includes(t.kind)) continue;
    const d = dist(c.pos, t.pos);
    if (d <= c.species.senses.detectRange && (!best || d < best.d)) best = { t, d };
  }
  return best;
}

/**
 * Idle ↔ roam baseline; threat → alert → flee → return (calm) → idle.
 * stateCooldownSeconds gates non-threat transitions to prevent thrashing.
 */
export function updateCreature(c: Creature, dt: number, threats: ThreatSource[], bounds: Bounds, rand: () => number) {
  const sp = c.species;
  const cooldown = sp.stateCooldownSeconds ?? 1;
  c.stateTime += dt;
  const threat = nearestThreat(c, threats);

  // Threat interrupt from calm states.
  if (threat && (c.state === 'idle' || c.state === 'roam' || c.state === 'return')) {
    if (threat.d < sp.senses.detectRange * 0.5) setState(c, 'flee');
    else setState(c, 'alert', 0.2 + (1 - sp.senses.alertness) * 0.6);
  }

  switch (c.state) {
    case 'idle':
      c.timer -= dt;
      if (c.timer <= 0 && c.stateTime >= cooldown) {
        const a = rand() * Math.PI * 2, r = rand() * HOME_RADIUS;
        c.target = { x: c.home.x + Math.cos(a) * r, y: c.home.y + Math.sin(a) * r };
        setState(c, 'roam');
      }
      break;
    case 'roam':
      if (c.target && moveToward(c, c.target, sp.movement.walkSpeed, dt)) setState(c, 'idle', 1.5 + rand() * 2.5);
      break;
    case 'alert':
      c.timer -= dt;
      if (!threat) setState(c, 'return', cooldown);
      else if (c.timer <= 0) setState(c, 'flee');
      break;
    case 'flee': {
      const src = threat?.t.pos ?? nearestAny(c, threats);
      if (!src || dist(c.pos, src) >= sp.senses.fleeDistance) { setState(c, 'return', cooldown); break; }
      const dx = c.pos.x - src.x, dy = c.pos.y - src.y, d = Math.hypot(dx, dy) || 1;
      const before = { ...c.pos };
      c.pos.x += (dx / d) * sp.movement.runSpeed * dt;
      c.pos.y += (dy / d) * sp.movement.runSpeed * dt;
      clamp(c, bounds);
      // Cornered against bounds: slide along the edge.
      if (dist(before, c.pos) < sp.movement.runSpeed * dt * 0.2) {
        c.pos.x += (-dy / d) * sp.movement.runSpeed * dt; c.pos.y += (dx / d) * sp.movement.runSpeed * dt;
      }
      break;
    }
    case 'return':
      c.timer -= dt;
      if (c.timer <= 0) { c.home = { ...c.pos }; setState(c, 'idle', 1 + rand() * 2); }
      break;
  }
  clamp(c, bounds);
}

function nearestAny(c: Creature, threats: ThreatSource[]): Vec2 | null {
  const kinds = c.species.threats ?? [];
  let best: Vec2 | null = null, bd = Infinity;
  for (const t of threats) if (kinds.includes(t.kind)) { const d = dist(c.pos, t.pos); if (d < bd) { bd = d; best = t.pos; } }
  return best;
}
