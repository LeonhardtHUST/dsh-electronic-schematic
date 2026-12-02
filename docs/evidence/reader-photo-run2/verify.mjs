import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { validateIR } from '../../../src/core/data.js';
import { validateIRLifecycle } from '../../../src/core/ir-lifecycle.js';
import { exportSpice, topologyFingerprint } from '../../../src/core/index.js';
import { renderSchematic } from '../../../src/render/index.js';

const read = (path) => readFileSync(new URL(path, import.meta.url));
const { ok, data } = JSON.parse(read('result.json'));
const { ir, job } = data;
const inputSha256 = createHash('sha256').update(read('../reader-photo/input.png')).digest('hex');
assert.equal(ok, true);
assert.equal(data.provisional, true);
assert.equal(ir.source.sha256, inputSha256);
assert.equal(validateIR(ir).valid, true);
assert.equal(validateIRLifecycle(ir).valid, true);
const before = structuredClone(ir);
const pins = ir.components.map(({ id, type, terminals }) => [id, type, terminals]);
assert.deepEqual(pins, [
  ['TERM_TL', 'connector.terminal', { 1: 'N_TOP_LEFT' }],
  ['TERM_TC', 'connector.terminal', { 1: 'N_TOP_RIGHT' }],
  ['TERM_BL', 'connector.terminal', { 1: 'N_BOT_LEFT' }],
  ['TERM_BC', 'connector.terminal', { 1: 'N_BOT_RIGHT' }],
]);
const pending = ['X1', 'X2'];
assert.deepEqual(
  ir.observations.crossings.map(({ id, resolution }) => [id, resolution]),
  [
    ['X1', 'ambiguous'],
    ['X2', 'ambiguous'],
  ],
);
for (const id of pending)
  assert.ok(ir.uncertainties.some(({ target }) => target === `observations.crossings.${id}`));
assert.throws(() => exportSpice(ir), /unresolved crossings: X1, X2/);
for (const backend of ['circuitikz', 'schemdraw'])
  assert.throws(() => renderSchematic(ir, { backend }), { code: 'RENDER_UNSUPPORTED' });
for (const preset of ['gbt-strict', 'iec-standard'])
  assert.throws(() => renderSchematic(ir, { preset }), { code: 'SYMBOL_UNVERIFIED' });
const { svg, report } = renderSchematic(ir, { backend: 'svg', preset: 'default' });
assert.deepEqual(ir, before);
assert.equal(report.read_status, 'provisional');
assert.deepEqual(report.unresolved_crossings, pending);
assert.equal(report.topology_fingerprint, topologyFingerprint(ir));
assert.deepEqual(
  report.components.map(({ id, type, terminals }) => [id, type, terminals]),
  pins,
);
assert.ok(report.components.every(({ symbol_origin }) => symbol_origin.audit === 'not-registered'));
assert.match(svg, /UNRESOLVED CONNECTIVITY/);
for (const id of pending) assert.match(svg, new RegExp(`${id}: ambiguous`));
const visible = Array.from(
  svg.matchAll(
    /<g data-component="([^"]+)" data-terminal-observation="1" data-net-1="([^"]+)"[^>]*>([^]*?)<\/g>/g,
  ),
  ([, id, net, body]) => {
    assert.ok(body.includes(`>${net}</text>`) && body.includes(`>${id}</text>`));
    assert.match(body, /identity unconfirmed/);
    return [id, net];
  },
);
assert.deepEqual(
  visible,
  pins.map(([id, , terminals]) => [id, terminals['1']]),
);
if (process.argv[2] === '--preview') process.stdout.write(svg + '\n');
else {
  assert.equal(process.argv.length, 2);
  console.log(
    JSON.stringify(
      {
        schema_version: 'reader-photo-run2-check/1.0',
        input_sha256: inputSha256,
        schema_valid: true,
        lifecycle_valid: true,
        read_status: report.read_status,
        topology_fingerprint: report.topology_fingerprint,
        visible_candidate_terminals: visible,
        unresolved_crossings: pending,
        assertive_spice_export: 'refused',
        mechanical_source_export: 'refused',
        strict_preset_preview: 'refused',
        route: job.route,
        observed_usage: job.usage,
        independent_human_review: 'not-observed',
      },
      null,
      2,
    ),
  );
}
