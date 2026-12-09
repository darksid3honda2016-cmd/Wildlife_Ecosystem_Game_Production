import type { SpeciesDef, Vec2 } from './types';
import { dist } from './types';
import { createCreature, updateCreature, type Bounds, type Creature } from './creature';
import { makeRng } from './rng';

export interface Resource { id: string; kind: string; pos: Vec2; amount: number }

export const INTERACT_RANGE = 1.5;
export const PLAYER_SPEED = 4;

export interface World {
  bounds: Bounds;
  player: Vec2;
  creatures: Creature[];
  resources: Resource[];
  inventory: Record<string, number>;
  rand: () => number;
  time: number;
}

export function createWorld(species: SpeciesDef[], seed = 1): World {
  const rabbit = species.find(s => s.id === 'rabbit');
  if (!rabbit) throw new Error('rabbit species missing from data');
  return {
    bounds: { minX: -15, minY: -15, maxX: 15, maxY: 15 },
    player: { x: 0, y: -8 },
    creatures: [createCreature('rabbit_1', rabbit, { x: 4, y: 4 })],
    resources: [{ id: 'bush_1', kind: 'berries', pos: { x: -5, y: 2 }, amount: 3 }],
    inventory: {},
    rand: makeRng(seed),
    time: 0,
  };
}

/** move: desired direction, length 0..1. */
export function stepWorld(w: World, dt: number, move: Vec2) {
  w.time += dt;
  const len = Math.hypot(move.x, move.y);
  if (len > 0) {
    const k = Math.min(1, len) / len;
    w.player.x = Math.min(w.bounds.maxX, Math.max(w.bounds.minX, w.player.x + move.x * k * PLAYER_SPEED * dt));
    w.player.y = Math.min(w.bounds.maxY, Math.max(w.bounds.minY, w.player.y + move.y * k * PLAYER_SPEED * dt));
  }
  const threats = [{ kind: 'player', pos: w.player }];
  for (const c of w.creatures) updateCreature(c, dt, threats, w.bounds, w.rand);
}

export function nearbyResource(w: World): Resource | null {
  return w.resources.find(r => r.amount > 0 && dist(r.pos, w.player) <= INTERACT_RANGE) ?? null;
}

export function interact(w: World): boolean {
  const r = nearbyResource(w);
  if (!r) return false;
  r.amount--;
  w.inventory[r.kind] = (w.inventory[r.kind] ?? 0) + 1;
  return true;
}
