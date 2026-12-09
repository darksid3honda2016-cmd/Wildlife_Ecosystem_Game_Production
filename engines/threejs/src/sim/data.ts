import type { SpeciesDef } from './types';
import type { WorldDef } from './worldDef';
// Engine-agnostic data from repo /data. Validated by tools/validate-data.mjs.
import rabbit from '../../../../data/species/rabbit.json';
import deer from '../../../../data/species/deer.json';
import meadow01 from '../../../../data/worlds/meadow_01.json';
export const SPECIES: SpeciesDef[] = [rabbit as SpeciesDef, deer as SpeciesDef];
export const WORLDS: Record<string, WorldDef> = { meadow_01: meadow01 as WorldDef };
