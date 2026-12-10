/** Mirrors data/schema/world.schema.json (schemaVersion 1). */
export interface Shape { kind: 'circle' | 'rect'; x: number; y: number; r?: number; w?: number; h?: number; rot?: number }
export interface Habitat { food?: number; water?: number; shelter?: number; vegetation?: number; safety?: number }
export type ZoneType = 'meadow' | 'forest' | 'water' | 'path' | 'degraded';
export interface EcologyDef { grassCell: number; minFood: number; depletionFactor: number; regrowPerSecond: { grass?: number; flowers?: number; bush?: number } }
export type ItemKind = 'berries' | 'seeds' | 'sticks' | 'stone';
export interface RestorationDef { item: ItemKind; steps: number; spacing: number; growSeconds?: number; restoredHabitat: Habitat; onComplete?: { addFlowers?: number } }
export interface ZoneDef { id: string; type: ZoneType; shape: Shape; blocksPlayer?: boolean; habitat?: Habitat; restoration?: RestorationDef }
export interface BuildSiteDef { id: string; structure: 'observation_hide'; x: number; y: number; cost: Partial<Record<ItemKind, number>>; hideRadius?: number; hideStealth?: number }
export interface ObjectiveDef {
  id: string; type: 'discover' | 'discover_species' | 'collect' | 'restore' | 'build' | 'observe'; text: string;
  targets?: string[]; item?: string; count?: number; zone?: string; site?: string; range?: number; seconds?: number;
}
export type ObjectType = 'tree' | 'bush' | 'rock' | 'flowers' | 'log' | 'landmark_oak' | 'chest' | 'ore';
export interface ObjectDef { type: ObjectType; x: number; y: number; r: number; blocks?: boolean }
export interface ResourceDef { id: string; kind: ItemKind; x: number; y: number; amount: number }
export interface WorldDef {
  schemaVersion: number; id: string; displayName: string;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  baseZone: 'meadow' | 'forest';
  zoneDefaults: Partial<Record<ZoneType, Habitat>>;
  zones: ZoneDef[]; objects: ObjectDef[]; resources: ResourceDef[];
  spawns: { kind: string; x: number; y: number }[];
  buildSites: BuildSiteDef[];
  objectives: ObjectiveDef[];
  ecology?: EcologyDef;
  dayNight?: { dayLengthSeconds: number; startHour: number };
  population?: { checkSeconds: number; species: Record<string, { min: number; max: number; birthChance: number }> };
  camp?: { workbench?: number[]; anvil?: number[]; target?: number[] };
  companion?: { id: string; name: string; followDistance: number; maxSpeed: number; senseRange: number };
}
