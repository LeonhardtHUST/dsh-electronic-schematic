#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertSafeData } from '../src/core/data.js';
import { validateIRLifecycle } from '../src/core/ir-lifecycle.js';
import { readUniqueJson } from './bounded-read.mjs';

const CODE = 'EPRJ3_DESIGN_UNSUPPORTED';
const ROOT_FIELDS = [
  'ir_version',
  'document_id',
  'read_status',
  'source',
  'interpretation',
  'components',
  'nets',
  'observations',
  'uncertainties',
  'render_request',
];
const PASSIVE_FIELDS = ['id', 'type', 'terminals', 'value', 'device_class'];
const MODELS = new Map([
  ['passive.resistor', { prefix: 'R', symbol: 'RES', footprint: 'R0603' }],
  ['passive.capacitor', { prefix: 'C', symbol: 'CAP', footprint: 'C0603' }],
  ['passive.inductor', { prefix: 'L', symbol: 'IND', footprint: 'L0603' }],
]);
const isRecord = (input) => input !== null && typeof input === 'object' && !Array.isArray(input);
const allowed = (input, keys) =>
  isRecord(input) && Object.keys(input).every((key) => keys.includes(key));
const valueText = (value) =>
  typeof value === 'string' &&
  /^[A-Za-z0-9][A-Za-z0-9 .+\-µμΩ]{0,63}$/.test(value) &&
  value.trim() === value;

function fail(message) {
  throw Object.assign(new Error(message), { code: CODE });
}

/** Validate and map one determinate passive IR instance, retaining its local names. */
export function readPassiveSheet(ir, footprints) {
  let checked;
  try {
    assertSafeData(footprints);
    checked = validateIRLifecycle(ir);
  } catch {
    fail('Input must contain a valid v1 sheet and a footprint map');
  }
  if (
    !allowed(ir, ROOT_FIELDS) ||
    !['verified', 'author-confirmed', 'born-digital'].includes(ir.read_status) ||
    ir.uncertainties?.length ||
    checked.topology.ambiguous_crossings.length
  )
    fail('Export requires a determinate single sheet within the prototype scope');
  if (
    !isRecord(footprints) ||
    !ir.components.length ||
    ir.components.length > 32 ||
    Object.keys(footprints).length !== ir.components.length
  )
    fail('Every part requires an explicit supported package preset');

  const nets = new Map();
  let reference;
  for (const [name, meta] of Object.entries(ir.nets)) {
    if (!/^[A-Z][A-Z0-9_]{0,31}$/.test(name) || name === 'NC' || !allowed(meta, ['spice_ground']))
      fail('Only explicit simple net names and reference metadata are supported');
    if (meta.spice_ground === true) {
      if (reference !== undefined) fail('Exactly one reference net is required');
      reference = name;
    }
    nets.set(name, 0);
  }

  const parts = ir.components.map((component) => {
    const model = MODELS.get(component.type);
    const { id, value, terminals } = component;
    if (
      !model ||
      !allowed(component, PASSIVE_FIELDS) ||
      (component.device_class !== undefined && component.device_class !== 'passive') ||
      !new RegExp(`^${model.prefix}[1-9][0-9]{0,5}$`).test(id) ||
      !valueText(value)
    )
      fail('Only plain two-terminal R/L/C components with explicit display values are supported');
    if (!Object.hasOwn(footprints, id) || footprints[id] !== model.footprint)
      fail('Every part requires an explicit supported package preset');
    const a = terminals['1'];
    const b = terminals['2'];
    if (Object.keys(terminals).length !== 2 || a === b || !nets.has(a) || !nets.has(b))
      fail('Only ordered pins 1 and 2 on distinct declared nets are supported');
    for (const net of [a, b]) nets.set(net, nets.get(net) + 1);
    return { id, symbol: model.symbol, footprint: model.footprint, value, pins: { 1: a, 2: b } };
  });
  return { parts, reference, nets };
}

/** Deliberately narrow schematic-only mapping, not a full `.eprj3` writer. */
export function toEprj3Design(ir, footprints) {
  const { parts, reference, nets } = readPassiveSheet(ir, footprints);
  // Only the standalone adapter is fixed to page one. The bound-page adapter
  // assigns target sheets by instance path, not by the source page number.
  if (ir.source.page !== undefined && ir.source.page !== 1)
    fail('Export requires a determinate single sheet within the prototype scope');
  if (reference === undefined) fail('Exactly one reference net is required');
  if ([...nets.values()].some((count) => count < 2))
    fail('Every net needs at least two explicitly connected part pins');

  return {
    name: 'dsh-passive-fixture',
    sheet: { schematic: 'Schematic1', name: 'P1' },
    skipPcb: true,
    powers: { [reference]: 'down' },
    parts,
  };
}

function direct() {
  try {
    return (
      !!process.argv[1] &&
      realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url))
    );
  } catch {
    return false;
  }
}
if (direct()) {
  try {
    const args = process.argv.slice(2);
    if (args.length !== 2 || args.some((path) => !path)) fail('Input files are required');
    const ir = readUniqueJson(args[0], 512 * 1024, 'source IR');
    const footprints = readUniqueJson(args[1], 4096, 'package mapping');
    process.stdout.write(`${JSON.stringify(toEprj3Design(ir, footprints), null, 2)}\n`);
  } catch {
    process.stderr.write(`${CODE}\n`);
    process.exitCode = 1;
  }
}
