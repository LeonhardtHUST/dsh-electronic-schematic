import test from 'node:test';
import assert from 'node:assert/strict';
import { readSpec } from '../../src/core/data.js';
import {
  IR_VERSION,
  inspectIRVersion,
  validateIRLifecycle,
  migrateIR,
  canonicalIR,
  hashIR,
  topologyFingerprint,
  createIRRevision,
  applyCrossingConfirmation,
  applyRenderRevision,
  validateIRRevision,
} from '../../src/core/index.js';
const load = (name = 'rc-verified') => JSON.parse(readSpec(`examples/${name}.ir.json`));
const code = (expected) => (error) => error.code === expected;

test('v1 identity migration is lossless, detached and immutable', () => {
  for (const name of ['rc-verified', 'ambiguous-crossing']) {
    const ir = load(name),
      before = structuredClone(ir),
      result = migrateIR(ir);
    assert.equal(inspectIRVersion(ir), IR_VERSION);
    assert.equal(result.migrated, false);
    assert.deepEqual(result.ir, before);
    assert.notEqual(result.ir, ir);
    assert.ok(Object.isFrozen(result.ir.components));
    assert.deepEqual(ir, before);
  }
});
test('unknown source and target versions are rejected without guessing', () => {
  for (const version of [undefined, 'schematic-ir/0.4', 'schematic-ir/2.0', '1.0']) {
    assert.throws(
      () => migrateIR({ ...load(), ir_version: version }),
      (error) => error.code === 'IR_VERSION_UNSUPPORTED' || /JSON/.test(error.message),
    );
  }
  assert.throws(
    () => migrateIR(load(), { targetVersion: 'schematic-ir/2.0' }),
    code('IR_VERSION_UNSUPPORTED'),
  );
});
test('canonical hashing sorts object keys but does not rewrite source data', () => {
  const ir = load(),
    reordered = Object.fromEntries(Object.entries(ir).reverse());
  assert.equal(canonicalIR(ir), canonicalIR(reordered));
  assert.match(hashIR(ir), /^[a-f0-9]{64}$/);
  assert.equal(hashIR(ir), hashIR(reordered));
});
test('lifecycle rejects invalid references, duplicate ids and unsafe JSON', () => {
  const wrongNet = load();
  wrongNet.components[0].terminals['1'] = 'MISSING';
  assert.throws(() => createIRRevision(wrongNet), code('IR_INVALID'));
  const duplicate = load();
  duplicate.components.push(structuredClone(duplicate.components[0]));
  assert.throws(() => migrateIR(duplicate), code('IR_INVALID'));
  const unsafe = JSON.parse('{"__proto__":{"polluted":true}}');
  assert.throws(() => canonicalIR(unsafe), /unsafe/);
  assert.equal({}.polluted, undefined);
});
test('an uncertainty cannot repeat a crossing observation field', () => {
  const input = load('ambiguous-crossing');
  for (const field of [
    'wire_a',
    'xy',
    'resolution',
    'geometry',
    'dot',
    'bridge',
    'evidence_strength',
    'reason',
  ]) {
    const changed = structuredClone(input);
    changed.uncertainties[0][field] = null;
    assert.throws(() => validateIRLifecycle(changed), { code: 'IR_INVALID' }, field);
  }
  // The status written by a human confirmation is not an observation field.
  const confirmed = structuredClone(input);
  confirmed.uncertainties[0].resolution_status = 'unresolved';
  assert.doesNotThrow(() => validateIRLifecycle(confirmed));
});

test('ambiguous crossing requires an explicitly linked uncertainty', () => {
  const ir = load('ambiguous-crossing');
  assert.equal(validateIRLifecycle(ir).valid, true);
  ir.uncertainties = [];
  assert.throws(() => migrateIR(ir), code('IR_UNCERTAINTY_MISSING'));
});
function crossingAliasFixture() {
  const ir = load('ambiguous-crossing');
  ir.observations.crossings.push({
    ...ir.observations.crossings[0],
    id: 'crossings.x1',
    xy: [320, 250],
  });
  return ir;
}

test('one alias collision or a closed question cannot satisfy an unresolved crossing', () => {
  const alias = crossingAliasFixture();
  alias.uncertainties = [{ target: 'crossings.x1', question: 'Which point?' }];
  assert.throws(() => validateIRLifecycle(alias), code('IR_UNCERTAINTY_MISSING'));

  const closed = load('ambiguous-crossing');
  for (const status of ['connected', 'disconnected', 'unknown']) {
    closed.uncertainties[0].resolution_status = status;
    assert.throws(() => validateIRLifecycle(closed), code('IR_UNCERTAINTY_MISSING'));
  }
  closed.uncertainties[0].resolution_status = 'unresolved';
  assert.equal(validateIRLifecycle(closed).valid, true);
});

test('revision history links are checked, not just counted', () => {
  const input = load('ambiguous-crossing');
  input.components.find((component) => component.id === 'R2').terminals['1'] = 'NET_B';
  const start = createIRRevision(input);
  const confirmation = (state) => ({
    expectedRevision: state.revision,
    expectedHash: state.hash,
    crossingId: 'x1',
    resolution: 'disconnected',
    evidence: { kind: 'user-confirmation', note: '确认' },
    note: '确认',
  });
  const first = applyCrossingConfirmation(start, confirmation(start));
  const second = applyCrossingConfirmation(first, confirmation(first));
  assert.equal(validateIRRevision(second), second);
  const broken = {
    ...second,
    history: [second.history[0], { ...second.history[1], previousHash: '0'.repeat(64) }],
  };
  assert.throws(() => validateIRRevision(broken), { code: 'IR_REVISION_INVALID' });
  const reordered = { ...second, history: [second.history[1], second.history[0]] };
  assert.throws(() => validateIRRevision(reordered), { code: 'IR_REVISION_INVALID' });
  const truncated = { ...second, history: [second.history[0]] };
  assert.throws(() => validateIRRevision(truncated), { code: 'IR_REVISION_INVALID' });
  const tailMismatch = {
    ...second,
    history: [second.history[0], { ...second.history[1], hash: 'f'.repeat(64) }],
  };
  assert.throws(() => validateIRRevision(tailMismatch), { code: 'IR_REVISION_INVALID' });
  // Confirmation itself refuses a broken chain instead of extending it.
  assert.throws(() => applyCrossingConfirmation(broken, confirmation(second)), {
    code: 'IR_REVISION_INVALID',
  });
});

test('confirmation updates only questions with one owner even when another observation shares an alias', () => {
  const input = crossingAliasFixture();
  input.uncertainties.push(
    { target: 'observations.crossings.crossings.x1', question: 'Second point?' },
    { target: 'crossings.x1', question: 'Alias must not be resolved by either point.' },
  );
  const state = createIRRevision(input);
  const next = applyCrossingConfirmation(state, {
    expectedRevision: state.revision,
    expectedHash: state.hash,
    crossingId: 'x1',
    resolution: 'disconnected',
    evidence: { kind: 'user-confirmation', note: 'Confirmed upper crossover only.' },
    note: 'Keep the other evidence unchanged.',
  });
  assert.deepEqual(
    next.ir.uncertainties.map(({ resolution_status }) => resolution_status),
    ['disconnected', undefined, undefined],
  );
  assert.deepEqual(validateIRLifecycle(next.ir).topology.ambiguous_crossings, ['crossings.x1']);
  assert.deepEqual(next.ir.observations.crossings[1], input.observations.crossings[1]);
  assert.deepEqual(state.ir, input);
});

test('topology fingerprint ignores output, geometry, presentation and ordering', () => {
  const original = load('ambiguous-crossing'),
    changed = structuredClone(original);
  changed.components.reverse();
  changed.observations.wires.reverse();
  changed.render_request = { preset: 'ieee-classic', backend: 'schemdraw' };
  changed.layout = { width: 999 };
  changed.observations.crossings[0].xy = [1, 2];
  changed.observations.wires[0].points = [[9, 9]];
  changed.components[0].symbol_origin = { candidate_families: ['unknown'] };
  assert.equal(topologyFingerprint(original), topologyFingerprint(changed));
  assert.notEqual(hashIR(original), hashIR(changed));
});
test('topology fingerprint retains net identities, physical power and VREF roles', () => {
  const original = load();
  for (const edit of [
    (ir) => {
      ir.components[0].terminals['1'] = 'GND';
    },
    (ir) => {
      ir.components[0].power_terminals = { VCC: 'VIN' };
    },
    (ir) => {
      ir.components[0].terminal_roles = { 1: 'reference' };
    },
    (ir) => {
      ir.nets.GND.ground_role = 'chassis';
    },
  ]) {
    const changed = load();
    edit(changed);
    assert.notEqual(topologyFingerprint(original), topologyFingerprint(changed));
  }
  const image = load('ambiguous-crossing'),
    scoped = structuredClone(image);
  scoped.observations.wires[0].label_scope = 'another-sheet';
  assert.notEqual(topologyFingerprint(image), topologyFingerprint(scoped));
});
test('user crossing confirmation preserves original evidence and records an auditable resolution', () => {
  const input = load('ambiguous-crossing');
  // This fixture is intentionally conflict-heavy. For a positive user-confirmation
  // path, align the second observed pin to the first wire's semantic net first.
  input.components.find((component) => component.id === 'R2').terminals['1'] = 'NET_B';
  const state = createIRRevision(input);
  const next = applyCrossingConfirmation(state, {
    expectedRevision: 0,
    expectedHash: state.hash,
    crossingId: 'x1',
    resolution: 'connected',
    evidence: { kind: 'user-confirmation', note: '用户查看原图后确认圆点连接', actor: 'user' },
    note: '确认交叉点连接',
  });
  assert.equal(next.revision, 1);
  assert.equal(next.ir.observations.crossings[0].dot, 'absent');
  assert.equal(next.ir.observations.crossings[0].resolution, 'connected');
  assert.equal(next.ir.observations.crossings[0].user_confirmation.kind, 'user-confirmation');
  assert.equal(next.ir.uncertainties[0].resolution_status, 'connected');
  assert.equal(next.history[0].action, 'crossing-confirmation');
});

test('crossing confirmation requires fresh revision and user evidence', () => {
  const state = createIRRevision(load('ambiguous-crossing'));
  const base = {
    expectedRevision: 0,
    expectedHash: state.hash,
    crossingId: 'x1',
    resolution: 'connected',
    note: '确认',
  };
  assert.throws(() => applyCrossingConfirmation(state, base), code('IR_EVIDENCE_REQUIRED'));
  assert.throws(
    () =>
      applyCrossingConfirmation(state, {
        ...base,
        evidence: { kind: 'user-confirmation', note: '确认' },
        crossingId: 'x9',
      }),
    code('IR_PATCH_INVALID'),
  );
  assert.throws(
    () =>
      applyCrossingConfirmation(state, {
        ...base,
        evidence: { kind: 'user-confirmation', note: '确认' },
        expectedRevision: 2,
      }),
    code('IR_REVISION_CONFLICT'),
  );
});

test('render revisions preserve topology, observations and verification status', () => {
  const input = load(),
    state = createIRRevision(input);
  const next = applyRenderRevision(state, {
    expectedRevision: 0,
    expectedHash: state.hash,
    renderRequest: { preset: 'ieee-classic', backend: 'schemdraw' },
    note: '选择另一绘图样式',
  });
  assert.equal(next.revision, 1);
  assert.equal(next.history[0].previousHash, state.hash);
  assert.equal(next.history[0].hash, next.hash);
  assert.equal(next.ir.read_status, input.read_status);
  assert.deepEqual(next.ir.observations, input.observations);
  assert.equal(topologyFingerprint(next.ir), topologyFingerprint(state.ir));
  assert.equal(state.revision, 0);
  assert.deepEqual(input, load());
  assert.ok(Object.isFrozen(next.history[0]));
});
test('stale or tampered state cannot be overwritten', () => {
  const state = createIRRevision(load());
  const request = {
    expectedRevision: 0,
    expectedHash: state.hash,
    renderRequest: { preset: 'custom' },
    note: '调整样式',
  };
  assert.throws(
    () => applyRenderRevision(state, { ...request, expectedRevision: 1 }),
    code('IR_REVISION_CONFLICT'),
  );
  assert.throws(
    () => applyRenderRevision(state, { ...request, expectedHash: '0'.repeat(64) }),
    code('IR_REVISION_CONFLICT'),
  );
  const tampered = structuredClone(state);
  tampered.ir.document_id = 'tampered';
  assert.throws(() => applyRenderRevision(tampered, request), code('IR_HASH_MISMATCH'));
});
test('revision patches cannot change observations, status or electrical data', () => {
  const state = createIRRevision(load());
  const base = { expectedRevision: 0, expectedHash: state.hash, note: '修改请求' };
  for (const patch of [
    {},
    { read_status: 'verified' },
    { observations: {} },
    { preset: 'unknown' },
  ])
    assert.throws(
      () => applyRenderRevision(state, { ...base, renderRequest: patch }),
      code('IR_PATCH_UNSUPPORTED'),
    );
  assert.throws(
    () => applyRenderRevision(state, { ...base, ir: load(), renderRequest: { preset: 'custom' } }),
    code('IR_PATCH_UNSUPPORTED'),
  );
  assert.throws(
    () => applyRenderRevision(state, { ...base, renderRequest: { backend: 'shell' } }),
    code('IR_INVALID'),
  );
  assert.throws(
    () =>
      applyRenderRevision(state, {
        ...base,
        renderRequest: { crossing_compatibility: 'plain_bridge' },
      }),
    code('IR_PATCH_UNSUPPORTED'),
  );
});
