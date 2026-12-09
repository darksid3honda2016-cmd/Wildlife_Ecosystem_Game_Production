// Dependency-free validator for /data against /data/schema (subset of JSON Schema:
// type, required, properties, additionalProperties:false, enum, pattern, minimum, maximum, items, local $ref).
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const map = { species: 'species.schema.json', worlds: 'world.schema.json' };
const errors = [];

let rootSchema;
function check(v, s, path) {
  if (s.$ref) s = s.$ref.slice(2).split('/').reduce((o, k) => o[k], rootSchema);
  const t = Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v;
  if (s.type) {
    const ok = s.type === 'integer' ? Number.isInteger(v) : s.type === t;
    if (!ok) return errors.push(`${path}: expected ${s.type}, got ${t}`);
  }
  if (s.enum && !s.enum.includes(v)) errors.push(`${path}: '${v}' not in [${s.enum}]`);
  if (s.pattern && !new RegExp(s.pattern).test(v)) errors.push(`${path}: '${v}' fails ${s.pattern}`);
  if (s.minimum !== undefined && v < s.minimum) errors.push(`${path}: ${v} < ${s.minimum}`);
  if (s.maximum !== undefined && v > s.maximum) errors.push(`${path}: ${v} > ${s.maximum}`);
  if (t === 'array' && s.items) v.forEach((x, i) => check(x, s.items, `${path}[${i}]`));
  if (t === 'object') {
    for (const r of s.required ?? []) if (!(r in v)) errors.push(`${path}: missing '${r}'`);
    for (const [k, x] of Object.entries(v)) {
      if (s.properties?.[k]) check(x, s.properties[k], `${path}.${k}`);
      else if (s.additionalProperties === false) errors.push(`${path}: unknown '${k}'`);
    }
  }
}

let count = 0;
for (const [dir, schemaFile] of Object.entries(map)) {
  const schema = JSON.parse(readFileSync(join(root, 'data/schema', schemaFile), 'utf8'));
  rootSchema = schema;
  const d = join(root, 'data', dir);
  if (!existsSync(d)) continue;
  const ids = new Set();
  for (const f of readdirSync(d).filter(f => f.endsWith('.json'))) {
    let obj;
    try { obj = JSON.parse(readFileSync(join(d, f), 'utf8')); }
    catch (e) { errors.push(`${dir}/${f}: invalid JSON (${e.message})`); continue; }
    check(obj, schema, `${dir}/${f}`);
    if (obj.id && `${obj.id}.json` !== f) errors.push(`${dir}/${f}: id '${obj.id}' must match filename`);
    if (ids.has(obj.id)) errors.push(`${dir}/${f}: duplicate id '${obj.id}'`);
    ids.add(obj.id); count++;
  }
}
if (errors.length) { console.error(errors.join('\n')); console.error(`FAIL: ${errors.length} error(s)`); process.exit(1); }
console.log(`OK: ${count} file(s) valid`);
