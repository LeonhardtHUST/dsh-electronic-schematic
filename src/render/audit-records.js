import { readFileSync } from 'node:fs';
import YAML from 'yaml';

// Our own audit notes (no standard text or figures). Optional at runtime: an install
// without the docs directory simply reports no records.
let cache;
function loadRecords() {
  if (cache !== undefined) return cache;
  try {
    const text = readFileSync(
      new URL('../../docs/standards-audit/glyph-records.yaml', import.meta.url),
      'utf8',
    );
    const doc = YAML.parse(text);
    if (doc?.schema_version !== 'glyph-audit/1.0' || !Array.isArray(doc.records)) throw new Error();
    cache = doc.records.filter((record) => typeof record?.id === 'string');
  } catch {
    cache = null;
  }
  return cache;
}

// Image-derived IR may use short type names; records use the canonical ones.
const ALIASES = new Map([
  ['logic.and', 'logic_basic.and'],
  ['logic.or', 'logic_basic.or'],
  ['logic.nand', 'logic_basic.nand'],
  ['logic.nor', 'logic_basic.nor'],
  ['logic.xor', 'logic_basic.xor'],
  ['logic.not', 'logic_basic.not'],
]);
const canonical = (type) => ALIASES.get(type) ?? type;

/** Record ids that describe one IR component type, or null when unknown/unavailable. */
export function auditRecordIds(type, records = loadRecords()) {
  if (typeof type !== 'string' || records === null) return null;
  const ids = records
    .filter((record) => record.our_element === canonical(type))
    .map((record) => record.id)
    .sort();
  return ids.length ? ids : null;
}

/**
 * True only when every record for the type names a reviewer and settles its licence,
 * and the file itself does not declare the release closed.
 */
export function auditedGlyphs(type, records = loadRecords(), release = loadRelease()) {
  if (records === null || release !== true) return false;
  if (typeof type !== 'string') return false;
  const own = records.filter((record) => record.our_element === canonical(type));
  return (
    own.length > 0 &&
    own.every((record) => record.reviewer !== 'pending' && record.license !== 'pending')
  );
}

function loadRelease() {
  try {
    const text = readFileSync(
      new URL('../../docs/standards-audit/glyph-records.yaml', import.meta.url),
      'utf8',
    );
    return YAML.parse(text)?.runtime_release === true;
  } catch {
    return false;
  }
}

/** Whether one IR is fully covered by released records. */
export function irAudited(ir, records = loadRecords(), release = loadRelease()) {
  return (
    Array.isArray(ir?.components) &&
    ir.components.length > 0 &&
    ir.components.every((component) => auditedGlyphs(component?.type, records, release))
  );
}
