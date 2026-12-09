import { describe, it, expect } from 'vitest';
import { SPECIES, WORLDS } from '../src/sim/data';
import { createWorld, stepWorld, act, availableAction, restorationProgress, objectiveStatus, type World } from '../src/sim/world';
import { createCreature, updateCreature } from '../src/sim/creature';
import { makeRng } from '../src/sim/rng';
import { dist } from '../src/sim/types';

const DT = 1 / 30;
const meadow = WORLDS.meadow_01;
const deg = meadow.zones.find(z => z.id === 'degraded_patch')!;
const site = meadow.buildSites[0];
const sp = (id: string) => SPECIES.find(s => s.id === id)!;
const tick = (w: World, s = DT) => stepWorld(w, s, { x: 0, y: 0 });

/** Four planting spots inside the patch, spaced > spacing apart. */
const spots = [0, 1, 2, 3].map(i => ({ x: deg.shape.x + Math.cos(i * Math.PI / 2) * 2.5, y: deg.shape.y + Math.sin(i * Math.PI / 2) * 2.5 }));

const GROW = deg.restoration!.growSeconds ?? 0;

function plantAll(w: World, grow = true) {
  w.inventory.seeds = 4;
  for (const p of spots) { w.player = { ...p }; tick(w); expect(act(w)?.type).toBe('plant'); }
  if (grow) for (let i = 0; i < (GROW + 1) / DT; i++) tick(w);
}

describe('restoration', () => {
  it('plantings grow over growSeconds; completion fires only when fully grown', () => {
    expect(GROW).toBeGreaterThan(0);
    const w = createWorld(SPECIES, meadow, 1);
    plantAll(w, false);
    expect(restorationProgress(w, deg.id)).toBeLessThan(0.05);
    expect(w.restored).toEqual([]);
    expect(availableAction(w)).toBe(null); // nothing left to plant while growing
    for (let i = 0; i < GROW * 0.5 / DT; i++) tick(w);
    expect(restorationProgress(w, deg.id)).toBeGreaterThan(0.4);
    expect(restorationProgress(w, deg.id)).toBeLessThan(0.6);
    expect(w.restored).toEqual([]);
    for (let i = 0; i < (GROW * 0.5 + 1) / DT; i++) tick(w);
    expect(restorationProgress(w, deg.id)).toBe(1);
    expect(w.restored).toEqual([deg.id]);
  });

  it('requires the item, enforces spacing, and progresses per planting', () => {
    const w = createWorld(SPECIES, meadow, 1);
    w.player = { ...spots[0] }; tick(w);
    expect(availableAction(w)).toMatchObject({ type: 'plant', enabled: false, label: 'Need seeds' });
    w.inventory.seeds = 2;
    expect(act(w)?.type).toBe('plant');
    expect(restorationProgress(w, deg.id)).toBe(0); // just planted
    for (let i = 0; i < GROW / 2 / DT; i++) tick(w);
    expect(restorationProgress(w, deg.id)).toBeCloseTo(0.125, 2); // half-grown seedling = half a step
    expect(availableAction(w)).toMatchObject({ enabled: false, label: 'Move to bare ground' });
    expect(act(w)).toBe(null);
    expect(w.inventory.seeds).toBe(1);
  });

  it('full restoration raises habitat suitability and adds flowers', () => {
    const w = createWorld(SPECIES, meadow, 1);
    const before = w.env.suitability(sp('rabbit').habitatPreference, deg.shape);
    const flowersBefore = w.def.objects.filter(o => o.type === 'flowers').length;
    plantAll(w);
    expect(restorationProgress(w, deg.id)).toBe(1);
    expect(w.env.suitability(sp('rabbit').habitatPreference, deg.shape)).toBeGreaterThan(before + 0.25);
    expect(w.def.objects.filter(o => o.type === 'flowers').length).toBe(flowersBefore + 4);
    expect(w.events).toContain('Damaged ground restored!');
    expect(availableAction(w)).toBe(null); // nothing left to plant
  });

  it('does not mutate shared world data', () => {
    const n = meadow.objects.length;
    plantAll(createWorld(SPECIES, meadow, 1));
    expect(meadow.objects.length).toBe(n);
  });

  it('wildlife responds: rabbits roam into the restored patch, butterflies feed there', () => {
    const roamInside = (w: World) => {
      let inside = 0;
      const rand = makeRng(3);
      for (let k = 0; k < 200; k++) {
        const c = createCreature('r', sp('rabbit'), { x: deg.shape.x + deg.shape.r!, y: deg.shape.y }, { hunger: 0, thirst: 0, fatigue: 0 });
        c.stateTime = 99; c.timer = 0;
        updateCreature(c, DT, [], w.env, rand);
        if (c.target && dist(c.target, deg.shape) < deg.shape.r!) inside++;
      }
      return inside;
    };
    const w0 = createWorld(SPECIES, meadow, 1), w1 = createWorld(SPECIES, meadow, 1);
    plantAll(w1);
    expect(roamInside(w1)).toBeGreaterThan(roamInside(w0) * 2 + 10);

    // A hungry butterfly placed in the patch finds the new flowers.
    const b = createCreature('b', sp('butterfly'), { ...deg.shape }, { hunger: 0.9, thirst: 0, fatigue: 0 });
    w1.creatures = [b]; w1.player = { x: 28, y: 18 };
    let fedInPatch = false;
    for (let i = 0; i < 20 / DT; i++) { tick(w1); if (b.state === 'feed' && dist(b.pos, deg.shape) < deg.shape.r!) fedInPatch = true; }
    expect(fedInPatch).toBe(true);
  });
});

describe('observation hide', () => {
  it('needs sticks, consumes them, and hides the player', () => {
    const w = createWorld(SPECIES, meadow, 1);
    w.player = { x: site.x, y: site.y }; tick(w);
    expect(availableAction(w)).toMatchObject({ type: 'build', enabled: false });
    w.inventory.sticks = 5;
    expect(act(w)?.type).toBe('build');
    expect(w.inventory.sticks).toBe(1);
    tick(w);
    expect(w.hidden).toBe(true);
    expect(availableAction(w)).toBe(null);
  });

  it('animals barely notice a hidden player', () => {
    const w = createWorld(SPECIES, meadow, 1);
    w.built.push(site.id);
    const r = createCreature('r', sp('rabbit'), { x: site.x + 5, y: site.y + 1 }, { hunger: 0, thirst: 0, fatigue: 0 });
    w.creatures = [r];
    w.player = { x: site.x, y: site.y };
    for (let i = 0; i < 3 / DT; i++) tick(w);
    expect(['alert', 'flee']).not.toContain(r.state);
    w.player = { x: site.x + 2.5, y: site.y }; // step outside the hide
    for (let i = 0; i < 10; i++) tick(w);
    expect(['alert', 'flee']).toContain(r.state);
  });
});

describe('objective chain (data-driven)', () => {
  it('advances through all objectives in order', () => {
    const w = createWorld(SPECIES, meadow, 1);
    const ids = () => meadow.objectives[w.objective]?.id;
    expect(ids()).toBe('explore');
    for (const id of ['pond', 'landmark_oak', 'degraded_patch']) w.discovered.push(id);
    tick(w); expect(ids()).toBe('species');
    expect(objectiveStatus(w)?.text).toMatch(/still to find/);
    w.seenSpecies.push('rabbit', 'deer', 'fox', 'butterfly');
    tick(w); expect(ids()).toBe('seeds');
    const seedRes = w.resources.filter(r => r.kind === 'seeds');
    for (const r of seedRes) while (r.amount > 0 && (w.gathered.seeds ?? 0) < 4) { w.player = { ...r.pos }; tick(w); act(w); }
    tick(w); expect(ids()).toBe('restore');
    w.inventory.seeds = 4;
    for (const p of spots) { w.player = { ...p }; tick(w); act(w); }
    expect(ids()).toBe('restore');
    expect(objectiveStatus(w)?.text).toMatch(/growing/);
    for (let i = 0; i < (GROW + 1) / DT; i++) tick(w);
    expect(ids()).toBe('sticks');
    for (const r of w.resources.filter(r => r.kind === 'sticks')) while (r.amount > 0) { w.player = { ...r.pos }; tick(w); act(w); }
    tick(w); expect(ids()).toBe('hide');
    w.player = { x: site.x, y: site.y }; tick(w); act(w); tick(w);
    expect(ids()).toBe('watch');
    expect(objectiveStatus(w)?.text).toMatch(/Watch wildlife/);
    const r = createCreature('r', sp('rabbit'), { x: site.x + 6, y: site.y + 2 }, { hunger: 0, thirst: 0, fatigue: 0 });
    w.creatures = [r];
    for (let i = 0; i < 6 / DT; i++) tick(w);
    expect(ids()).toBe('explore2');
    w.discovered.push('reed_pond', 'forest_east'); tick(w); expect(ids()).toBe('species2');
    w.seenSpecies.push('frog', 'heron', 'squirrel', 'owl'); tick(w); expect(ids()).toBe('reeds');
    w.inventory.seeds = 3;
    for (const dx of [-2.2, 0, 2.2]) { w.player = { x: 55 + dx, y: -1 }; tick(w); act(w); }
    for (let i = 0; i < (GROW + 1) / DT; i++) tick(w);
    expect(ids()).toBe('hide2');
    const ps = meadow.buildSites.find(b => b.id === 'pond_hide_site')!;
    w.inventory.sticks = 4; w.player = { x: ps.x, y: ps.y }; tick(w); act(w); tick(w);
    expect(w.objective).toBe(meadow.objectives.length);
    expect(objectiveStatus(w)).toBe(null);
    expect(w.events).toContain('All objectives complete!');
  });

  it('world has enough seeds and sticks to finish the chain', () => {
    const total = (k: string) => meadow.resources.filter(r => r.kind === k).reduce((a, r) => a + r.amount, 0);
    expect(total('seeds')).toBeGreaterThanOrEqual(deg.restoration!.steps);
    expect(total('sticks')).toBeGreaterThanOrEqual(site.cost.sticks!);
  });
});
