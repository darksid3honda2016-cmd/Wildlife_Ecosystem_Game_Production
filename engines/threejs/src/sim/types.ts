/** Mirrors data/schema/species.schema.json (schemaVersion 1). */
export interface SpeciesDef {
  schemaVersion: number;
  id: string;
  displayName: string;
  role: 'prey' | 'herbivore' | 'predator' | 'pollinator';
  diet: string[];
  movement: { style: string; walkSpeed: number; runSpeed: number; flies?: boolean };
  senses: { detectRange: number; alertness: number; fleeDistance: number };
  needs: {
    hungerRate: number; fatigueRate: number; thirstRate: number;
    hungerThreshold: number; fatigueThreshold: number; thirstThreshold: number;
  };
  behaviors: string[];
  threats?: string[];
  habitatPreference: Record<string, number>;
  recovery: { feed: number; drink: number; rest: number };
  social?: { alarmRange: number };
  shelter?: string[];
  prey?: string[];
  hunting?: {
    stalkSpeedFactor: number; stalkStealth: number; pounceRange: number;
    chaseSeconds: number; giveUpDistance: number; cooldownSeconds: number;
  };
  stateCooldownSeconds?: number;
  forageImpact?: number;
  activeHours?: [number, number][];
}

export interface Vec2 { x: number; y: number }
export const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y);
