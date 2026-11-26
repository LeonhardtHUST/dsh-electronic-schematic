import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { validateIR } from '../../../src/core/data.js';
import { renderSchematic } from '../../../src/render/index.js';

const read = (name) => readFileSync(new URL(name, import.meta.url));
const json = (name) => JSON.parse(read(name));
const { ok, data } = json('result.json');
const { ir } = data;
assert.equal(ok, true);
assert.equal(data.noDiagram, undefined);
assert.deepEqual(ir, json('reader.ir.json'));
assert.ok(['draft', 'provisional'].includes(ir.read_status));
assert.equal(ir.source.sha256, createHash('sha256').update(read('input.png')).digest('hex'));
assert.equal(validateIR(ir).valid, true);
assert.equal(ir.components.length, 0);
assert.deepEqual(ir.nets, {});
assert.equal(ir.observations.wires.length, 0);
assert.equal(ir.observations.crossings.length, 0);
assert.ok(ir.observations.non_circuit_strokes.length >= 2);
assert.equal(ir.uncertainties.length, 1);
for (const backend of ['svg', 'schemdraw', 'circuitikz']) {
  assert.throws(() => renderSchematic(ir, { backend }), /unsupported empty circuit/);
}
console.log(
  JSON.stringify(
    {
      schema_version: 'reader-no-circuit-check/1.0',
      input_sha256: ir.source.sha256,
      schema_valid: true,
      components: 0,
      nets: 0,
      wires: 0,
      crossings: 0,
      non_circuit_strokes: ir.observations.non_circuit_strokes.length,
      uncertainties: ir.uncertainties.length,
      noDiagram_marker_used: false,
      renderer_refusal: 'unsupported empty circuit',
      route: data.job.route,
      job_completed_at: data.job.completedAt,
    },
    null,
    2,
  ),
);
