import { describe, it, expect } from 'vitest';
import { SPECIES, WORLDS } from '../src/sim/data';
import { createWorld, stepWorld, act, restorationProgress, LOD_FULL_RANGE, type World } from '../src/sim/world';
import { serialize, applySave, SAVE_VERSION } from '../src/sim/save';
import { createCreature } from '../src/sim/creature';
import { dist } from '../src/sim/types';

const DT = 1 / 30;
const meadow = WORLDS.meadow_01;
const deg = meadow.zones.find(z => z.id === 'degraded_patch')!;
const fresh = () => createWorld(SPECIES, meadow, 42);
const tick = (w: World) => stepWorld(w, DT, { x: 0, y: 0 });

function progressed(): World {
  const w = fresh();
  for (const id of ['pond', 'landmark_oak', 'degraded_patch']) w.discovered.push(id);
  w.inventory = { seeds: 4, sticks: 2 }; w.gathered = { seeds: 4, sticks: 2 };
  w.resources[0].amount = 1;
  for (let i = 0; i < 4; i++) { w.player = { x: deg.shape.x + Math.cos(i * 1.57) * 2.5, y: deg.shape.y + Math.sin(i * 1.57) * 2.5 }; tick(w); act(w); }
  for (let i = 0; i < ((deg.restoration!.growSeconds ?? 0) + 1) / DT; i++) tick(w);
  w.player = { x: 3, y: -15 };
  return w;
}

describe('save / load', () => {
  it('round-trips progress through JSON', () => {
    const a = progressed();
    const data = JSON.parse(JSON.stringify(serialize(a)));
    const b = fresh();
    expect(applySave(b, data)).toEqual({ ok: true });
    expect(b.player).toEqual(a.player);
    expect(b.inventory).toEqual(a.inventory);
    expect(b.gathered).toEqual(a.gathered);
    expect(b.resources[0].amount).toBe(1);
    expect(b.objective).toBe(a.objective);
    expect(restorationProgress(b, deg.id)).toBe(1);
    // Restoration flowers are re-derived on load (not duplicated).
    expect(b.def.objects.filter(o => o.type === 'flowers').length).toBe(a.def.objects.filter(o => o.type === 'flowers').length);
    expect(b.seenSpecies).toEqual(a.seenSpecies);
    for (const c of a.creatures) {
      const d = b.creatures.find(x => x.id === c.id)!;
      expect(dist(d.pos, c.pos)).toBeLessThan(1e-9);
      expect(d.needs.hunger).toBeCloseTo(c.needs.hunger);
    }
    expect(b.events).toEqual([]);
  });

  it('saves mid-growth and keeps growing after load', () => {
    const a = fresh();
    a.inventory.seeds = 4;
    for (let i = 0; i < 4; i++) { a.player = { x: deg.shape.x + Math.cos(i * 1.57) * 2.5, y: deg.shape.y + Math.sin(i * 1.57) * 2.5 }; tick(a); act(a); }
    for (let i = 0; i < 5 / DT; i++) tick(a);
    const pa = restorationProgress(a, deg.id);
    expect(pa).toBeGreaterThan(0); expect(pa).toBeLessThan(1);
    const b = fresh();
    applySave(b, JSON.parse(JSON.stringify(serialize(a))));
    expect(restorationProgress(b, deg.id)).toBeCloseTo(pa, 5);
    expect(b.restored).toEqual([]);
    for (let i = 0; i < 30 / DT; i++) tick(b);
    expect(restorationProgress(b, deg.id)).toBe(1);
    expect(b.restored).toEqual([deg.id]);
  });

  it('older saves without planting times load as fully grown', () => {
    const b = fresh();
    applySave(b, { saveVersion: 1, worldId: 'meadow_01', plantings: { degraded_patch: [0, 1, 2, 3].map(i => ({ x: deg.shape.x + Math.cos(i * 1.57) * 2.5, y: deg.shape.y + Math.sin(i * 1.57) * 2.5 })) } });
    expect(restorationProgress(b, deg.id)).toBe(1);
    expect(b.restored).toEqual([deg.id]);
  });

  it('rejects wrong world, newer version, and non-saves', () => {
    const data = serialize(progressed());
    expect(applySave(fresh(), { ...data, worldId: 'other' }).ok).toBe(false);
    expect(applySave(fresh(), { ...data, saveVersion: SAVE_VERSION + 1 }).ok).toBe(false);
    expect(applySave(fresh(), 'garbage').ok).toBe(false);
    expect(applySave(fresh(), null).ok).toBe(false);
  });

  it('tolerates missing and malformed fields without crashing', () => {
    const w = fresh();
    const r = applySave(w, {
      saveVersion: 1, worldId: 'meadow_01',
      player: { x: 'NaN' }, inventory: { seeds: -5, sticks: 2, bogus: 'x' }, resources: { berry_bush_1: 999, nope: 1 },
      plantings: { degraded_patch: [{ x: 1 }, { x: -4, y: -12 }], not_a_zone: [] },
      built: ['hide_site', 'fake'], objective: 999, creatures: [{ id: 'rabbit_1', x: Infinity, y: 0 }, 'junk'],
    });
    expect(r.ok).toBe(true);
    expect(w.player).toEqual({ x: 0, y: -16 }); // spawn kept
    expect(w.inventory).toEqual({ sticks: 2 });
    expect(w.resources.find(x => x.id === 'berry_bush_1')!.amount).toBe(3); // clamped to max
    expect(w.plantings.degraded_patch.length).toBe(1);
    expect(w.built).toEqual(['hide_site']);
    expect(w.objective).toBe(meadow.objectives.length);
    for (let i = 0; i < 60; i++) tick(w); // still simulates
    for (const c of w.creatures) expect(Number.isFinite(c.pos.x)).toBe(true);
  });

  it('ignores a saved position inside an obstacle', () => {
    const oak = meadow.objects.find(o => o.type === 'landmark_oak')!;
    const w = fresh();
    applySave(w, { ...serialize(fresh()), player: { x: oak.x, y: oak.y } });
    expect(w.player).toEqual({ x: 0, y: -16 });
  });
});

describe('simulation LOD + robustness', () => {
  it('distant calm creatures run at reduced tier, nearby at full', () => {
    const w = fresh();
    w.player = { x: -28, y: -18 };
    tick(w);
    for (const c of w.creatures) {
      const far = dist(c.pos, w.player) > LOD_FULL_RANGE;
      if (far && !['alert', 'flee', 'stalk', 'hunt_attempt', 'investigate'].includes(c.state)) expect(c.tier, c.id).toBe('reduced');
      if (!far) expect(c.tier, c.id).toBe('full');
    }
  });

  it('reduced tier still advances needs at the same overall rate', () => {
    const a = fresh(), b = fresh();
    a.player = { x: -28, y: -18 }; b.player = { x: -28, y: -18 };
    const ca = createCreature('rabbit_x', SPECIES[0], { x: 25, y: 15 }, { hunger: 0, thirst: 0, fatigue: 0 });
    a.creatures = [ca];
    for (let i = 0; i < 90; i++) tick(a);
    expect(ca.tier).toBe('reduced');
    expect(ca.needs.thirst).toBeCloseTo(SPECIES[0].needs.thirstRate * 3, 2);
  });

  it('recovers a creature from invalid (NaN) state', () => {
    const w = fresh();
    w.creatures[0].pos = { x: NaN, y: 0 };
    w.player = { ...w.creatures[0].home };
    tick(w);
    expect(Number.isFinite(w.creatures[0].pos.x)).toBe(true);
    expect(w.metrics.recoveries).toBe(1);
  });

  it('records species discovery and objective timing', () => {
    const w = fresh();
    const r = w.creatures.find(c => c.species.id === 'rabbit')!;
    w.player = { x: r.pos.x + 3, y: r.pos.y };
    tick(w);
    expect(w.seenSpecies).toContain('rabbit');
    expect(w.metrics.firstSeen.rabbit).toBeGreaterThan(0);
    expect(w.events.some(e => e === 'Discovered: Rabbit')).toBe(true);
  });

  it('performance: 10x creature count stays well under frame budget', () => {
    const w = fresh();
    const base = [...w.creatures];
    for (let k = 0; k < 9; k++) for (const c of base) {
      const p = { x: c.pos.x + (k % 3) - 1, y: c.pos.y + Math.floor(k / 3) - 1 };
      if (c.species.movement.flies || !w.env.blocked(p, 0.3)) w.creatures.push(createCreature(`${c.id}_${k}`, c.species, p));
    }
    expect(w.creatures.length).toBeGreaterThan(90);
    for (let i = 0; i < 60; i++) tick(w); // warm up
    const t0 = performance.now(), N = 300;
    for (let i = 0; i < N; i++) stepWorld(w, DT, { x: Math.sin(i * 0.05), y: Math.cos(i * 0.05) });
    const ms = (performance.now() - t0) / N;
    console.log(`[perf] ${w.creatures.length} creatures: ${ms.toFixed(3)} ms/step`);
    expect(ms).toBeLessThan(4); // 30 Hz sim on desktop Node; phone budget checked on device
  });
});
