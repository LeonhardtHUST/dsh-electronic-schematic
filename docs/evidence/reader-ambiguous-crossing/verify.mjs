import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { renderSchematic } from '../../../src/render/index.js';
import { exportSpice, validateIR } from '../../../src/core/index.js';

const read = (name) => readFileSync(new URL(name, import.meta.url));
const json = (name) => JSON.parse(read(name));
const { ok, data } = json('result.json');
const { ir } = data;
assert.equal(ok, true);
assert.equal(data.provisional, true);
assert.deepEqual(ir, json('reader.ir.json'));
assert.equal(ir.source.sha256, createHash('sha256').update(read('input.png')).digest('hex'));
assert.equal(validateIR(ir).valid, true);
assert.equal(ir.components.length, 0);
assert.equal(ir.observations.crossings.length, 1);
const [crossing] = ir.observations.crossings;
assert.deepEqual(
  {
    geometry: crossing.geometry,
    dot: crossing.dot,
    bridge: crossing.bridge,
    resolution: crossing.resolution,
  },
  { geometry: 'X', dot: 'absent', bridge: 'absent', resolution: 'ambiguous' },
);
assert.ok(ir.uncertainties.some(({ target }) => target === 'X1'));
assert.throws(() => exportSpice(ir), /unresolved crossings: X1/);
for (const backend of ['svg', 'schemdraw', 'circuitikz']) {
  assert.throws(() => renderSchematic(ir, { backend }), /unsupported empty circuit/);
}
console.log(
  JSON.stringify(
    {
      schema_version: 'reader-ambiguous-crossing-check/1.0',
      input_sha256: ir.source.sha256,
      schema_valid: true,
      components: 0,
      crossing: { geometry: 'X', dot: 'absent', bridge: 'absent', resolution: 'ambiguous' },
      linked_uncertainty: 'X1',
      assertive_netlist: false,
      spice_refused: 'unconfirmed provisional IR',
      route: data.job.route,
      job_completed_at: data.job.completedAt,
    },
    null,
    2,
  ),
);
