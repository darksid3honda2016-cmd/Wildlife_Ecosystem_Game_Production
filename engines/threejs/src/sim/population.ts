// Population dynamics: periodic births (fed adults, under cap), starving animals leave, newcomers wander in below minimum.
import { createCreature } from './creature';
import type { World } from './world';

export function newId(w: World, kind: string): string {
  let n = 0;
  for (const c of w.creatures) { const m = c.id.match(new RegExp(`^${kind}_(\\d+)$`)); if (m) n = Math.max(n, +m[1]); }
  return `${kind}_${n + 1}`;
}

export function stepPopulation(w: World, dt: number) {
  const cfg = w.def.population;
  if (!cfg || (w.popT += dt) < cfg.checkSeconds) return;
  w.popT = 0;
  for (const [kind, p] of Object.entries(cfg.species)) {
    const sp = w.speciesDefs.find(s => s.id === kind);
    if (!sp) continue;
    const name = sp.displayName.toLowerCase();
    let list = w.creatures.filter(c => c.species.id === kind);
    const starving = list.find(c => c.needs.hunger >= 0.98);
    if (starving) { w.creatures.splice(w.creatures.indexOf(starving), 1); w.events.push(`A ${name} left to find food`); list = list.filter(c => c !== starving); }
    if (list.length < p.min) {
      const spawns = w.def.spawns.filter(s => s.kind === kind);
      if (!spawns.length) continue;
      const s = spawns[Math.floor(w.rand() * spawns.length)];
      w.creatures.push(createCreature(newId(w, kind), sp, { x: s.x, y: s.y }, { hunger: 0.3, thirst: 0.3, fatigue: 0.2 }));
      w.events.push(`A ${name} wandered in`);
    } else if (list.length >= 2 && list.length < p.max && list.reduce((a, c) => a + c.needs.hunger, 0) / list.length < 0.5 && w.rand() < p.birthChance) {
      const parent = list[Math.floor(w.rand() * list.length)];
      const pos = { x: parent.pos.x + (w.rand() - 0.5) * 1.5, y: parent.pos.y + (w.rand() - 0.5) * 1.5 };
      const at = sp.movement.flies || !w.env.blocked(pos, 0.3) ? pos : { ...parent.pos };
      w.creatures.push(createCreature(newId(w, kind), sp, at, { hunger: 0.2, thirst: 0.2, fatigue: 0.2 }));
      w.events.push(`A young ${name} was born`);
    }
  }
}
