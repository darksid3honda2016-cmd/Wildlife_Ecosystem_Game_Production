import { describe, it, expect } from 'vitest';
import { SPECIES, WORLDS } from '../src/sim/data';
import { createWorld, stepWorld, hourOf, daylight, type World } from '../src/sim/world';
import { createCreature, activeAt } from '../src/sim/creature';

// Mirrors engines/godot/Tests/DayNightTests.cs.
const DT = 1 / 30;
const meadow = WORLDS.meadow_01;
const sp = (id: string) => SPECIES.find(s => s.id === id)!;
const at = (hour: number): World => {
  const w = createWorld(SPECIES, meadow, 3), c = meadow.dayNight!;
  w.time = (((hour - c.startHour + 24) % 24) / 24) * c.dayLengthSeconds;
  w.player = { x: -28, y: 18 };
  return w;
};
const calm = { hunger: 0.2, thirst: 0.2, fatigue: 0.05 };

describe('day/night', () => {
  it('clock and daylight from world data', () => {
    expect(hourOf(createWorld(SPECIES, meadow, 1))).toBeCloseTo(meadow.dayNight!.startHour, 6);
    expect(daylight(at(13))).toBeGreaterThan(0.99);
    expect(daylight(at(1))).toBeLessThan(0.26);
  });

  it.each([['butterfly', 13, true], ['butterfly', 23, false], ['fox', 2, true], ['fox', 13, false], ['rabbit', 6, true], ['rabbit', 13, false]] as const)(
    '%s active at %i:00 = %s', (id, h, a) => expect(activeAt(sp(id), h)).toBe(a));

  it('inactive animals rest and stay resting', () => {
    const w = at(23), b = createCreature('b', sp('butterfly'), { x: -2, y: -6 }, calm);
    w.creatures = [b];
    const seen = new Set<string>();
    for (let i = 0; i < 20 / DT; i++) { stepWorld(w, DT, { x: 0, y: 0 }); seen.add(b.state); }
    expect(b.state).toBe('rest');
    expect(seen.has('roam')).toBe(false);
  });

  it('urgent hunger overrides resting', () => {
    const w = at(13), r = createCreature('r', sp('rabbit'), { x: 6, y: -6 }, { hunger: 0.95, thirst: 0, fatigue: 0 });
    w.creatures = [r];
    let fed = false;
    for (let i = 0; i < 30 / DT; i++) { stepWorld(w, DT, { x: 0, y: 0 }); fed ||= r.state === 'feed'; }
    expect(fed).toBe(true);
  });
});
