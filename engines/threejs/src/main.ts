import { SPECIES } from './sim/data';
import { createWorld, stepWorld, interact, nearbyResource } from './sim/world';
import { createInput } from './input/input';
import { createView } from './render/view';

const $ = (id: string) => document.getElementById(id)!;
const world = createWorld(SPECIES, 42);
const input = createInput($('act'), $('stick'), $('knob'));
const view = createView(world);
const FIXED = 1 / 30; // fixed sim step; render runs per frame
let acc = 0, last = performance.now(), fpsT = 0, frames = 0, fps = 0;

function frame(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  acc += dt;
  const move = input.move();
  while (acc >= FIXED) { stepWorld(world, FIXED, move); acc -= FIXED; }
  if (input.consumeInteract()) interact(world);
  view.render(dt);

  frames++; fpsT += dt;
  if (fpsT >= 0.5) { fps = Math.round(frames / fpsT); frames = 0; fpsT = 0; }
  const near = nearbyResource(world);
  $('act').classList.toggle('on', !!near);
  const berries = world.inventory.berries ?? 0;
  $('obj').textContent = berries >= 3 ? 'Objective complete!' : 'Find the rabbit · Gather 3 berries';
  $('inv').textContent = `Berries: ${berries}`;
  const c = world.creatures[0];
  $('debug').textContent = `${fps} fps | ${c.id}: ${c.state} | tier: full`;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Dev-only debug hook: deterministic stepping for automated checks.
if (import.meta.env.DEV) {
  (window as any).__game = {
    world,
    step(seconds: number, move = { x: 0, y: 0 }) {
      for (let t = 0; t < seconds; t += FIXED) stepWorld(world, FIXED, move);
      view.render(1);
    },
    interact: () => interact(world),
  };
}
