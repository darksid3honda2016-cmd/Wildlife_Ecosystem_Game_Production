import type { Vec2 } from './types';
import type { Shape } from './worldDef';

/** Point-in-shape, with optional inflation (radius of a moving circle). */
export function inShape(p: Vec2, s: Shape, inflate = 0): boolean {
  const dx = p.x - s.x, dy = p.y - s.y;
  if (s.kind === 'circle') return Math.hypot(dx, dy) < (s.r ?? 0) + inflate;
  const c = Math.cos(-(s.rot ?? 0)), sn = Math.sin(-(s.rot ?? 0));
  const lx = dx * c - dy * sn, ly = dx * sn + dy * c;
  return Math.abs(lx) < (s.w ?? 0) / 2 + inflate && Math.abs(ly) < (s.h ?? 0) / 2 + inflate;
}

/** Push a circle (center p, radius r) out of a blocking circle. Mutates p. */
export function pushOutOfCircle(p: Vec2, r: number, cx: number, cy: number, cr: number): boolean {
  const dx = p.x - cx, dy = p.y - cy, d = Math.hypot(dx, dy), min = r + cr;
  if (d >= min) return false;
  const nx = d > 1e-6 ? dx / d : 1, ny = d > 1e-6 ? dy / d : 0;
  p.x = cx + nx * min; p.y = cy + ny * min;
  return true;
}
