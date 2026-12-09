/** Mirrors data/schema/world.schema.json (schemaVersion 1). */
export interface Shape { kind: 'circle' | 'rect'; x: number; y: number; r?: number; w?: number; h?: number; rot?: number }
export interface Habitat { food?: number; water?: number; shelter?: number; vegetation?: number; safety?: number }
export type ZoneType = 'meadow' | 'forest' | 'water' | 'path' | 'degraded';
export interface ZoneDef { id: string; type: ZoneType; shape: Shape; blocksPlayer?: boolean; habitat?: Habitat }
export type ObjectType = 'tree' | 'bush' | 'rock' | 'flowers' | 'log' | 'landmark_oak';
export interface ObjectDef { type: ObjectType; x: number; y: number; r: number; blocks?: boolean }
export interface ResourceDef { id: string; kind: 'berries' | 'seeds'; x: number; y: number; amount: number }
export interface WorldDef {
  schemaVersion: number; id: string; displayName: string;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  baseZone: 'meadow' | 'forest';
  zoneDefaults: Partial<Record<ZoneType, Habitat>>;
  zones: ZoneDef[]; objects: ObjectDef[]; resources: ResourceDef[];
  spawns: { kind: string; x: number; y: number }[];
}
