import test from 'node:test';
import assert from 'node:assert/strict';
import { readSpec } from '../../src/core/data.js';
import {
  analyzeIR,
  applyCrossingConfirmation,
  createIRRevision,
  exportSpice,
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
    assert.equal(report.topology.safe_for_full_netlist, false);
    assert.deepEqual(
      report.topology.groups.map(({ wires }) => wires),
      groups,
    );
    assert.equal(crossing.resolution, declared);
  });
}

function assertionOnlyCrossing(kind, resolution) {
  const ir = load();
  ir.source = { kind };
  ir.read_status = 'author-confirmed';
  ir.components[1].terminals['1'] = 'NET_B';
  ir.observations.crossings = [
    {
      id: 'x1',
      wire_a: 'w1',
      wire_b: 'w2',
      xy: [310, 250],
      resolution,
      evidence_strength: 'direct',
    },
  ];
  ir.uncertainties = [];
  return ir;
}

test('explicit image sources and preserved Reader provenance cannot promote a bare crossing claim', () => {
  for (const kind of ['photo', 'scan', 'screenshot', 'generated']) {
    for (const resolution of ['connected', 'disconnected']) {
      const ir = assertionOnlyCrossing(kind, resolution);
      if (kind === 'generated') ir.provenance = { reader: { mode: 'native-spawn' } };
      const snapshot = structuredClone(ir);
      const report = analyzeIR(ir);
      assert.equal(report.valid, false, `${kind} ${resolution}`);
      assert.match(report.errors.join('; '), /local observation evidence/u);
      assert.equal(report.crossings[0].resolution, 'ambiguous');
      assert.equal(report.crossings[0].evidence_strength, 'insufficient');
      assert.deepEqual(report.topology.ambiguous_crossings, ['x1']);
      assert.deepEqual(
        report.topology.groups.map(({ wires }) => wires),
        [['w1'], ['w2']],
      );
      assert.equal(report.topology.safe_for_full_netlist, false);
      assert.throws(() => validateIRLifecycle(ir), { code: 'IR_INVALID' });
      assert.throws(() => exportSpice(ir), /unresolved crossings: x1/u);
      assert.deepEqual(ir, snapshot);
    }
  }
});

test('structured topology declarations do not require picture observations', () => {
  for (const kind of ['generated', 'text', 'vector']) {
    const ir = assertionOnlyCrossing(kind, 'connected');
    ir.read_status = 'born-digital';
    const report = validateIRLifecycle(ir);
    assert.equal(report.crossings[0].resolution, 'connected', kind);
    assert.equal(report.topology.safe_for_full_netlist, true, kind);
    assert.deepEqual(
      report.topology.groups.map(({ wires }) => wires),
      [['w1', 'w2']],
    );
  }
});

test('resolved crossing without a mark conflict still blocks readiness on conflicting terminal nets', () => {
  const ir = assertionOnlyCrossing('generated', 'connected');
  ir.components[1].terminals['1'] = 'NET_C';
  const report = analyzeIR(ir);
  assert.equal(report.valid, false);
  assert.deepEqual(report.errors, ['semantic nets conflict in w1, w2: NET_B, NET_C']);
  assert.deepEqual(report.topology.ambiguous_crossings, []);
  assert.equal(report.topology.safe_for_full_netlist, false);
  assert.throws(() => exportSpice(ir), /semantic nets conflict/u);
});

test('an image crossing without geometry cannot merge traces by a verified convention alone', () => {
  const ir = assertionOnlyCrossing('photo', 'connected');
  ir.interpretation.crossing_convention = 'plain_bridge';
  ir.interpretation.convention_verified = true;
  const crossing = ir.observations.crossings[0];
  delete crossing.evidence_strength;
  Object.assign(crossing, { dot: 'absent', bridge: 'absent' });
  const before = structuredClone(ir);
  const report = analyzeIR(ir);
  assert.equal(report.valid, false);
  assert.deepEqual(report.errors, [
    'crossing x1: declared connected conflicts with evidence (ambiguous)',
  ]);
  assert.deepEqual(
    report.topology.groups.map(({ wires }) => wires),
    [['w1'], ['w2']],
  );
  assert.equal(report.topology.safe_for_full_netlist, false);
  assert.throws(() => exportSpice(ir), /unresolved crossings: x1/u);
  assert.deepEqual(ir, before);

  crossing.geometry = 'X';
  const checked = validateIRLifecycle(ir);
  assert.deepEqual(
    checked.topology.groups.map(({ wires }) => wires),
    [['w1', 'w2']],
  );
  assert.equal(checked.crossings[0].evidence_strength, 'convention');
});

test('image crossing with no readable marks remains eligible for explicit user confirmation', () => {
  const ir = assertionOnlyCrossing('photo', 'ambiguous');
  delete ir.observations.crossings[0].evidence_strength;
  ir.read_status = 'provisional';
  ir.uncertainties = [{ target: 'x1', question: 'Did the two wires meet in the original photo?' }];
  const revision = createIRRevision(ir);
  const next = applyCrossingConfirmation(revision, {
    expectedRevision: revision.revision,
    expectedHash: revision.hash,
    crossingId: 'x1',
    resolution: 'connected',
    evidence: { kind: 'user-confirmation', note: 'Checked a clearer original' },
    note: 'Confirmed connection',
  });
  const report = validateIRLifecycle(next.ir);
  assert.deepEqual(
    report.topology.groups.map(({ wires }) => wires),
    [['w1', 'w2']],
  );
  assert.equal(next.ir.read_status, 'provisional');
  assert.equal(next.ir.uncertainties[0].resolution_status, 'connected');
  assert.equal(revision.ir.observations.crossings[0].resolution, 'ambiguous');
});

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
