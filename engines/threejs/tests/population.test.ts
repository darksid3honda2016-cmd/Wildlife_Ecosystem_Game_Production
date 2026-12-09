import { describe, it, expect } from 'vitest';
import { createWorld, stepWorld } from '../src/sim/world';
import { serialize, applySave } from '../src/sim/save';
import { SPECIES, WORLDS } from '../src/sim/data';
const meadow = WORLDS.meadow_01;

const run = (w: ReturnType<typeof createWorld>, s: number) => { for (let t = 0; t < s; t += 1 / 30) stepWorld(w, 1 / 30, { x: 0, y: 0 }); };
const count = (w: ReturnType<typeof createWorld>, k: string) => w.creatures.filter(c => c.species.id === k).length;

describe('population', () => {
  it('fed animals breed up to the cap', () => {
    const w = createWorld(SPECIES, meadow, 3);
    for (let i = 0; i < 40; i++) { for (const c of w.creatures) c.needs.hunger = 0; run(w, 45); }
    expect(count(w, 'rabbit')).toBe(8);
    expect(w.creatures.filter(c => c.species.id === 'fox').length).toBeLessThanOrEqual(2);
  });
  it('starving animal leaves; newcomer wanders in below minimum', () => {
    const w = createWorld(SPECIES, meadow, 3);
    w.creatures = w.creatures.filter(c => c.species.id !== 'deer' || c.id === 'deer_1');
    w.creatures.find(c => c.id === 'deer_1')!.needs.hunger = 1;
    w.popT = 44.99; stepWorld(w, 1 / 30, { x: 0, y: 0 });
    expect(w.events.some(e => e.includes('left to find food'))).toBe(true);
    expect(w.events.some(e => e.includes('wandered in'))).toBe(true);
    expect(count(w, 'deer')).toBe(1);
  });
  it('save keeps born and removed animals', () => {
    const w = createWorld(SPECIES, meadow, 3);
    for (let i = 0; i < 6; i++) { for (const c of w.creatures) c.needs.hunger = 0; run(w, 45); }
    w.creatures.splice(0, 1);
    const ids = w.creatures.map(c => c.id).sort();
    const w2 = createWorld(SPECIES, meadow, 3);
    expect(applySave(w2, serialize(w)).ok).toBe(true);
    expect(w2.creatures.map(c => c.id).sort()).toEqual(ids);
  });
});
