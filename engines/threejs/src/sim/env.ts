import type { Vec2 } from './types';
import type { WorldDef, ZoneDef } from './worldDef';
import { inShape, pushOutOfCircle } from './geometry';

export interface Bounds { minX: number; minY: number; maxX: number; maxY: number }

/** Static collision/zone queries shared by player and creatures. */
export interface Env {
  bounds: Bounds;
  /** Resolve a circle out of blockers and into bounds. Mutates p. */
  resolve(p: Vec2, r: number): void;
  blocked(p: Vec2, r: number): boolean;
  zoneAt(p: Vec2): ZoneDef | null;
}

export function openEnv(bounds: Bounds): Env {
  return {
    bounds,
    resolve(p, r) { clampBounds(p, r, bounds); },
    blocked: () => false,
    zoneAt: () => null,
  };
}

function clampBounds(p: Vec2, r: number, b: Bounds) {
  p.x = Math.min(b.maxX - r, Math.max(b.minX + r, p.x));
  p.y = Math.min(b.maxY - r, Math.max(b.minY + r, p.y));
}

export function envFromWorld(def: WorldDef): Env {
  const blockers = def.objects.filter(o => o.blocks);
  // Blocking zones: circles only for now (pond). Rect blockers would need box push-out.
  const blockZones = def.zones.filter(z => z.blocksPlayer && z.shape.kind === 'circle');
  // Later zones in the list take priority (paths/degraded drawn over forest).
  const zonesTopFirst = [...def.zones].reverse();
  return {
    bounds: def.bounds,
    resolve(p, r) {
      for (let i = 0; i < 2; i++) {
        for (const o of blockers) pushOutOfCircle(p, r, o.x, o.y, o.r);
        for (const z of blockZones) pushOutOfCircle(p, r, z.shape.x, z.shape.y, z.shape.r!);
      }
      clampBounds(p, r, def.bounds);
    },
    blocked(p, r) {
      return blockers.some(o => Math.hypot(p.x - o.x, p.y - o.y) < r + o.r)
        || blockZones.some(z => inShape(p, z.shape, r));
    },
    zoneAt(p) { return zonesTopFirst.find(z => inShape(p, z.shape)) ?? null; },
  };
}
