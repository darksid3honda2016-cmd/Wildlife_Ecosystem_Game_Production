/**
 * Food stocks (0–1) per food object and per grass grid cell. Feeding depletes a source; stocks regrow.
 * Keys: "o:<object index>" | "g:<cx>,<cy>". Missing entries are full — only depleted ones are stored.
 * Port-parity with engines/godot/Sim/Ecology.cs.
 */
import type { Vec2 } from './types';
import type { WorldDef, EcologyDef } from './worldDef';

const DEFAULT_CFG: EcologyDef = { grassCell: 4, minFood: 0.2, depletionFactor: 0.6, regrowPerSecond: {} };

export class Ecology {
  readonly cfg: EcologyDef;
  readonly objects = new Map<number, number>();
  readonly grass = new Map<string, number>(); // "cx,cy" → stock
  constructor(private readonly def: WorldDef) { this.cfg = def.ecology ?? DEFAULT_CFG; }

  cell(p: Vec2): string { return `${Math.floor(p.x / this.cfg.grassCell)},${Math.floor(p.y / this.cfg.grassCell)}`; }
  grassAt(p: Vec2): number { return this.grass.get(this.cell(p)) ?? 1; }
  objectStock(i: number): number { return this.objects.get(i) ?? 1; }
  static objectKey(i: number): string { return `o:${i}`; }
  grassKey(p: Vec2): string { return `g:${this.cell(p)}`; }

  stockOf(key: string): number {
    return key.startsWith('o:') ? this.objectStock(Number(key.slice(2))) : this.grass.get(key.slice(2)) ?? 1;
  }

  deplete(key: string, amount: number) {
    if (amount <= 0) return;
    if (key.startsWith('o:')) { const i = Number(key.slice(2)); this.objects.set(i, Math.max(0, this.objectStock(i) - amount)); return; }
    const c = key.slice(2);
    this.grass.set(c, Math.max(0, (this.grass.get(c) ?? 1) - amount));
  }

  regrow(dt: number) {
    const r = this.cfg.regrowPerSecond;
    for (const [i, v] of this.objects) { const n = v + (r[this.def.objects[i].type as keyof typeof r] ?? 0) * dt; if (n >= 1) this.objects.delete(i); else this.objects.set(i, n); }
    for (const [c, v] of this.grass) { const n = v + (r.grass ?? 0) * dt; if (n >= 1) this.grass.delete(c); else this.grass.set(c, n); }
  }
}
