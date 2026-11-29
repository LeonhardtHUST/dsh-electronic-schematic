import test from 'node:test';
import assert from 'node:assert/strict';
import { readSpec } from '../../src/core/data.js';
import {
  analyzeIR,
  applyCrossingConfirmation,
  createIRRevision,
  validateIRLifecycle,
} from '../../src/core/index.js';

const load = () => JSON.parse(readSpec('examples/ambiguous-crossing.ir.json'));

for (const { mark, declared, normalized, groups, pinErrors } of [
  {
    mark: 'dot',
    declared: 'disconnected',
    normalized: 'connected',
    groups: [['w1', 'w2']],
    pinErrors: ['semantic nets conflict in w1, w2: NET_B, NET_C'],
  },
  {
    mark: 'bridge',
    declared: 'connected',
    normalized: 'disconnected',
    groups: [['w1'], ['w2']],
    pinErrors: [],
  },
]) {
  test(`analyzeIR checks pin conflicts on groups normalized by a visible ${mark}`, () => {
    const ir = load();
    const [crossing] = ir.observations.crossings;
    crossing[mark] = 'present';
    crossing.resolution = declared;

    const report = analyzeIR(ir);
    assert.equal(report.valid, false);
    assert.deepEqual(report.errors, [
      `crossing x1: declared ${declared} conflicts with evidence (${normalized})`,
      ...pinErrors,
    ]);
    assert.equal(report.crossings[0].resolution, normalized);
    assert.deepEqual(
      report.topology.groups.map(({ wires }) => wires),
      groups,
    );
    assert.equal(crossing.resolution, declared);
  });
}

test('explicit user confirmation resolves a bare X without discarding its evidence', () => {
  const state = createIRRevision(load());
  const next = applyCrossingConfirmation(state, {
    expectedRevision: state.revision,
    expectedHash: state.hash,
    crossingId: 'x1',
    resolution: 'disconnected',
    evidence: { kind: 'user-confirmation', actor: 'user', note: 'Checked the original image' },
    note: 'Confirmed no connection',
  });

  const report = validateIRLifecycle(next.ir);
  const [crossing] = report.crossings;
  assert.deepEqual(report.errors, []);
  assert.deepEqual(report.topology.ambiguous_crossings, []);
  assert.deepEqual(
    report.topology.groups.map(({ wires }) => wires),
    [['w1'], ['w2']],
  );
  assert.equal(crossing.resolution, 'disconnected');
  assert.equal(crossing.dot, 'absent');
  assert.equal(crossing.user_confirmation.kind, 'user-confirmation');
});

test('lifecycle accepts exact uncertainty target spellings and reports the first sorted miss', () => {
  const ir = load();
  const [crossing] = ir.observations.crossings;
  const [uncertainty] = ir.uncertainties;
  ir.observations.crossings = ['x3', 'x2', 'x1'].map((id) => ({ ...crossing, id }));
  ir.uncertainties = ['observations.crossings.x3', 'crossings.x2', 'x1'].map((target) => ({
    ...uncertainty,
    target,
  }));

  assert.deepEqual(validateIRLifecycle(ir).topology.ambiguous_crossings, ['x1', 'x2', 'x3']);

  ir.uncertainties = ['unrelated.crossings.x2', 'crossings.x3.extra', 'x1'].map((target) => ({
    ...uncertainty,
    target,
  }));
  assert.throws(() => validateIRLifecycle(ir), {
    code: 'IR_UNCERTAINTY_MISSING',
    message: 'Ambiguous crossing x2 requires a linked uncertainty',
  });
});
