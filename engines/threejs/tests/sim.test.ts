import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { SPECIES, WORLDS } from '../src/sim/data';
import { openEnv, envFromWorld } from '../src/sim/env';
import { createCreature, updateCreature, type CreatureState } from '../src/sim/creature';
import { createWorld, stepWorld, interact, PLAYER_RADIUS } from '../src/sim/world';
import { CREATURE_RADIUS } from '../src/sim/creature';
import { makeRng } from '../src/sim/rng';
import { dist } from '../src/sim/types';

const DT = 1 / 30;
const rabbit = SPECIES.find(s => s.id === 'rabbit')!;
const bounds = openEnv({ minX: -50, minY: -50, maxX: 50, maxY: 50 });
bounds.hour = 7; // rabbits active (dawn window)
const meadow = WORLDS.meadow_01;

describe('rabbit behavior', () => {
  it('loads from /data', () => {
    expect(rabbit.senses.detectRange).toBeGreaterThan(0);
  });

  it('idles and roams with no threat, without thrashing', () => {
    const c = createCreature('r', rabbit, { x: 0, y: 0 });
    const rand = makeRng(7);
    const seen = new Set<CreatureState>();
    for (let i = 0; i < 60 / DT; i++) { updateCreature(c, DT, [], bounds, rand); seen.add(c.state); }
    expect(seen.has('roam')).toBe(true);
    expect([...seen].every(s => s === 'idle' || s === 'roam')).toBe(true);
    expect(c.transitions).toBeLessThan(60); // < 1 change/sec
    expect(dist(c.pos, { x: 0, y: 0 })).toBeLessThanOrEqual(6.01);
  });

  it('ignores player outside detectRange', () => {
    const c = createCreature('r', rabbit, { x: 0, y: 0 });
    const rand = makeRng(1);
    const threats = [{ kind: 'player', pos: { x: rabbit.senses.detectRange + 7, y: 0 } }];
    for (let i = 0; i < 2 / DT; i++) updateCreature(c, DT, threats, bounds, rand);
    expect(['idle', 'roam']).toContain(c.state);
  });

  it('flees immediately when player is very close', () => {
    const c = createCreature('r', rabbit, { x: 0, y: 0 });
    updateCreature(c, DT, [{ kind: 'player', pos: { x: 1, y: 0 } }], bounds, makeRng(1));
    expect(c.state).toBe('flee');
  });
});

describe('scenario fixtures (engine-agnostic)', () => {
  const dir = join(import.meta.dirname, '../../../tests/scenarios');
  for (const f of readdirSync(dir).filter((f: string) => f.endsWith('.json'))) {
    const sc = JSON.parse(readFileSync(join(dir, f), 'utf8'));
    if (sc.kind !== 'creature_vs_player') continue;
    it(sc.id, () => {
      const sp = SPECIES.find(s => s.id === sc.species)!;
      const c = createCreature('c', sp, sc.creatureStart);
      if (typeof sc.hour === 'number') bounds.hour = sc.hour;
      const rand = makeRng(sc.seed);
      const player = { ...sc.playerStart };
      const visited: CreatureState[] = [];
      let fleeEndDist = -1, prev: CreatureState = c.state;
      for (let t = 0; t < sc.simulateSeconds; t += DT) {
        if (t < sc.playerMoveSeconds) { player.x += sc.playerVelocity.x * 4 * DT; player.y += sc.playerVelocity.y * 4 * DT; }
        updateCreature(c, DT, [{ kind: 'player', pos: player }], bounds, rand);
        if (visited.at(-1) !== c.state) visited.push(c.state);
        if (prev === 'flee' && c.state === 'return' && fleeEndDist < 0) fleeEndDist = dist(c.pos, player);
        prev = c.state;
      }
      // statesVisited must appear in order
      let i = 0;
      for (const s of visited) if (s === sc.expect.statesVisited[i]) i++;
      expect(i, `visited: ${visited.join('>')}`).toBe(sc.expect.statesVisited.length);
      expect(fleeEndDist).toBeGreaterThanOrEqual(sp.senses.fleeDistance);
      expect(sc.expect.finalState).toContain(c.state);
    });
  }
});

describe('world meadow_01', () => {
  it('spawns player and creatures in free space', () => {
    const w = createWorld(SPECIES, meadow, 1);
    expect(w.env.blocked(w.player, PLAYER_RADIUS)).toBe(false);
    expect(w.creatures.length).toBeGreaterThanOrEqual(1);
    for (const c of w.creatures) expect(w.env.blocked(c.pos, CREATURE_RADIUS)).toBe(false);
  });

  it('resources are reachable (not inside blockers)', () => {
    const env = envFromWorld(meadow);
    for (const r of meadow.resources) expect(env.blocked(r, 0.3), r.id).toBe(false);
  });

  it('player cannot walk through the landmark oak', () => {
    const w = createWorld(SPECIES, meadow, 1);
    const oak = meadow.objects.find(o => o.type === 'landmark_oak')!;
    w.player = { x: oak.x, y: oak.y - 5 };
    for (let i = 0; i < 5 / DT; i++) stepWorld(w, DT, { x: 0, y: 1 });
    expect(dist(w.player, oak)).toBeGreaterThanOrEqual(oak.r + PLAYER_RADIUS - 1e-6);
  });

  it('player cannot enter the pond', () => {
    const w = createWorld(SPECIES, meadow, 1);
    const pond = meadow.zones.find(z => z.type === 'water')!.shape;
    w.player = { x: pond.x - pond.r! - 3, y: pond.y };
    for (let i = 0; i < 6 / DT; i++) stepWorld(w, DT, { x: 1, y: 0 });
    expect(dist(w.player, pond)).toBeGreaterThanOrEqual(pond.r! + PLAYER_RADIUS - 1e-6);
  });

  it('ground creatures never end up inside blockers over 120s', () => {
    const w = createWorld(SPECIES, meadow, 3);
    for (let i = 0; i < 120 / DT; i++) {
      stepWorld(w, DT, { x: Math.sin(i * 0.01), y: Math.cos(i * 0.013) });
      for (const c of w.creatures) if (!c.species.movement.flies) expect(w.env.blocked(c.pos, CREATURE_RADIUS - 0.01), c.id).toBe(false);
    }
  });

  it('discovers pond, oak, and degraded patch when visited', () => {
    const w = createWorld(SPECIES, meadow, 1);
    const pond = meadow.zones.find(z => z.id === 'pond')!.shape;
    const deg = meadow.zones.find(z => z.id === 'degraded_patch')!.shape;
    const oak = meadow.objects.find(o => o.type === 'landmark_oak')!;
    for (const p of [{ x: pond.x - pond.r! - 1, y: pond.y }, { x: oak.x, y: oak.y - oak.r - 2 }, { x: deg.x, y: deg.y }]) {
      w.player = { ...p }; stepWorld(w, DT, { x: 0, y: 0 });
    }
    expect(w.discovered).toEqual(expect.arrayContaining(['pond', 'landmark_oak', 'degraded_patch']));
  });

  it('player accelerates smoothly (no instant full speed)', () => {
    const w = createWorld(SPECIES, meadow, 1);
    stepWorld(w, DT, { x: 1, y: 0 });
    expect(Math.hypot(w.playerVel.x, w.playerVel.y)).toBeLessThan(4);
    for (let i = 0; i < 30; i++) stepWorld(w, DT, { x: 1, y: 0 });
    expect(Math.hypot(w.playerVel.x, w.playerVel.y)).toBeGreaterThan(3.9);
  });

  it('player gathers berries only within range', () => {
    const w = createWorld(SPECIES, meadow, 1);
    expect(interact(w)).toBe(null);
    w.player = { ...w.resources[0].pos };
    expect(interact(w)?.kind).toBe('berries');
    expect(w.inventory.berries).toBe(1);
  });

  it('player movement clamps to bounds', () => {
    const w = createWorld(SPECIES, meadow, 1);
    w.player = { x: 25, y: -17 };
    for (let i = 0; i < 600; i++) stepWorld(w, DT, { x: 1, y: 0 });
    expect(w.player.x).toBeCloseTo(meadow.bounds.maxX - PLAYER_RADIUS, 5);
  });
});
