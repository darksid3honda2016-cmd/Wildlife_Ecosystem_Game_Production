import { describe, it, expect } from 'vitest';
import { SPECIES, WORLDS } from '../src/sim/data';
import { createWorld, stepWorld, type World } from '../src/sim/world';
import { createCreature } from '../src/sim/creature';
import { serialize, applySave } from '../src/sim/save';
import { makeRng } from '../src/sim/rng';

// Mirrors engines/godot/Tests/EcologyTests.cs.
const DT = 1 / 30;
const meadow = WORLDS.meadow_01;
const sp = (id: string) => SPECIES.find(s => s.id === id)!;
const fresh = () => createWorld(SPECIES, meadow, 7);
const hungry = { hunger: 1, thirst: 0, fatigue: 0 };
const run = (w: World, s: number, f?: () => void) => { for (let i = 0; i < s / DT; i++) { stepWorld(w, DT, { x: 0, y: 0 }); f?.(); } };

describe('ecology: food depletion + regrowth', () => {
  it('config comes from world data', () => {
    const c = fresh().food.cfg;
    expect(c.minFood).toBeGreaterThan(0); expect(c.depletionFactor).toBeGreaterThan(0); expect(c.regrowPerSecond.grass).toBeGreaterThan(0);
  });

  it('feeding depletes the source; animal moves on when it runs out', () => {
    const w = fresh();
    const r = createCreature('r', sp('rabbit'), { x: 6, y: -6 }, hungry);
    w.creatures = [r]; w.player = { x: -28, y: 18 };
    const sources = new Set<string>();
    run(w, 60, () => { if (r.state === 'feed' && r.foodSource) { sources.add(r.foodSource); r.needs.hunger = 1; } });
    expect(sources.size).toBeGreaterThanOrEqual(2);
    for (const s of sources) expect(w.food.stockOf(s)).toBeLessThan(1);
    expect(r.transitions / 60).toBeLessThan(0.5);
  });

  it('depleted sources are skipped', () => {
    const w = fresh();
    const a = w.env.foodSource(sp('rabbit').diet, { x: 6, y: -6 }, 18, makeRng(1))!;
    w.food.deplete(a.source!, 1);
    const b = w.env.foodSource(sp('rabbit').diet, { x: 6, y: -6 }, 18, makeRng(1))!;
    expect(b.source).not.toBe(a.source);
  });

  it('stocks regrow to full and are forgotten', () => {
    const w = fresh();
    const key = w.food.grassKey({ x: 6, y: -6 });
    w.food.deplete(key, 0.8);
    expect(w.food.stockOf(key)).toBeCloseTo(0.2, 6);
    w.creatures = [];
    run(w, 0.8 / w.food.cfg.regrowPerSecond.grass! + 1);
    expect(w.food.stockOf(key)).toBe(1);
    expect(w.food.grass.size).toBe(0);
  });

  it('grazed grass lowers habitat food', () => {
    const w = fresh(), p = { x: 6, y: -6 };
    const before = w.env.habitatAt(p).food;
    w.food.deplete(w.food.grassKey(p), 1);
    expect(w.env.habitatAt(p).food).toBeCloseTo(before * 0.4, 6);
  });

  it('five undisturbed minutes: visible grazing, nobody starving', () => {
    const w = createWorld(SPECIES, meadow, 11);
    w.def.population = undefined; // fixed cast: grazing test, not population
    w.player = { x: -28, y: 18 };
    run(w, 300);
    expect(w.food.grass.size + w.food.objects.size).toBeGreaterThan(0);
    for (const c of w.creatures) expect(c.needs.hunger, c.id).toBeLessThan(1);
  });

  it('food stocks survive save/load', () => {
    const a = fresh();
    a.food.deplete('o:5', 0.7);
    a.food.deplete(a.food.grassKey({ x: 6, y: -6 }), 0.5);
    const b = fresh();
    applySave(b, JSON.parse(JSON.stringify(serialize(a))));
    expect(b.food.stockOf('o:5')).toBeCloseTo(a.food.stockOf('o:5'), 9);
    expect(b.food.stockOf(b.food.grassKey({ x: 6, y: -6 }))).toBeCloseTo(0.5, 9);
  });
});
