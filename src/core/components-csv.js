import { validateIRLifecycle } from './ir-lifecycle.js';

export const COMPONENTS_CSV_COLUMNS = Object.freeze([
  'id',
  'type',
  'value',
  'spice_value',
  'terminals',
  'power_terminals',
  'power_unit_connections',
]);

// Guard formula-like text even when preceded by whitespace or controls.
// Normalize the first significant character for detection only; preserve the text.
const FORMULA_PREFIXES = new Set(['=', '+', '-', '@']);
const LEADING_NOISE = /^[\p{White_Space}\p{Cc}\p{Cf}]+/u;

function guardFormula(text) {
  const significant = text.replace(LEADING_NOISE, '').normalize('NFKC');
  return FORMULA_PREFIXES.has(significant[0]) ? `'${text}` : text;
}

function quoteField(text) {
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

// Compact JSON with recursively sorted keys, so equal mappings always serialize
// to the same bytes regardless of insertion order.
function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object')
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
      .join(',')}}`;
  return JSON.stringify(value) ?? 'null';
}

const byComponentId = (left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0);

/**
 * Serialize the IR component table as RFC 4180-style CSV with CRLF line
 * endings. Lifecycle validation runs first and the IR is only read: export
 * never rewrites, reorders or normalizes the caller's document.
 */
export function exportComponentsCsv(ir) {
  validateIRLifecycle(ir);
  const text = (value) => guardFormula(value ?? '');
  const rows = [COMPONENTS_CSV_COLUMNS.join(',')];
  for (const component of [...ir.components].sort(byComponentId))
    rows.push(
      [
        text(component.id),
        text(component.type),
        text(component.value),
        text(component.spice_value),
        canonicalJson(component.terminals ?? {}),
        canonicalJson(component.power_terminals ?? {}),
        canonicalJson(component.power_unit_connections ?? {}),
      ]
        .map(quoteField)
        .join(','),
    );
  return `${rows.join('\r\n')}\r\n`;
}
