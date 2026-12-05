import { has } from './data.js';
import { analyzeIR } from './topology.js';
import { checkPowerIntegrity } from './policies.js';
const KINDS = new Map([
  ['passive.resistor', 'R'],
  ['passive.capacitor', 'C'],
  ['passive.inductor', 'L'],
  ['energy.dc_voltage_source', 'V'],
  ['energy.dc_current_source', 'I'],
]);
// Deliberately accept numeric literals only; expressions, directives and arbitrary
// ngspice statements are outside the supported primitive exporter.
const NUMBER =
  '[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][+-]?\\d+)?(?:[TtGgKkUuNnPpFf]|[Mm](?:[Ee][Gg])?)?';
const VALUE = new RegExp(`^${NUMBER}$`);
const DC_VALUE = new RegExp(`^(?:[Dd][Cc][ \\t]+)?${NUMBER}$`);
const NET = /^[A-Za-z_][A-Za-z0-9_]*$/;
export function exportSpice(ir) {
  const analysis = analyzeIR(ir);
  if (analysis.topology?.ambiguous_crossings.length)
    throw new Error(`unresolved crossings: ${analysis.topology.ambiguous_crossings.join(', ')}`);
  if (!analysis.valid) throw new Error(`IR errors: ${analysis.errors.join('; ')}`);
  const powerIssues = checkPowerIntegrity(ir, { diagram_context: 'spice_simulation' });
  if (powerIssues.length) throw new Error(`IR errors: ${powerIssues.join('; ')}`);
  if (!['verified', 'author-confirmed', 'born-digital'].includes(ir.read_status))
    throw new Error('image-to-netlist requires verified/author-confirmed connectivity');
  if (ir.uncertainties?.length || ir.components.some((c) => c.pins_unobserved?.length))
    throw new Error('unresolved uncertainties or unobserved pins block SPICE export');
  const entries = Object.entries(ir.nets);
  if (!entries.length) throw new Error('no semantic nets defined');
  const aliases = new Map(),
    seenNames = new Set();
  for (const [net, meta] of entries) {
    if ((!NET.test(net) || net.trim() !== net) && net !== '0')
      throw new Error(`unsafe SPICE net identifier: ${net}`);
    if (seenNames.has(net.toLowerCase()))
      throw new Error(`duplicate case-insensitive SPICE net: ${net}`);
    seenNames.add(net.toLowerCase());
    if (net === '0' && meta.spice_ground !== true)
      throw new Error('net 0 requires explicit spice_ground declaration');
    aliases.set(net, meta.spice_ground === true ? '0' : net);
  }
  if (entries.filter(([, meta]) => meta.spice_ground === true).length !== 1)
    throw new Error('require exactly one explicit SPICE reference ground declared');
  if (!ir.components.length) throw new Error('no components defined');
  let usesReference = false;
  const refs = new Set();
  const lines = ['* dsh-schematic generated from verified IR; models limited to R/C/L/V/I'];
  for (const c of ir.components) {
    if (!KINDS.has(c.type)) throw new Error(`unsupported component/model: ${c.id} type=${c.type}`);
    const expected = KINDS.get(c.type),
      ref = c.id;
    if (!new RegExp(`^${expected}[A-Za-z0-9_]+$`, 'i').test(ref) || ref.trim() !== ref)
      throw new Error(
        `${ref}: SPICE element ID must begin with ${expected} and contain only safe identifier characters`,
      );
    if (refs.has(ref.toLowerCase()))
      throw new Error(`duplicate case-insensitive SPICE ref: ${ref}`);
    refs.add(ref.toLowerCase());
    const pins = c.terminals;
    if (!has(pins, '1') || !has(pins, '2') || Object.keys(pins).length !== 2)
      throw new Error(`${ref}: require exactly ordered terminals 1, 2`);
    if (
      Object.keys(c.power_terminals ?? {}).length ||
      Object.keys(c.power_unit_connections ?? {}).length ||
      Object.keys(c.model ?? {}).length
    )
      throw new Error(`${ref}: unsupported model or power terminals`);
    if (!aliases.has(pins['1']) || !aliases.has(pins['2']))
      throw new Error(`${ref}: unresolved terminal`);
    if (
      typeof c.spice_value !== 'string' ||
      /[\r\n\0]/.test(c.spice_value) ||
      !(['V', 'I'].includes(expected) ? DC_VALUE : VALUE).test(c.spice_value)
    )
      throw new Error(`${ref}: missing or malformed explicit spice_value`);
    const first = aliases.get(pins['1']);
    const second = aliases.get(pins['2']);
    usesReference ||= first === '0' || second === '0';
    lines.push(`${ref} ${first} ${second} ${c.spice_value}`);
  }
  if (!usesReference)
    throw new Error('SPICE reference ground must be used by an exported terminal');
  lines.push('.end');
  return `${lines.join('\n')}\n`;
}
