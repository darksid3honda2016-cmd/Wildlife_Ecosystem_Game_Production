/** Mirrors data/schema/species.schema.json (schemaVersion 1). */
export interface SpeciesDef {
  schemaVersion: number;
  id: string;
  displayName: string;
  role: 'prey' | 'herbivore' | 'predator' | 'pollinator';
  diet: string[];
  movement: { style: string; walkSpeed: number; runSpeed: number };
  senses: { detectRange: number; alertness: number; fleeDistance: number };
  needs: Record<string, number>;
  behaviors: string[];
  threats?: string[];
  habitatPreference: Record<string, number>;
  stateCooldownSeconds?: number;
}

export interface Vec2 { x: number; y: number }
export const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y);
