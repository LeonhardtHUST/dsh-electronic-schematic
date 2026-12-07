import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { LOGIC_STYLES } from '../../src/core/logic-styles.js';
import { createOperations } from '../../src/host/operations.js';
import { createFakeRunnerClient } from './runner-fixtures.js';

const fixture = () => {
  const ir = JSON.parse(
    readFileSync(new URL('../fixtures/mixed-gates.ir.json', import.meta.url), 'utf8'),
  );
  ir.components.push({ ...structuredClone(ir.components[0]), id: 'U3', type: 'logic.and' });
  return ir;
};
const run = (ir, options, action = 'render') =>
  createOperations({ ctx: {}, readConfig: () => ({}), active: new Set() }).operate(
    { action, ir, options },
    { agent: { id: 'test-agent' } },
  );
const preferences = {
  category_overrides: { logic_basic: LOGIC_STYLES.gbt },
  component_overrides: { 'logic_basic.and': LOGIC_STYLES.ieee },
};

test('AND/OR instance override outranks type and category without editing any IR or sibling', async () => {
  const ir = fixture();
  const unchanged = structuredClone(ir);
  const base = await run(ir, { ...preferences, backend: 'svg' });
  const picked = await run(ir, {
    ...preferences,
    backend: 'svg',
    symbol_instance_overrides: { U3: LOGIC_STYLES.iec },
  });
  assert.equal(base.ok, true, base.error?.message);
  assert.equal(picked.ok, true, picked.error?.message);
  const rows = picked.data.report.components;
  assert.deepEqual(
    rows.map((row) => [
      row.id,
      row.symbol_origin.system,
      row.logic_shape ?? null,
      row.symbol_override_scope ?? null,
    ]),
    [
      ['U1', 'IEEE', 'distinctive-shape', null],
      ['U2', 'GB/T', 'rectangular', null],
      ['R1', 'GB/T', null, null],
      ['U3', 'IEC', 'rectangular', 'instance'],
    ],
  );
  assert.match(picked.data.svg, /data-component="U3"[^>]*data-logic-shape="rectangular"/);
  assert.deepEqual(
    rows.map(({ terminals }) => terminals),
    base.data.report.components.map(({ terminals }) => terminals),
  );
  assert.equal(picked.data.report.topology_fingerprint, base.data.report.topology_fingerprint);
  assert.deepEqual(ir, unchanged);
  const reset = await run(ir, { ...preferences, backend: 'svg', symbol_instance_overrides: {} });
  assert.equal(reset.data.svg, base.data.svg);
});

test('CircuiTikZ source uses the exact instance style; Schemdraw refuses missing rectangular glyphs', async () => {
  const ir = fixture();
  const symbol_instance_overrides = { U1: LOGIC_STYLES.iec };
  const result = await run(ir, { backend: 'circuitikz', symbol_instance_overrides });
  assert.equal(result.ok, true, result.error?.message);
  assert.match(result.data.source, /shape=european and port,number inputs=2\] \(gate_0\)/);
  assert.match(result.data.source, /shape=ieeestd and port,number inputs=2\] \(gate_3\)/);
  assert.equal(result.data.report.source_execution, 'not-executed');
  const unsupported = await run(ir, { backend: 'schemdraw', symbol_instance_overrides });
  assert.equal(unsupported.ok, false);
  assert.equal(unsupported.error.code, 'RENDER_UNSUPPORTED');
  const strict = await run(ir, { backend: 'svg', preset: 'gbt-strict', symbol_instance_overrides });
  assert.equal(strict.error.code, 'SYMBOL_UNVERIFIED');
});

test('external execution requires a grant bound to the exact per-instance source, not its prior shape', async () => {
  const ir = fixture();
  const backend = 'circuitikz';
  const options = { backend, symbol_instance_overrides: { U1: LOGIC_STYLES.iec } };
  const runnerCalls = [];
  const { client } = createFakeRunnerClient();
  const operations = createOperations({
    ctx: {},
    readConfig: () => ({ allowBackendExecution: true }),
    active: new Set(),
    runnerClient: client,
    renderRunner: async (payload) => {
      runnerCalls.push(payload);
      return {
        format: 'svg',
        artifact: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
        version: 'fixture-runner/1.0',
      };
    },
  });
  const env = { agent: { id: 'test-agent' } };
  const previews = [];
  for (const variant of [{ backend }, options]) {
    const preview = await operations.operate({ action: 'render', ir, options: variant }, env);
    assert.equal(preview.ok, true, preview.error?.message);
    previews.push(preview);
  }
  assert.notEqual(sha256(previews[0].data.source), sha256(previews[1].data.source));
  assert.equal(
    previews[0].data.report.topology_fingerprint,
    previews[1].data.report.topology_fingerprint,
  );

  // A grant issued for the base source must not authorize the per-instance source.
  const confirmed = await operations.operate(
    { action: 'confirm_execution', ir, options: { backend } },
    env,
  );
  assert.equal(confirmed.ok, true, confirmed.error?.message);
  assert.equal(confirmed.data.grant.source_sha256, sha256(previews[0].data.source));
  const denied = await operations.operate(
    { action: 'render_execute', ir, options: { ...options, grant: confirmed.data.grant } },
    env,
  );
  assert.equal(denied.ok, false);
  assert.equal(denied.error.code, 'RENDER_SOURCE_MISMATCH');
  assert.deepEqual(runnerCalls, []);

  // The matching grant executes exactly the per-instance source.
  const matching = await operations.operate({ action: 'confirm_execution', ir, options }, env);
  assert.equal(matching.ok, true, matching.error?.message);
  const executed = await operations.operate(
    { action: 'render_execute', ir, options: { ...options, grant: matching.data.grant } },
    env,
  );
  assert.equal(executed.ok, true, executed.error?.message);
  assert.equal(runnerCalls.length, 1);
  assert.equal(runnerCalls[0].source, previews[1].data.source);
  assert.equal(executed.data.source_sha256, matching.data.grant.source_sha256);
});

function sha256(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

for (const [label, symbol_instance_overrides] of [
  ['unknown reference', { U9: LOGIC_STYLES.iec }],
  ['case-mismatched reference', { u1: LOGIC_STYLES.iec }],
  ['non-AND/OR reference', { R1: LOGIC_STYLES.iec }],
  ['category in place of reference', { logic_basic: LOGIC_STYLES.iec }],
  ['partial triple', { U1: { system: 'IEC', style: 'rectangular' } }],
  ['unsupported style', { U1: { ...LOGIC_STYLES.iec, style: 'arbitrary' } }],
  ['audit claim', { U1: { ...LOGIC_STYLES.iec, audit: 'verified' } }],
  ['non-map', []],
]) {
  test(`instance override rejects ${label}`, async () => {
    const denied = await run(fixture(), { backend: 'svg', symbol_instance_overrides });
    assert.equal(denied.ok, false);
    assert.equal(denied.error.code, 'RENDER_INSTANCE_OVERRIDE_INVALID');
    assert.equal(Object.hasOwn(denied, 'data'), false);
  });
}
