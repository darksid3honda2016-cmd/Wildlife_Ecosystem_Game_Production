import { describe, it, expect } from 'vitest';
import { SPECIES, WORLDS } from '../src/sim/data';
import { createWorld, stepWorld, act, availableAction, PLAYER_SPEED } from '../src/sim/world';
import { buildCampfire, craft, workbench, anvil, S } from '../src/sim/survival';
import { serialize, applySave } from '../src/sim/save';

const meadow = WORLDS.meadow_01;
const DT = 1 / 30;
const fresh = () => { const w = createWorld(SPECIES, meadow, 1); w.creatures = []; w.def.population = undefined; return w; };
const run = (w: ReturnType<typeof fresh>, s: number, mv = { x: 0, y: 0 }) => { for (let t = 0; t < s; t += DT) stepWorld(w, DT, mv); };
const pond = meadow.zones.find(z => z.id === 'pond')!.shape;

describe('survival', () => {
  it('hunger/thirst drain then hurt', () => {
    const w = fresh(); w.vitals.hunger = 1; w.vitals.thirst = 1; run(w, 30);
    expect(w.vitals.hunger).toBe(0); expect(w.vitals.health).toBeLessThan(100);
  });
  it('drink at pond, eat berries', () => {
    const w = fresh(); w.player = { x: pond.x + pond.r! + 1, y: pond.y }; w.vitals.thirst = 20;
    expect(availableAction(w)?.type).toBe('drink'); act(w); expect(w.vitals.thirst).toBeGreaterThan(50);
    w.player = { x: 0, y: -16 }; w.inventory.berries = 1; w.vitals.hunger = 30;
    expect(availableAction(w)?.type).toBe('eat'); act(w); expect(w.vitals.hunger).toBeGreaterThan(50);
  });
  it('night cold fixed by campfire', () => {
    const w = fresh(), c = meadow.dayNight!;
    w.time = (((1 - c.startHour + 24) % 24) / 24) * c.dayLengthSeconds; w.player = { x: 0, y: -16 };
    run(w, 40); expect(w.vitals.temp).toBeLessThan(S.coldBelow + 8);
    w.inventory.sticks = 3; expect(buildCampfire(w)).toBe(true);
    w.player = { x: w.campfires[0].x, y: w.campfires[0].y - 1.5 }; run(w, 40);
    expect(w.vitals.temp).toBeGreaterThan(55);
  });
  it('sprint faster and tires', () => {
    const w = fresh(); w.player = { x: 0, y: -16 }; w.sprint = true; run(w, 2, { x: 1, y: 0 });
    expect(Math.hypot(w.playerVel.x, w.playerVel.y)).toBeGreaterThan(PLAYER_SPEED * 1.3); expect(w.vitals.energy).toBeLessThan(100);
  });
});

describe('tools', () => {
  it('craft axe, chop wood, repair', () => {
    const w = fresh(); w.inventory.sticks = 3; w.inventory.stone = 2; w.player = { ...workbench(w)! };
    expect(availableAction(w)?.type).toBe('craft_menu'); expect(craft(w, 'axe')).toBe(true);
    const tree = meadow.objects.find(o => o.type === 'tree')!; w.player = { x: tree.x + tree.r + 0.6, y: tree.y };
    expect(availableAction(w)?.type).toBe('chop'); act(w); expect(w.inventory.wood).toBe(1);
    w.inventory.stone = 1; w.player = { ...anvil(w)! }; expect(availableAction(w)?.type).toBe('repair'); act(w); expect(w.tools.axe).toBe(100);
  });
  it('fish, cook, eat cooked', () => {
    const w = fresh(); w.tools.rod = 100; w.player = { x: pond.x + pond.r! + 1, y: pond.y }; w.vitals.thirst = 100;
    for (let i = 0; i < 20 && !w.inventory.fish; i++) { w.time = w.fishReadyAt; act(w); }
    expect(w.inventory.fish).toBeGreaterThan(0);
    w.inventory.sticks = 3; w.player = { x: 0, y: -16 }; buildCampfire(w);
    w.player = { x: w.campfires[0].x + 1.5, y: w.campfires[0].y }; expect(availableAction(w)?.type).toBe('cook'); act(w);
    w.player = { x: 0, y: -16 }; w.vitals.hunger = 20; expect(availableAction(w)?.label).toBe('Eat cooked fish');
  });
  it('vitals, fires, tools survive save', () => {
    const w = fresh(); w.vitals.hunger = 42; w.tools.bow = 70; w.inventory.sticks = 3; w.player = { x: 0, y: -16 }; buildCampfire(w);
    const w2 = fresh(); expect(applySave(w2, JSON.parse(JSON.stringify(serialize(w)))).ok).toBe(true);
    expect(w2.vitals.hunger).toBeCloseTo(42); expect(w2.tools.bow).toBe(70); expect(w2.campfires.length).toBe(1);
  });
});
