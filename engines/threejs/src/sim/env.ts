import type { Vec2 } from './types';
import type { WorldDef, ZoneDef, Habitat } from './worldDef';
import { inShape, pushOutOfCircle } from './geometry';
import { Ecology } from './ecology';

export interface Bounds { minX: number; minY: number; maxX: number; maxY: number }

/** Static collision/zone queries shared by player and creatures. */
export interface Env {
  bounds: Bounds;
  /** Clamp into world bounds only (flying creatures). */
  clamp(p: Vec2, r: number): void;
  /** Habitat values at a point (zone values, with water rising near water). */
  habitatAt(p: Vec2): Required<Habitat>;
  /** 0–1 suitability of a point for a species' habitat preferences. */
  suitability(pref: Record<string, number>, p: Vec2): number;
  /** Resolve a circle out of blockers and into bounds. Mutates p. If still pinched and prev given, restores prev. */
  resolve(p: Vec2, r: number, prev?: Vec2): void;
  blocked(p: Vec2, r: number): boolean;
  zoneAt(p: Vec2): ZoneDef | null;
  /** A reachable feeding spot for this diet within range, or null. */
  foodNear(diet: string[], from: Vec2, range: number, rand: () => number): Vec2 | null;
  /** As foodNear, plus the ecology key of the source (for depletion). */
  foodSource(diet: string[], from: Vec2, range: number, rand: () => number): { pos: Vec2; source: string | null } | null;
  /** Food stocks (null for open test fields: everything full). */
  food: Ecology | null;
  /** Current hour 0–24 (set by world each step; 12 = always-day default for tests). */
  hour: number;
  /** Nearest drinkable shore point within range, or null. */
  waterNear(from: Vec2, range: number): Vec2 | null;
  /** Spot beside the nearest shelter object of the given types within range, or null. */
  shelterNear(types: string[], from: Vec2, range: number): Vec2 | null;
}

/** Which object types/zones satisfy each diet entry. Grass = open meadow ground. */
const DIET_OBJECTS: Record<string, string[]> = { flowers: ['flowers'], browse: ['bush'], nectar: ['flowers'], fruit: ['bush'] };
const NEUTRAL: Required<Habitat> = { food: 0.5, water: 0.5, shelter: 0.5, vegetation: 0.5, safety: 0.5 };
/** Distance (m) over which a water body raises nearby water value. */
const WATER_REACH = 25;

export function suitabilityOf(pref: Record<string, number>, h: Required<Habitat>): number {
  let num = 0, den = 0;
  for (const k of ['food', 'water', 'shelter', 'vegetation', 'safety'] as const) { const w = pref[k] ?? 0; num += w * h[k]; den += w; }
  return den ? num / den : 0;
}
const GRASS_FREE_ZONES = new Set(['water', 'path', 'degraded', 'forest']);

export function openEnv(bounds: Bounds): Env {
  return {
    bounds,
    resolve(p, r) { clampBounds(p, r, bounds); },
    clamp(p, r) { clampBounds(p, r, bounds); },
    habitatAt: () => ({ ...NEUTRAL }),
    suitability: (pref) => suitabilityOf(pref, NEUTRAL),
    blocked: () => false,
    zoneAt: () => null,
    foodNear: () => null,
    foodSource: () => null,
    food: null,
    hour: 12,
    waterNear: () => null,
    shelterNear: () => null,
  };
}

function clampBounds(p: Vec2, r: number, b: Bounds) {
  p.x = Math.min(b.maxX - r, Math.max(b.minX + r, p.x));
  p.y = Math.min(b.maxY - r, Math.max(b.minY + r, p.y));
}

/** Restoration progress 0–1 per zone id (supplied by world state). */
export type ProgressOf = (zoneId: string) => number;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function envFromWorld(def: WorldDef, progressOf: ProgressOf = () => 0): Env {
  const blockers = def.objects.filter(o => o.blocks);
  // Blocking zones: circles only for now (pond). Rect blockers would need box push-out.
  const blockZones = def.zones.filter(z => z.blocksPlayer && z.shape.kind === 'circle');
  // Later zones in the list take priority (paths/degraded drawn over forest).
  const zonesTopFirst = [...def.zones].reverse();
  const waters = def.zones.filter(z => z.type === 'water' && z.shape.kind === 'circle');
  const grassy = (z: ZoneDef | null | undefined) => !z || !GRASS_FREE_ZONES.has(z.type) || (!!z.restoration && progressOf(z.id) >= 1);
  return {
    food: null as Ecology | null,
    hour: 12,
    bounds: def.bounds,
    clamp(p, r) { clampBounds(p, r, def.bounds); },
    habitatAt(p) {
      const z = zonesTopFirst.find(z => inShape(p, z.shape));
      const type = z?.type ?? def.baseZone;
      const h = { ...NEUTRAL, ...def.zoneDefaults[type], ...z?.habitat };
      // Grazed grass lowers local food value (40% floor: cover and seeds remain).
      if (this.food && grassy(z)) h.food *= 0.4 + 0.6 * this.food.grassAt(p);
      if (z?.restoration) {
        const t = progressOf(z.id), to = { ...def.zoneDefaults.meadow, ...z.restoration.restoredHabitat };
        for (const k of ['food', 'water', 'shelter', 'vegetation', 'safety'] as const) h[k] = lerp(h[k], to[k] ?? h[k], t);
      }
      for (const w of waters) {
        const d = Math.max(0, Math.hypot(p.x - w.shape.x, p.y - w.shape.y) - (w.shape.r ?? 0));
        h.water = Math.max(h.water, 1 - d / WATER_REACH);
      }
      return h;
    },
    suitability(pref, p) { return suitabilityOf(pref, this.habitatAt(p)); },
    resolve(p, r, prev) {
      for (let i = 0; i < 4; i++) {
        let moved = false;
        for (const o of blockers) moved = pushOutOfCircle(p, r, o.x, o.y, o.r) || moved;
        for (const z of blockZones) moved = pushOutOfCircle(p, r, z.shape.x, z.shape.y, z.shape.r!) || moved;
        clampBounds(p, r, def.bounds);
        if (!moved) break;
      }
      // Pinched between obstacles and/or the map edge: stay where we were.
      if (prev && this.blocked(p, r - 0.01)) { p.x = prev.x; p.y = prev.y; }
    },
    blocked(p, r) {
      return blockers.some(o => Math.hypot(p.x - o.x, p.y - o.y) < r + o.r)
        || blockZones.some(z => inShape(p, z.shape, r));
    },
    zoneAt(p) { return zonesTopFirst.find(z => inShape(p, z.shape)) ?? null; },
    foodNear(diet, from, range, rand) { return this.foodSource(diet, from, range, rand)?.pos ?? null; },
    foodSource(diet, from, range, rand) {
      // Hysteresis: feeding stops below minFood, but a source must regrow to 2× minFood before it is chosen again.
      const min = (this.food?.cfg.minFood ?? 0) * 2;
      const types = new Set(diet.flatMap(d => DIET_OBJECTS[d] ?? []));
      let best: { pos: Vec2; source: string | null } | null = null, bd = range;
      def.objects.forEach((o, i) => {
        if (!types.has(o.type) || (this.food && this.food.objectStock(i) < min)) return;
        const d = Math.hypot(o.x - from.x, o.y - from.y);
        if (d < bd) { const spot = beside(o, from, o.blocks ? o.r + 0.4 : 0); if (!this.blocked(spot, 0.3)) { best = { pos: spot, source: Ecology.objectKey(i) }; bd = d; } }
      });
      if (best) return best;
      const mousing = diet.includes('small_prey');
      if (diet.includes('grass') || mousing) {
        for (let i = 0; i < 12; i++) {
          const a = rand() * Math.PI * 2, r = 2 + rand() * (range - 2);
          const p = { x: from.x + Math.cos(a) * r, y: from.y + Math.sin(a) * r };
          if (p.x < def.bounds.minX + 1 || p.x > def.bounds.maxX - 1 || p.y < def.bounds.minY + 1 || p.y > def.bounds.maxY - 1) continue;
          if (!grassy(this.zoneAt(p)) || this.blocked(p, 0.4)) continue;
          // Small prey (voles/insects) foraged in open grass off-screen: no grass depletion.
          if (mousing) return { pos: p, source: null };
          if (!this.food || this.food.grassAt(p) >= min) return { pos: p, source: this.food?.grassKey(p) ?? null };
        }
      }
      return null;
    },
    waterNear(from, range) {
      let best: Vec2 | null = null, bd = range;
      for (const z of def.zones) {
        if (z.type !== 'water' || z.shape.kind !== 'circle') continue;
        const s = z.shape, d = Math.hypot(from.x - s.x, from.y - s.y) - (s.r ?? 0);
        if (d < bd) { best = beside({ x: s.x, y: s.y }, from, (s.r ?? 0) + 0.45); bd = d; }
      }
      return best;
    },
    shelterNear(types, from, range) {
      let best: Vec2 | null = null, bd = range;
      for (const o of def.objects) {
        if (!types.includes(o.type)) continue;
        const d = Math.hypot(o.x - from.x, o.y - from.y);
        if (d < bd) { const spot = beside(o, from, o.r + 0.45); if (!this.blocked(spot, 0.3)) { best = spot; bd = d; } }
      }
      return best;
    },
  };
}

/** Point at `offset` from object center, on the side facing `from`. */
function beside(o: { x: number; y: number }, from: Vec2, offset: number): Vec2 {
  const dx = from.x - o.x, dy = from.y - o.y, d = Math.hypot(dx, dy) || 1;
  return { x: o.x + dx / d * offset, y: o.y + dy / d * offset };
}
