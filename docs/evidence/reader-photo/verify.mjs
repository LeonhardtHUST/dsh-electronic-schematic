import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { validateIR } from '../../../src/core/data.js';
import { validateIRLifecycle } from '../../../src/core/ir-lifecycle.js';
import { exportSpice, topologyFingerprint } from '../../../src/core/index.js';
import { renderSchematic } from '../../../src/render/index.js';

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
if (process.argv.length === 3 && process.argv[2] === '--preview') {
  const result = renderSchematic(ir, { backend: 'svg', preset: 'default' });
  const { report, svg } = result;
  assert.equal(report.topology_fingerprint, topologyFingerprint(ir));
  assert.equal(report.read_status, 'provisional');
  assert.deepEqual(report.unresolved_crossings, ['X1', 'X2']);
  assert.deepEqual(
    report.components.map(({ id, switch_state, symbol_origin }) => [
      id,
      switch_state,
      symbol_origin.audit,
    ]),
    [
      ['SW1', 'open', 'not-registered'],
      ['SW2', 'open', 'not-registered'],
    ],
  );
  assert.ok(report.components.every(({ symbol_origin }) => symbol_origin.system === null));
  assert.match(svg, /UNRESOLVED CONNECTIVITY/);
  assert.match(svg, /X1: ambiguous/);
  assert.match(svg, /X2: ambiguous/);
  const terminals = [
    ...svg.matchAll(
      /<g data-component="([^"]+)" data-net-1="([^"]+)" data-net-2="([^"]+)" data-switch-state="open"[^>]*>([^]*?)<\/g>/g,
    ),
  ].map(([, id, left, right, body]) => {
    // Compare visible labels, not just metadata echoed from the IR.
    assert.ok(body.includes(`>${left}</text>`) && body.includes(`>${right}</text>`));
    return [id, left, right];
  });
  assert.deepEqual(terminals, [
    ['SW1', 'N-SW1-JAW', 'N-SW1-PIVOT'],
    ['SW2', 'N-SW2-JAW', 'N-SW2-PIVOT'],
  ]);
  for (const backend of ['schemdraw', 'circuitikz']) {
    assert.throws(() => renderSchematic(ir, { backend }), { code: 'RENDER_UNSUPPORTED' });
  }
  process.stdout.write(svg);
} else {
  assert.equal(process.argv.length, 2, 'Only --preview is supported.');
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
}
