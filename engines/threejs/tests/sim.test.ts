import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { SPECIES } from '../src/sim/data';
import { createCreature, updateCreature, type CreatureState } from '../src/sim/creature';
import { createWorld, stepWorld, interact } from '../src/sim/world';
import { makeRng } from '../src/sim/rng';
import { dist } from '../src/sim/types';

const DT = 1 / 30;
const rabbit = SPECIES.find(s => s.id === 'rabbit')!;
const bounds = { minX: -50, minY: -50, maxX: 50, maxY: 50 };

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
    it(sc.id, () => {
      const sp = SPECIES.find(s => s.id === sc.species)!;
      const c = createCreature('c', sp, sc.creatureStart);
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

describe('world', () => {
  it('player gathers berries only within range', () => {
    const w = createWorld(SPECIES, 1);
    expect(interact(w)).toBe(false);
    w.player = { ...w.resources[0].pos };
    expect(interact(w)).toBe(true);
    expect(w.inventory.berries).toBe(1);
  });

  it('player movement clamps to bounds', () => {
    const w = createWorld(SPECIES, 1);
    for (let i = 0; i < 600; i++) stepWorld(w, DT, { x: 1, y: 0 });
    expect(w.player.x).toBe(w.bounds.maxX);
  });
});
