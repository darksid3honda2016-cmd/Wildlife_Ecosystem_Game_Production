// Survival (vitals, campfires) + tools (crafting, chop/mine/dig/fish/cook, wear, repair). Mirror of Godot Sim/Survival.cs + Crafting.cs.
import { dist, type Vec2 } from './types';
import { inShape } from './geometry';
import type { World, Action } from './world';
import { daylight, PLAYER_SPEED } from './world';

export interface Vitals { health: number; hunger: number; thirst: number; energy: number; temp: number }
export interface Campfire { x: number; y: number; t: number }
export const newVitals = (): Vitals => ({ health: 100, hunger: 100, thirst: 100, energy: 100, temp: 60 });

export const S = {
  hungerRate: 0.11, thirstRate: 0.17, energyWalk: 0.06, energySprint: 0.6, energyRest: 0.5, tempRate: 0.6,
  coldBelow: 35, hotAbove: 85, fireRange: 4.5, fireBurn: 300, fireCost: 3, drinkRange: 1.8, drinkWater: 35, sprintFactor: 1.6, tiredBelow: 15,
};
export const fireLit = (w: World, f: Campfire) => w.time - f.t < S.fireBurn;

export function ambientTemp(w: World): number {
  let t = 30 + 40 * (daylight(w) - 0.25) / 0.75;
  if (w.hidden) t += 12;
  if (w.torchOn) t += 6;
  for (const f of w.campfires) if (fireLit(w, f)) { const d = dist(f, w.player); if (d < S.fireRange) t += 45 * (1 - d / S.fireRange); }
  return t;
}
export const nearWater = (w: World) => w.def.zones.some(z => z.type === 'water' && inShape(w.player, z.shape, S.drinkRange));

/** Player speed multiplier from sprint/exhaustion. */
export const speedFactor = (w: World) => (w.sprint && w.vitals.energy > S.tiredBelow ? S.sprintFactor : w.vitals.energy < S.tiredBelow ? 0.6 : 1);

function warn(w: World, key: string, on: boolean, text: string) {
  if (on && !w.warned.has(key)) { w.warned.add(key); w.events.push(text); } else if (!on) w.warned.delete(key);
}

export function stepSurvival(w: World, dt: number) {
  if (!w.torchManual) w.torchOn = daylight(w) < 0.5;
  const v = w.vitals, speed = Math.hypot(w.playerVel.x, w.playerVel.y);
  v.hunger = Math.max(0, v.hunger - S.hungerRate * dt);
  v.thirst = Math.max(0, v.thirst - S.thirstRate * dt * (v.temp > S.hotAbove ? 2 : 1));
  v.energy = speed > PLAYER_SPEED * 1.05 ? Math.max(0, v.energy - S.energySprint * dt)
    : speed > 0.3 ? Math.max(0, v.energy - S.energyWalk * dt)
    : Math.min(100, v.energy + S.energyRest * dt * (w.hidden || ambientTemp(w) > 60 ? 1.6 : 1));
  v.temp += (ambientTemp(w) - v.temp) * Math.min(1, S.tempRate * dt / 10);
  let dmg = 0;
  if (v.hunger <= 0) dmg += 0.5;
  if (v.thirst <= 0) dmg += 0.8;
  if (v.temp < S.coldBelow) dmg += (S.coldBelow - v.temp) * 0.04;
  if (v.temp > S.hotAbove) dmg += (v.temp - S.hotAbove) * 0.04;
  const comfy = v.hunger > 50 && v.thirst > 50 && v.temp >= S.coldBelow + 10 && v.temp <= S.hotAbove - 5;
  v.health = Math.min(100, Math.max(0, v.health - dmg * dt + (dmg === 0 && comfy ? 0.25 * dt : 0)));
  warn(w, 'cold', v.temp < S.coldBelow + 5, "You're getting cold — find a fire or shelter");
  warn(w, 'hot', v.temp > S.hotAbove - 3, 'Too hot — step away from the fire');
  warn(w, 'hungry', v.hunger < 20, "You're hungry — eat something");
  warn(w, 'thirsty', v.thirst < 20, "You're thirsty — drink at the pond");
  warn(w, 'tired', v.energy < S.tiredBelow, 'Exhausted — rest a moment');
  if (v.health <= 0) {
    const sp = w.def.spawns.find(s => s.kind === 'player')!;
    w.player = { x: sp.x, y: sp.y }; w.playerVel = { x: 0, y: 0 }; w.companionPos = { x: sp.x - 1, y: sp.y - 1 };
    w.vitals = { health: 60, hunger: 60, thirst: 60, energy: 60, temp: 60 };
    w.events.push('You collapsed — Crythyn led you back to safety');
  }
  // Tree/rock stock regrows.
  for (const [k, s] of Object.entries(w.objectStock)) { const n = s + dt / T.stockRegrow; if (n >= T.stockMax) delete w.objectStock[+k]; else w.objectStock[+k] = n; }
}

export function buildCampfire(w: World): boolean {
  if ((w.inventory.sticks ?? 0) < S.fireCost) { w.events.push(`Need ${S.fireCost} sticks for a campfire`); return false; }
  if (w.campfires.some(f => fireLit(w, f) && dist(f, w.player) < 3)) { w.events.push('A fire is already burning here'); return false; }
  if (w.env.blocked(w.player, 0.6) || w.def.zones.some(z => z.type === 'water' && inShape(w.player, z.shape, 0.5))) { w.events.push("Can't build a fire here"); return false; }
  w.inventory.sticks -= S.fireCost;
  w.campfires.push({ x: w.player.x, y: w.player.y + 1.2, t: w.time });
  w.events.push('Campfire lit');
  return true;
}

// ---------- tools ----------
export const T = { useWear: 8, stationRange: 2.2, toolRange: 1.4, stockMax: 3, stockRegrow: 60, digCooldown: 15, fishCooldown: 3 };
export interface Recipe { tool: string; label: string; cost: Record<string, number> }
export const RECIPES: Recipe[] = [
  { tool: 'axe', label: 'Stone axe', cost: { sticks: 3, stone: 2 } },
  { tool: 'pickaxe', label: 'Pickaxe', cost: { sticks: 3, stone: 3 } },
  { tool: 'shovel', label: 'Shovel', cost: { wood: 2, stone: 1 } },
  { tool: 'spear', label: 'Fishing spear', cost: { sticks: 2, stone: 1 } },
  { tool: 'rod', label: 'Fishing rod', cost: { sticks: 3, seeds: 1 } },
  { tool: 'bow', label: 'Bow', cost: { wood: 2, sticks: 2 } },
];
const REPAIR: Record<string, number> = { stone: 1, wood: 1 };
export const FOOD: [string, number][] = [['cooked_fish', 40], ['berries', 22], ['roots', 15], ['fish', 10]];

const pt = (a?: number[]) => (a && a.length === 2 ? { x: a[0], y: a[1] } : null);
export const workbench = (w: World) => pt(w.def.camp?.workbench);
export const anvil = (w: World) => pt(w.def.camp?.anvil);
export const target = (w: World) => pt(w.def.camp?.target);
const near = (p: Vec2 | null, w: World) => !!p && dist(p, w.player) <= T.stationRange;
export const atWorkbench = (w: World) => near(workbench(w), w);
const has = (w: World, t: string) => t in w.tools;
const affordable = (w: World, c: Record<string, number>) => Object.entries(c).every(([k, v]) => (w.inventory[k] ?? 0) >= v);
export const canCraft = (w: World, r: Recipe) => atWorkbench(w) && !has(w, r.tool) && affordable(w, r.cost);

export function craft(w: World, tool: string): boolean {
  const r = RECIPES.find(x => x.tool === tool);
  if (!r || !canCraft(w, r)) return false;
  for (const [k, v] of Object.entries(r.cost)) w.inventory[k] -= v;
  w.tools[tool] = 100; w.events.push(`Crafted ${r.label}`);
  return true;
}
function wear(w: World, t: string) {
  w.tools[t] -= T.useWear;
  if (w.tools[t] <= 0) { delete w.tools[t]; w.events.push(`Your ${t} broke — craft a new one or repair sooner`); }
}
function add(w: World, item: string) { w.inventory[item] = (w.inventory[item] ?? 0) + 1; w.gathered[item] = (w.gathered[item] ?? 0) + 1; }
const stock = (w: World, i: number) => w.objectStock[i] ?? T.stockMax;
function nearObject(w: World, type: string): number {
  return w.def.objects.findIndex(o => o.type === type && dist(o, w.player) <= o.r + T.toolRange);
}
export const bestFood = (w: World) => FOOD.find(([k]) => (w.inventory[k] ?? 0) > 0)?.[0] ?? null;
const hot = (w: World) => w.campfires.some(f => fireLit(w, f) && dist(f, w.player) <= 2.5);

/** Station/tool actions (after gather/build/plant, before drink/eat). */
export function toolAction(w: World): Action | null {
  if (atWorkbench(w)) return { type: 'craft_menu', label: 'Craft', enabled: true };
  if (near(anvil(w), w) && Object.values(w.tools).some(d => d < 100))
    return affordable(w, REPAIR) ? { type: 'repair', label: 'Repair tools', enabled: true } : { type: 'repair', label: 'Need 1 stone, 1 wood', enabled: false };
  if (hot(w) && (w.inventory.fish ?? 0) > 0) return { type: 'cook', label: 'Cook fish', enabled: true };
  let i: number;
  if (has(w, 'axe') && (i = nearObject(w, 'tree')) >= 0) return stock(w, i) >= 1 ? { type: 'chop', label: 'Chop wood', enabled: true } : { type: 'chop', label: 'Tree needs time', enabled: false };
  if (has(w, 'pickaxe') && (i = nearObject(w, 'rock')) >= 0) return stock(w, i) >= 1 ? { type: 'mine', label: 'Mine stone', enabled: true } : { type: 'mine', label: 'Rock is bare', enabled: false };
  const tg = target(w);
  if (has(w, 'bow') && tg && dist(tg, w.player) <= 9 && dist(tg, w.player) > 2.5)
    return w.time >= w.shootReadyAt ? { type: 'shoot', label: 'Shoot at target', enabled: true } : { type: 'shoot', label: 'Nocking an arrow…', enabled: false };
  if ((has(w, 'rod') || has(w, 'spear')) && nearWater(w))
    return w.time >= w.fishReadyAt ? { type: 'fish', label: has(w, 'rod') ? 'Fish' : 'Spear fish', enabled: true } : { type: 'fish', label: 'Waiting for a bite…', enabled: false };
  return null;
}
export function lowAction(w: World): Action | null {
  if (w.vitals.thirst < 95 && nearWater(w)) return { type: 'drink', label: 'Drink', enabled: true };
  const f = bestFood(w);
  if (w.vitals.hunger < 85 && f) return { type: 'eat', label: `Eat ${f.replace('_', ' ')}`, enabled: true };
  const z = w.env.zoneAt(w.player);
  if (has(w, 'shovel') && (!z || z.type === 'meadow' || z.type === 'forest') && w.vitals.hunger < 95 && w.time >= w.digReadyAt) return { type: 'dig', label: 'Dig for roots', enabled: true };
  return null;
}
export function doAction(w: World, type: string) {
  const v = w.vitals;
  switch (type) {
    case 'drink': v.thirst = Math.min(100, v.thirst + S.drinkWater); w.events.push('Refreshing'); break;
    case 'eat': { const f = bestFood(w)!; w.inventory[f]--; v.hunger = Math.min(100, v.hunger + FOOD.find(x => x[0] === f)![1]); w.events.push(`Ate ${f.replace('_', ' ')}`); break; }
    case 'repair': for (const [k, n] of Object.entries(REPAIR)) w.inventory[k] -= n; for (const k in w.tools) w.tools[k] = 100; w.events.push('Tools repaired'); break;
    case 'cook': w.inventory.fish--; add(w, 'cooked_fish'); w.events.push('Cooked a fish'); break;
    case 'chop': { const i = nearObject(w, 'tree'); w.objectStock[i] = stock(w, i) - 1; add(w, 'wood'); wear(w, 'axe'); w.animCue = 'chop'; w.animCueAt = w.time; w.events.push('+1 wood'); break; }
    case 'mine': { const i = nearObject(w, 'rock'); w.objectStock[i] = stock(w, i) - 1; add(w, 'stone'); wear(w, 'pickaxe'); w.animCue = 'mine'; w.animCueAt = w.time; w.events.push('+1 stone'); break; }
    case 'fish': { const rod = has(w, 'rod'); w.fishReadyAt = w.time + T.fishCooldown; w.animCue = 'fish'; w.animCueAt = w.time;
      if (w.rand() < (rod ? 0.7 : 0.45)) { add(w, 'fish'); w.events.push('Caught a fish!'); } else w.events.push('Nothing biting…');
      wear(w, rod ? 'rod' : 'spear'); break; }
    case 'shoot': { w.shootReadyAt = w.time + 2; w.animCue = 'shoot'; w.animCueAt = w.time;
      const h = w.rand(); w.shotResult = h < 0.25 ? 0 : h < 0.7 ? 1 : 2; w.events.push(['Bullseye!', 'Hit the target', 'Missed'][w.shotResult]);
      w.tools.bow -= T.useWear / 2; if (w.tools.bow <= 0) { delete w.tools.bow; w.events.push('Your bow broke — craft a new one or repair sooner'); } break; }
    case 'dig': w.digReadyAt = w.time + T.digCooldown; w.animCue = 'dig'; w.animCueAt = w.time; add(w, 'roots'); wear(w, 'shovel'); w.events.push('Dug up edible roots'); break;
  }
}

export function toggleTorch(w: World) { w.torchManual = true; w.torchOn = !w.torchOn; w.events.push(w.torchOn ? 'Torch lit' : 'Torch out'); }
