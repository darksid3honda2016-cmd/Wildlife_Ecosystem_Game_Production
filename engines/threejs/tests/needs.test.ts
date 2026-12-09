import { describe, it, expect } from 'vitest';
import { SPECIES, WORLDS } from '../src/sim/data';
import { createCreature, updateCreature, alarm, type CreatureState } from '../src/sim/creature';
import { envFromWorld } from '../src/sim/env';
import { createWorld, stepWorld } from '../src/sim/world';
import { makeRng } from '../src/sim/rng';
import { dist } from '../src/sim/types';

const DT = 1 / 30;
const meadow = WORLDS.meadow_01;
const env = envFromWorld(meadow);
const sp = (id: string) => SPECIES.find(s => s.id === id)!;
const far = [{ kind: 'player', pos: { x: 1000, y: 1000 } }];

function run(c: ReturnType<typeof createCreature>, seconds: number, seed = 1) {
  const rand = makeRng(seed), seen = new Set<CreatureState>();
  for (let t = 0; t < seconds; t += DT) { updateCreature(c, DT, far, env, rand); seen.add(c.state); }
  return seen;
}

describe('needs-driven behavior (meadow_01)', () => {
  it('hungry rabbit seeks food, feeds, and hunger drops', () => {
    const c = createCreature('r', sp('rabbit'), { x: 6, y: -12 }, { hunger: 0.9, thirst: 0, fatigue: 0 });
    const seen = run(c, 30);
    expect(seen.has('seek_food')).toBe(true);
    expect(seen.has('feed')).toBe(true);
    expect(c.needs.hunger).toBeLessThan(0.5);
  });

  it('thirsty deer walks to the pond and drinks', () => {
    const c = createCreature('d', sp('deer'), { x: 4, y: -8 }, { hunger: 0, thirst: 0.95, fatigue: 0 });
    const seen = run(c, 40);
    expect(seen.has('seek_water')).toBe(true);
    expect(seen.has('drink')).toBe(true);
    expect(c.needs.thirst).toBeLessThan(0.5);
    const pond = meadow.zones.find(z => z.type === 'water')!.shape;
    expect(dist(c.pos, pond)).toBeLessThan(pond.r! + 4);
  });

  it('tired deer rests beside a tree', () => {
    const c = createCreature('d', sp('deer'), { x: -12, y: 4 }, { hunger: 0, thirst: 0, fatigue: 0.95 });
    const seen = run(c, 30);
    expect(seen.has('rest')).toBe(true);
    const nearTree = meadow.objects.some(o => (o.type === 'tree' || o.type === 'landmark_oak') && dist(o, c.pos) < o.r + 1.2);
    expect(nearTree).toBe(true);
  });

  it('most urgent need wins (thirst over mild hunger)', () => {
    const c = createCreature('d', sp('deer'), { x: 4, y: -8 }, { hunger: 0.62, thirst: 0.95, fatigue: 0 });
    run(c, 4);
    expect(['seek_water', 'drink']).toContain(c.state);
  });

  it('resting animals sense threats at reduced range', () => {
    const c = createCreature('r', sp('rabbit'), { x: 0, y: 0 });
    c.state = 'rest';
    const d = sp('rabbit').senses.detectRange * 0.8; // inside normal range, outside resting range
    updateCreature(c, DT, [{ kind: 'player', pos: { x: d, y: 0 } }], env, makeRng(1));
    expect(c.state).toBe('rest');
  });

  it('alarm makes a calm conspecific alert, then flee', () => {
    const c = createCreature('d', sp('deer'), { x: -12, y: 4 });
    alarm(c, { x: -12, y: -6 });
    expect(c.state).toBe('alert');
    run(c, 1);
    expect(c.state).toBe('flee');
  });
});

describe('herd + stability (full world)', () => {
  it('startling one deer alarms the herd', () => {
    const w = createWorld(SPECIES, meadow, 5);
    const deer = w.creatures.filter(c => c.species.id === 'deer');
    // Put the player close to one deer only, outside the others' detection.
    const [a] = deer;
    w.player = { x: a.pos.x + 2, y: a.pos.y };
    const others = deer.filter(d => d !== a && dist(d.pos, a.pos) <= a.species.social!.alarmRange);
    expect(others.length).toBeGreaterThan(0);
    let othersReacted = false;
    for (let i = 0; i < 2 / DT; i++) {
      stepWorld(w, DT, { x: 0, y: 0 });
      if (others.some(o => o.state === 'alert' || o.state === 'flee')) othersReacted = true;
    }
    expect(othersReacted).toBe(true);
  });

  it('no alarm ping-pong between herd members far from the threat', () => {
    const w = createWorld(SPECIES, meadow, 1);
    w.creatures = w.creatures.filter(c => c.species.id === 'deer').slice(0, 2);
    const [a, b] = w.creatures;
    a.pos = { x: -10, y: 5 }; b.pos = { x: -8, y: 5 };
    w.player = { x: 25, y: -17 }; // far outside detection
    alarm(a, { x: 14, y: -8 });   // stale threat ~26 m away (> fleeDistance): must be ignored
    let fled = 0;
    for (let i = 0; i < 6 / DT; i++) {
      stepWorld(w, DT, { x: 0, y: 0 });
      fled += w.creatures.filter(c => c.state === 'flee').length;
    }
    expect(fled, 'no deer flees from a far-away stale alarm').toBe(0);
  });

  it.each([11, 5, 23, 42, 77])('no state thrashing and everyone eats over 5 minutes (seed %i)', seed => {
    const w = createWorld(SPECIES, meadow, seed);
    w.def.population = undefined; // fixed cast: behavior test, not population
    const fed = new Set<string>();
    const hist = new Map<string, { s: string; t: number }[]>(), pingpong = new Map<string, number>();
    for (let i = 0; i < 300 / DT; i++) {
      // Player wanders a loop to cause occasional disturbances.
      const t = i * DT;
      stepWorld(w, DT, { x: Math.cos(t * 0.15), y: Math.sin(t * 0.11) });
      for (const c of w.creatures) {
        if (c.state === 'feed') fed.add(c.id);
        // Oscillation = re-entering any state within 1 s via a short cycle (2–4 states).
        const h = hist.get(c.id) ?? [];
        if (h.at(-1)?.s !== c.state) {
          if (h.slice(-3).some(e => e.s === c.state && t - e.t < 1)) pingpong.set(c.id, (pingpong.get(c.id) ?? 0) + 1);
          h.push({ s: c.state, t });
          hist.set(c.id, h.slice(-4));
        }
        expect(c.needs.hunger).toBeLessThanOrEqual(1);
      }
    }
    for (const c of w.creatures) {
      expect(c.transitions / 300, `${c.id} transitions/s`).toBeLessThan(0.5);
      // Real loops produce dozens of flips; allow one isolated quick flip per 5 min (see KNOWN_ISSUES).
      expect(pingpong.get(c.id) ?? 0, `${c.id} ping-pong`).toBeLessThanOrEqual(1);
      expect(fed.has(c.id), `${c.id} fed`).toBe(true);
    }
  });
});
