import { has } from '../core/data.js';

const confirmed = new Set(['born-digital', 'verified', 'author-confirmed']);
const outputs = ['1', '7'];
const exactRecord = (value, keys) =>
  value !== null &&
  typeof value === 'object' &&
  !Array.isArray(value) &&
  Object.keys(value).length === keys.length &&
  keys.every((key) => has(value, key));

// Only an explicit declaration can select a branch. Check it against existing
// validated render rows before omitting any drawing; this is not a topology edit.
export function planPullupOmissions(rows, { readStatus, uncertain }) {
  const byId = new Map(rows.map((row) => [row.component.id, row]));
  const omitted = new Map();
  for (const row of rows) {
    const { component, power_presentation } = row;
    if (row.kind !== 'lm393' || power_presentation.display.external_pullups !== 'hide-with-note')
      continue;
    const reject = (reason) => {
      throw Object.assign(new Error(`${component.id}: cannot hide external pull-ups: ${reason}`), {
        code: 'RENDER_UNSUPPORTED',
      });
    };
    if (
      power_presentation.diagram_context !== 'analog_analysis' ||
      uncertain ||
      !confirmed.has(readStatus)
    )
      reject('requires determinate analog-analysis preview');
    const branches = component.external_pullup_branches;
    if (!exactRecord(branches, outputs)) reject('explicit branches must cover both outputs');
    const outputNets = new Set(outputs.map((pin) => row.terminals[pin]));
    if (outputNets.size !== outputs.length) reject('output networks must be distinct');
    const chipSupply = new Set(Object.values(row.power_terminals));
    for (const pin of outputs) {
      const branch = branches[pin];
      if (!exactRecord(branch, ['resistor_id', 'rail_net'])) reject('invalid branch declaration');
      const { resistor_id, rail_net } = branch;
      const output_net = row.terminals[pin];
      const resistor = byId.get(resistor_id);
      if (typeof resistor_id !== 'string' || resistor?.kind !== 'R' || omitted.has(resistor_id))
        reject('each branch must identify a distinct existing resistor');
      if (typeof rail_net !== 'string' || chipSupply.has(rail_net) || outputNets.has(rail_net))
        reject('the pull-up rail must differ from chip supply and output networks');
      const pins = Object.values(resistor.terminals);
      if (!pins.includes(rail_net) || !pins.includes(output_net))
        reject('the resistor must connect the declared rail and output');
      omitted.set(resistor_id, {
        component_id: component.id,
        output_pin: pin,
        resistor_id,
        output_net,
        rail_net,
      });
    }
  }
  return omitted;
}
