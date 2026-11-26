import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { validateIR } from '../../../src/core/data.js';
import { validateIRLifecycle } from '../../../src/core/ir-lifecycle.js';
import { exportSpice } from '../../../src/core/index.js';

const read = (name) => readFileSync(new URL(name, import.meta.url));
const json = (name) => JSON.parse(read(name));
const { ok, data } = json('result.json');
const ir = data.ir;
assert.equal(ok, true);
assert.equal(data.provisional, true);
assert.deepEqual(ir, json('reader.ir.json'));
assert.equal(ir.source.sha256, createHash('sha256').update(read('input.png')).digest('hex'));
assert.equal(validateIR(ir).valid, true);
assert.equal(validateIRLifecycle(ir).valid, true);
assert.equal(ir.observations.crossings.length, 2);
assert.deepEqual(
  ir.observations.crossings.map(({ id, geometry, dot, bridge, resolution }) => ({
    id,
    geometry,
    dot,
    bridge,
    resolution,
  })),
  [
    { id: 'X1', geometry: 'X', dot: 'absent', bridge: 'absent', resolution: 'ambiguous' },
    { id: 'X2', geometry: 'T', dot: 'absent', bridge: 'absent', resolution: 'ambiguous' },
  ],
);
for (const id of ['X1', 'X2']) assert.ok(ir.uncertainties.some(({ target }) => target === id));
assert.throws(() => exportSpice(ir), /unresolved crossings: X1, X2/);
console.log(
  JSON.stringify(
    {
      schema_version: 'reader-photo-check/1.0',
      input_sha256: ir.source.sha256,
      schema_valid: true,
      lifecycle_valid: true,
      components: ir.components.map(({ id, type }) => ({ id, type })),
      crossings: ir.observations.crossings.map(({ id, geometry, dot, bridge, resolution }) => ({
        id,
        geometry,
        dot,
        bridge,
        resolution,
      })),
      linked_uncertainties: ['X1', 'X2'],
      assertive_netlist: false,
      spice_refusal: 'unresolved crossings: X1, X2',
      route: data.job.route,
      job_completed_at: data.job.completedAt,
    },
    null,
    2,
  ),
);
