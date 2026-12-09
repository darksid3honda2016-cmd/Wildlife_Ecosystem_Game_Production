import { createCreature } from './creature';
import type { World } from './world';
import { completeRestoration, restorationProgress } from './world';
import type { CreatureState } from './creature';

/**
 * Versioned, engine-agnostic save format (documented in Docs/DATA_SCHEMA.md).
 * Stores only plain data keyed by stable ids — never object references.
 */
export const SAVE_VERSION = 1;

export interface SaveData {
  saveVersion: number;
  worldId: string;
  savedAt: string;
  time: number;
  player: { x: number; y: number };
  inventory: Record<string, number>;
  vitals?: Record<string, number>; campfires?: { x: number; y: number; t: number }[]; tools?: Record<string, number>;
  gathered: Record<string, number>;
  resources: Record<string, number>;
  plantings: Record<string, { x: number; y: number; t?: number }[]>;
  built: string[];
  objective: number;
  observeTime: number;
  discovered: string[];
  seenSpecies: string[];
  metrics: World['metrics'];
  creatures: { id: string; kind?: string; x: number; y: number; hunger: number; thirst: number; fatigue: number }[];
  /** Optional (absent in older saves = everything full). */
  food?: { objects: Record<string, number>; grass: Record<string, number> };
}

export function serialize(w: World): SaveData {
  return {
    saveVersion: SAVE_VERSION,
    worldId: w.def.id,
    savedAt: new Date().toISOString(),
    time: w.time,
    player: { x: w.player.x, y: w.player.y },
    inventory: { ...w.inventory },
    vitals: { ...w.vitals }, campfires: w.campfires.map(f => ({ ...f })), tools: { ...w.tools },
    gathered: { ...w.gathered },
    resources: Object.fromEntries(w.resources.map(r => [r.id, r.amount])),
    plantings: structuredClone(w.plantings),
    built: [...w.built],
    objective: w.objective,
    observeTime: w.observeTime,
    discovered: [...w.discovered],
    seenSpecies: [...w.seenSpecies],
    metrics: structuredClone(w.metrics),
    food: { objects: Object.fromEntries([...w.food.objects].map(([i, v]) => [String(i), v])), grass: Object.fromEntries(w.food.grass) },
    creatures: w.creatures.map(c => ({ id: c.id, kind: c.species.id, x: c.pos.x, y: c.pos.y, ...c.needs })),
  };
}

const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});
const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const counts = (v: unknown) => Object.fromEntries(Object.entries(obj(v)).filter(([, n]) => typeof n === 'number' && Number.isFinite(n) && n >= 0)) as Record<string, number>;
const pt = (v: unknown) => { const o = obj(v); return Number.isFinite(o.x) && Number.isFinite(o.y) ? { x: o.x as number, y: o.y as number } : null; };

export type LoadResult = { ok: true } | { ok: false; reason: string };

/**
 * Apply save data onto a freshly created world. Tolerates missing/extra fields;
 * rejects wrong world or newer save versions. Unknown ids are ignored.
 */
export function applySave(w: World, raw: unknown): LoadResult {
  const d = obj(raw);
  if (typeof d.saveVersion !== 'number') return { ok: false, reason: 'not a save file' };
  if (d.saveVersion > SAVE_VERSION) return { ok: false, reason: `save version ${d.saveVersion} is newer than supported ${SAVE_VERSION}` };
  if (d.worldId !== w.def.id) return { ok: false, reason: `save is for world '${String(d.worldId)}'` };

  w.time = num(d.time, 0);
  const p = pt(d.player);
  if (p && !w.env.blocked(p, 0.45)) { w.player = p; w.companionPos = { x: p.x - 1, y: p.y - 1 }; }
  w.inventory = counts(d.inventory);
  w.gathered = counts(d.gathered);
  const res = counts(d.resources);
  for (const r of w.resources) if (r.id in res) r.amount = Math.min(res[r.id], w.def.resources.find(x => x.id === r.id)?.amount ?? res[r.id]);

  for (const [zoneId, list] of Object.entries(obj(d.plantings))) {
    const z = w.def.zones.find(z => z.id === zoneId && z.restoration);
    if (!z || !Array.isArray(list)) continue;
    // Planting time t is optional (older saves): missing = fully grown.
    w.plantings[zoneId] = list.map(q => { const p = pt(q); return p ? { ...p, t: num(obj(q).t, -1e9) } : null; })
      .filter((q): q is { x: number; y: number; t: number } => !!q).slice(0, z.restoration!.steps);
  }
  // Re-derive completion effects (flowers) for zones already fully grown.
  for (const z of w.def.zones) if (z.restoration && restorationProgress(w, z.id) >= 1) completeRestoration(w, z, true);
  w.built = strs(d.built).filter(id => w.def.buildSites.some(s => s.id === id));
  w.objective = Math.max(0, Math.min(w.def.objectives.length, Math.floor(num(d.objective, 0))));
  w.observeTime = num(d.observeTime, 0);
  w.discovered = strs(d.discovered);
  w.seenSpecies = strs(d.seenSpecies);
  const m = obj(d.metrics);
  const vt = obj(d.vitals);
  if (d.vitals) {
    const V = (k: string, dflt: number) => Math.min(100, Math.max(0, num(vt[k], dflt)));
    w.vitals = { health: V('health', 100) || 60, hunger: V('hunger', 100), thirst: V('thirst', 100), energy: V('energy', 100), temp: V('temp', 60) };
  }
  if (Array.isArray(d.campfires)) for (const raw of d.campfires) { const q = pt(raw); if (q) w.campfires.push({ x: q.x, y: q.y, t: num(obj(raw).t, -1e9) }); }
  for (const [k, v] of Object.entries(obj(d.tools))) if (['axe', 'pickaxe', 'shovel', 'spear', 'rod', 'bow'].includes(k) && Number.isFinite(v)) w.tools[k] = Math.min(100, Math.max(1, v as number));
  w.metrics = { firstSeen: counts(m.firstSeen), objectiveAt: counts(m.objectiveAt), recoveries: num(m.recoveries, 0) };

  const food = obj(d.food);
  for (const [k, v] of Object.entries(obj(food.objects))) { const i = Number(k); if (Number.isInteger(i) && i >= 0 && i < w.def.objects.length && Number.isFinite(v)) w.food.objects.set(i, Math.min(1, Math.max(0, v as number))); }
  for (const [k, v] of Object.entries(obj(food.grass))) if (/^-?\d+,-?\d+$/.test(k) && Number.isFinite(v)) w.food.grass.set(k, Math.min(1, Math.max(0, v as number)));
  if (Array.isArray(d.creatures)) {
    // Population changes: drop animals absent from the save, recreate saved ones (born/wandered in) by kind.
    const saved = d.creatures.map(obj);
    if (saved.every(s => typeof s.kind === 'string')) w.creatures = w.creatures.filter(c => saved.some(s => s.id === c.id));
    for (const s of saved) {
      const sp = w.speciesDefs.find(x => x.id === s.kind);
      if (typeof s.id === 'string' && sp && !w.creatures.some(c => c.id === s.id)) w.creatures.push(createCreature(s.id, sp, { x: 0, y: 0 }));
    }
  }
  if (Array.isArray(d.creatures)) for (const raw of d.creatures) {
    const s = obj(raw), c = w.creatures.find(c => c.id === s.id);
    const q = pt(s);
    if (!c || !q) continue;
    if (c.species.movement.flies || !w.env.blocked(q, 0.15)) { c.pos = q; c.home = { ...q }; }
    const clamp = (v: unknown, dflt: number) => Math.min(1, Math.max(0, num(v, dflt)));
    c.needs = { hunger: clamp(s.hunger, c.needs.hunger), thirst: clamp(s.thirst, c.needs.thirst), fatigue: clamp(s.fatigue, c.needs.fatigue) };
    c.state = 'idle' as CreatureState; c.target = null; c.timer = 1;
  }
  w.events.length = 0;
  return { ok: true };
}
