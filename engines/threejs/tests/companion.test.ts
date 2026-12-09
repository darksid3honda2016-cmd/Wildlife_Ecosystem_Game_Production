import { describe, it, expect } from 'vitest';
import { SPECIES, WORLDS } from '../src/sim/data';
import { createWorld, stepWorld } from '../src/sim/world';
import { createCreature } from '../src/sim/creature';
import { dist } from '../src/sim/types';

// Mirrors engines/godot/Tests/CompanionTests.cs.
const DT = 1 / 30, meadow = WORLDS.meadow_01;
const sp = (id: string) => SPECIES.find(s => s.id === id)!;
const calm = { hunger: 0, thirst: 0, fatigue: 0 };

describe('Crythyn companion', () => {
  it('configured from world data', () => expect(meadow.companion!.name).toBe('Crythyn'));

  it('follows the player', () => {
    const w = createWorld(SPECIES, meadow, 1); w.creatures = [];
    for (let i = 0; i < 4 / DT; i++) stepWorld(w, DT, { x: 1, y: 0 });
    for (let i = 0; i < 2 / DT; i++) stepWorld(w, DT, { x: 0, y: 0 });
    const d = dist(w.companionPos, w.player);
    expect(d).toBeGreaterThan(0.5); expect(d).toBeLessThan(meadow.companion!.followDistance + 0.3);
  });

  it('glows near undiscovered species and hints once', () => {
    const w = createWorld(SPECIES, meadow, 1);
    w.creatures = [createCreature('f', sp('fox'), { x: 6, y: -10 }, calm)];
    w.player = { x: 6, y: -20 }; w.companionPos = { x: 6, y: -18 };
    stepWorld(w, DT, { x: 0, y: 0 });
    expect(w.companionGlow).toBeGreaterThan(0.3); expect(w.companionGlow).toBeLessThan(0.6);
    stepWorld(w, DT, { x: 0, y: 0 });
    expect(w.events.filter(e => e.includes('Crythyn senses')).length).toBe(1);
    w.seenSpecies.push('fox'); stepWorld(w, DT, { x: 0, y: 0 });
    expect(w.companionGlow).toBe(0);
  });

  it('wildlife ignores the companion', () => {
    const w = createWorld(SPECIES, meadow, 1);
    const r = createCreature('r', sp('rabbit'), { x: 6, y: -6 }, calm);
    w.creatures = [r]; w.player = { x: -28, y: 18 };
    for (let i = 0; i < 10; i++) { w.companionPos = { x: 7, y: -6 }; stepWorld(w, DT, { x: 0, y: 0 }); }
    expect(['alert', 'flee']).not.toContain(r.state);
  });
});
