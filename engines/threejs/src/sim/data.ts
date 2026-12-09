import type { SpeciesDef } from './types';
// Engine-agnostic data from repo /data. Validated by tools/validate-data.mjs.
import rabbit from '../../../../data/species/rabbit.json';
export const SPECIES: SpeciesDef[] = [rabbit as SpeciesDef];
