import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SPECIES, WORLDS } from '../src/sim/data';
import { createCreature, updateCreature, type CreatureState } from '../src/sim/creature';
import { envFromWorld, openEnv, suitabilityOf } from '../src/sim/env';
import { createWorld, stepWorld } from '../src/sim/world';
import { makeRng } from '../src/sim/rng';
import { dist } from '../src/sim/types';

const DT = 1 / 30;
const meadow = WORLDS.meadow_01;
const sp = (id: string) => SPECIES.find(s => s.id === id)!;

/** World containing only the given species, with explicit placement/needs. */
function staged(seed: number, only: string[], place: Record<string, { x: number; y: number }>, needs: Record<string, any>, player: { x: number; y: number }) {
  const w = createWorld(SPECIES, meadow, seed);
  w.creatures = only.map(id => createCreature(id, sp(id), place[id], needs[id]));
  w.player = { ...player };
  return w;
}

function order(visited: string[], expected: string[]) {
  let i = 0; for (const s of visited) if (s === expected[i]) i++;
  return i === expected.length;
}

describe('fox predator-prey (engine-agnostic fixture)', () => {
  const sc = JSON.parse(readFileSync(join(import.meta.dirname, '../../../tests/scenarios/fox_hunts_rabbit.json'), 'utf8'));
  it(sc.id, () => {
    const w = staged(sc.seed, sc.only, sc.place, sc.needs, sc.playerAt);
    const [fox, rabbit] = w.creatures;
    const fv: CreatureState[] = [], rv: CreatureState[] = [];
    for (let t = 0; t < sc.simulateSeconds; t += DT) {
      stepWorld(w, DT, { x: 0, y: 0 });
      if (fv.at(-1) !== fox.state) fv.push(fox.state);
      if (rv.at(-1) !== rabbit.state) rv.push(rabbit.state);
    }
    expect(order(fv, sc.expect.foxStatesVisited), `fox: ${fv.join('>')}`).toBe(true);
    expect(order(rv, sc.expect.rabbitStatesVisited), `rabbit: ${rv.join('>')}`).toBe(true);
    expect(w.creatures.length).toBe(2);
    expect(fox.hunts).toBeGreaterThanOrEqual(sc.expect.foxHuntsCompletedAtLeast);
    expect(sc.expect.finalStatesNotIn).not.toContain(fox.state);
    expect(sc.expect.finalStatesNotIn).not.toContain(rabbit.state);
  });
});

describe('predation rules', () => {
  it('stalking reduces how far away the rabbit notices the fox', () => {
    const env = openEnv({ minX: -50, minY: -50, maxX: 50, maxY: 50 });
    const d = sp('rabbit').senses.detectRange * 0.7; // inside plain range, outside stealthed range
    const a = createCreature('r', sp('rabbit'), { x: 0, y: 0 });
    updateCreature(a, DT, [{ kind: 'fox', pos: { x: d, y: 0 } }], env, makeRng(1));
    expect(a.state).toBe('alert');
    const b = createCreature('r', sp('rabbit'), { x: 0, y: 0 });
    updateCreature(b, DT, [{ kind: 'fox', pos: { x: d, y: 0 }, stealth: sp('fox').hunting!.stalkStealth }], env, makeRng(1));
    expect(b.state).toBe('idle');
  });

  it('fox does not hunt when not hungry, and respects hunt cooldown', () => {
    const w = staged(2, ['fox', 'rabbit'], { fox: { x: 4, y: -12 }, rabbit: { x: 4, y: -5 } },
      { fox: { hunger: 0.1, thirst: 0, fatigue: 0 }, rabbit: { hunger: 0, thirst: 0, fatigue: 0 } }, { x: -28, y: 18 });
    const fox = w.creatures[0];
    for (let i = 0; i < 10 / DT; i++) { stepWorld(w, DT, { x: 0, y: 0 }); expect(['stalk', 'hunt_attempt']).not.toContain(fox.state); }
    fox.needs.hunger = 0.95; fox.huntCooldown = 30;
    for (let i = 0; i < 10 / DT; i++) { stepWorld(w, DT, { x: 0, y: 0 }); expect(['stalk', 'hunt_attempt']).not.toContain(fox.state); }
  });

  it('fox flees the player and abandons the hunt', () => {
    // Rabbit 9 m away: inside the fox's opportunity range (10.5 m), outside the rabbit's detection (8 m).
    const w = staged(4, ['fox', 'rabbit'], { fox: { x: 4, y: -12 }, rabbit: { x: 4, y: -3 } },
      { fox: { hunger: 0.95, thirst: 0, fatigue: 0 }, rabbit: { hunger: 0, thirst: 0, fatigue: 0 } }, { x: -28, y: 18 });
    const fox = w.creatures[0];
    for (let i = 0; i < 4 / DT && fox.state !== 'stalk'; i++) stepWorld(w, DT, { x: 0, y: 0 });
    expect(fox.state).toBe('stalk');
    w.player = { x: fox.pos.x + 3, y: fox.pos.y };
    stepWorld(w, DT, { x: 0, y: 0 });
    expect(fox.state).toBe('flee');
    expect(fox.quarry).toBe(null);
  });

  it('hunts never remove prey over 5 minutes in the full world', () => {
    const w = createWorld(SPECIES, meadow, 9);
    w.def.population = undefined; // fixed cast: behavior test, not population
    const n = w.creatures.length;
    const fox = w.creatures.find(c => c.species.id === 'fox')!;
    fox.needs.hunger = 0.95;
    for (let i = 0; i < 300 / DT; i++) stepWorld(w, DT, { x: 0, y: 0 });
    expect(w.creatures.length).toBe(n);
  });
});

describe('butterfly', () => {
  it('flies over obstacles and feeds at flowers', () => {
    const w = staged(1, ['butterfly'], { butterfly: { x: -2, y: -6 } }, { butterfly: { hunger: 0.9, thirst: 0, fatigue: 0 } }, { x: -28, y: 18 });
    const b = w.creatures[0];
    const seen = new Set<CreatureState>();
    for (let i = 0; i < 30 / DT; i++) { stepWorld(w, DT, { x: 0, y: 0 }); seen.add(b.state); }
    expect(seen.has('feed')).toBe(true);
    const nearFlowers = meadow.objects.some(o => o.type === 'flowers' && dist(o, b.pos) < o.r + 3);
    expect(nearFlowers || b.state === 'roam' || b.state === 'idle').toBe(true);
  });
});

describe('habitat suitability', () => {
  const env = envFromWorld(meadow);
  env.hour = 7; // rabbits active
  const deg = meadow.zones.find(z => z.id === 'degraded_patch')!.shape;
  it('degraded patch is worse than open meadow for every species', () => {
    for (const s of SPECIES) {
      const bad = env.suitability(s.habitatPreference, deg);
      const good = env.suitability(s.habitatPreference, { x: 6, y: -6 });
      expect(bad, s.id).toBeLessThan(good);
    }
  });

  it('water value rises near the pond', () => {
    expect(env.habitatAt({ x: 14 - 6, y: -8 }).water).toBeGreaterThan(env.habitatAt({ x: -20, y: 15 }).water);
  });

  it('suitability is a weighted mean in 0..1', () => {
    expect(suitabilityOf({ food: 1, water: 0 }, { food: 0.8, water: 0, shelter: 0, vegetation: 0, safety: 0 })).toBeCloseTo(0.8);
  });

  it('roaming prefers better habitat (creature decision uses habitat values)', () => {
    // Rabbits homed at the edge of the degraded patch should pick roam targets outside it more often than random.
    let inside = 0, total = 0;
    const rand = makeRng(5);
    for (let k = 0; k < 200; k++) {
      const c = createCreature('r', sp('rabbit'), { x: deg.x + deg.r!, y: deg.y }, { hunger: 0, thirst: 0, fatigue: 0 });
      c.stateTime = 99; c.timer = 0;
      updateCreature(c, DT, [], env, rand);
      if (c.state === 'roam' && c.target) { total++; if (dist(c.target, deg) < deg.r!) inside++; }
    }
    expect(total).toBeGreaterThan(150);
    // Random sampling from the patch edge would land inside roughly 1/3 of the time.
    expect(inside / total).toBeLessThan(0.15);
  });
});
