/** Bounded explicit R/L/C/DC-V statements shared by local authoring and the DSH Host. */
import { Buffer } from 'node:buffer';
import { validateIRLifecycle } from './ir-lifecycle.js';

export const MAX_PASSIVE_TEXT_BYTES = 16 * 1024;
const MAX_PARTS = 64;
const IDENTIFIER = /^[A-Z][A-Z0-9_]{0,31}$/;
const REFERENCE = /^[RLCV][1-9][0-9]{0,5}$/;
const NUMBER = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d{1,2})?$/;
const BUILTIN = new Map([
  ['R', { type: 'passive.resistor', unit: 'Ohm', label: 'Ω' }],
  ['L', { type: 'passive.inductor', unit: 'H', label: 'H' }],
  ['C', { type: 'passive.capacitor', unit: 'F', label: 'F' }],
  ['V', { type: 'energy.dc_voltage_source', unit: 'V', label: 'V' }],
]);
const invalid = () => {
  throw new Error('PASSIVE_TEXT_UNSUPPORTED');
};

export function parsePassiveText(text) {
  if (
    typeof text !== 'string' ||
    text.length > MAX_PASSIVE_TEXT_BYTES ||
    Buffer.byteLength(text) > MAX_PASSIVE_TEXT_BYTES ||
    /[^A-Za-z0-9_.+\- \t\r\n/]/.test(text) ||
    /\r(?!\n)/.test(text)
  )
    invalid();
  const rows = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (rows.length < 4 || rows.length > MAX_PARTS + 3 || rows[0] !== 'schematic-passive/1')
    invalid();
  const document = /^circuit ([A-Z][A-Z0-9_]{0,31})$/.exec(rows[1])?.[1];
  const reference = /^ref ([A-Z][A-Z0-9_]{0,31})$/.exec(rows[2])?.[1];
  if (!document || !reference) invalid();
  const netCounts = new Map();
  const ids = new Set();
  const components = rows.slice(3).map((line) => {
    const words = line.split(/[ \t]+/);
    if (words.length !== 5) invalid();
    const [id, positive, negative, value, unit] = words;
    const mapping = BUILTIN.get(id[0]);
    const number = Number(value);
    if (
      !mapping ||
      !REFERENCE.test(id) ||
      ids.has(id) ||
      !IDENTIFIER.test(positive) ||
      !IDENTIFIER.test(negative) ||
      positive === negative ||
      !NUMBER.test(value) ||
      value.length > 24 ||
      !Number.isFinite(number) ||
      (id[0] !== 'V' && number <= 0) ||
      unit !== mapping.unit
    )
      invalid();
    ids.add(id);
    for (const net of [positive, negative]) netCounts.set(net, (netCounts.get(net) ?? 0) + 1);
    return {
      id,
      type: mapping.type,
      terminals: { 1: positive, 2: negative },
      value: `${value} ${mapping.label}`,
      spice_value: value,
    };
  });
  if (!netCounts.has(reference) || [...netCounts.values()].some((count) => count < 2)) invalid();
  const ir = {
    ir_version: 'schematic-ir/1.0',
    document_id: document,
    read_status: 'born-digital',
    source: { kind: 'text', reference: 'schematic-passive/1 explicit declarations' },
    interpretation: { detected_families: [], crossing_convention: 'unknown' },
    components,
    nets: Object.fromEntries(
      [...netCounts.keys()].map((net) => [net, net === reference ? { spice_ground: true } : {}]),
    ),
    observations: { symbols: [], wires: [], crossings: [] },
    uncertainties: [],
  };
  validateIRLifecycle(ir);
  return ir;
}
