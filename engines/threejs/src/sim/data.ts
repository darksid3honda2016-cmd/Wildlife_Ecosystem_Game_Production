import type { SpeciesDef } from './types';
import type { WorldDef } from './worldDef';
// Engine-agnostic data from repo /data. Validated by tools/validate-data.mjs.
import rabbit from '../../../../data/species/rabbit.json';
import deer from '../../../../data/species/deer.json';
import fox from '../../../../data/species/fox.json';
import butterfly from '../../../../data/species/butterfly.json';
import frog from '../../../../data/species/frog.json';
import heron from '../../../../data/species/heron.json';
import squirrel from '../../../../data/species/squirrel.json';
import owl from '../../../../data/species/owl.json';
import meadow01 from '../../../../data/worlds/meadow_01.json';
export const SPECIES = [rabbit, deer, fox, butterfly, frog, heron, squirrel, owl] as unknown as SpeciesDef[];
export const WORLDS: Record<string, WorldDef> = { meadow_01: meadow01 as WorldDef };
