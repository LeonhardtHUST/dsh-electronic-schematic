import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  exportSpice,
  extractTopology,
  topologyFingerprint,
  validateIR,
  validateTerminalNets,
} from '../../../src/core/index.js';
import { renderSchematic } from '../../../src/render/index.js';

const read = (name) => readFileSync(new URL(name, import.meta.url));
const json = (name) => JSON.parse(read(name));
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const { ok, data } = json('result.json');
const { ir } = data;
const golden = json('../../../tests/fixtures/rlc-series-parallel.ir.json');
assert.equal(ok, true);
assert.deepEqual(ir, json('reader.ir.json'));
const inputSha256 = digest(read('input.png'));
assert.equal(inputSha256, ir.source.sha256);
const schema = validateIR(ir);
const terminalIssues = validateTerminalNets(ir);
const topology = extractTopology(ir);
assert.equal(schema.valid, true);
assert.deepEqual(terminalIssues, []);
assert.equal(data.provisional, true);
assert.equal(ir.read_status, 'provisional');
assert.equal(ir.uncertainties.length, 6);
assert.deepEqual(topology.groups, data.validation.topology.groups);
const displayPin = (id, pin) =>
  id === 'V1' && pin === '1' ? '+' : id === 'V1' && pin === '2' ? '-' : pin;
const expected = Object.fromEntries(
  golden.components.map(({ id, terminals }) => [
    id,
    Object.fromEntries(Object.entries(terminals).map(([pin, net]) => [displayPin(id, pin), net])),
  ]),
);
assert.deepEqual(
  Object.fromEntries(ir.components.map(({ id, terminals }) => [id, terminals])),
  expected,
);
const preview = renderSchematic(ir, { backend: 'svg', preset: 'default' });
assert.equal(preview.report.topology_fingerprint, topologyFingerprint(ir));
assert.match(preview.svg, /UNRESOLVED CONNECTIVITY/);
if (process.argv[2] === '--svg') {
  process.stdout.write(preview.svg);
} else {
  assert.equal(read('preview.svg').toString('utf8'), preview.svg);
  // Read the emitted groups, not the renderer's report. This fixed-file check
  // compares label assignments only; it is not independent geometry extraction.
  const visible = Object.fromEntries(
    [
      ...preview.svg.matchAll(
        /<g data-component="([A-Z0-9]+)" data-net-1="([A-Z]+)" data-net-2="([A-Z]+)"( data-pin-1="\+" data-pin-2="-")?/g,
      ),
    ].map(([, id, left, right, explicit]) => [
      id,
      explicit ? { '+': left, '-': right } : { 1: left, 2: right },
    ]),
  );
  assert.deepEqual(visible, expected);
  assert.throws(() => renderSchematic(ir, { backend: 'schemdraw' }), {
    code: 'RENDER_UNSUPPORTED',
    message: /unresolved/,
  });
  assert.throws(() => renderSchematic(ir, { backend: 'circuitikz' }), {
    code: 'RENDER_UNSUPPORTED',
    message: /unresolved/,
  });
  assert.throws(() => renderSchematic(ir, { preset: 'gbt-strict' }), { code: 'SYMBOL_UNVERIFIED' });
  assert.throws(() => exportSpice(ir), /verified\/author-confirmed connectivity/);
  console.log(
    JSON.stringify(
      {
        schema_version: 'reader-rlc-check/1.0',
        input_sha256: inputSha256,
        ir_schema_valid: true,
        terminal_issues: terminalIssues,
        topology_groups: topology.groups,
        ambiguous_crossings: topology.ambiguous_crossings,
        preview_sha256: digest(preview.svg),
        preview_terminal_labels_match_golden: true,
        topology_fingerprint: preview.report.topology_fingerprint,
        read_status: ir.read_status,
        unresolved_observations: ir.uncertainties.length,
        refusals: {
          schemdraw: 'RENDER_UNSUPPORTED',
          circuitikz: 'RENDER_UNSUPPORTED',
          strict: 'SYMBOL_UNVERIFIED',
          spice: 'unconfirmed connectivity',
        },
      },
      null,
      2,
    ),
  );
}
