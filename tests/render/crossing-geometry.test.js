import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { exportSpice, topologyFingerprint, validateIRLifecycle } from '../../src/core/index.js';
import { renderSchematic } from '../../src/render/index.js';

// Report entries also disclose geometry, marks, evidence strength and human
// confirmation; the resolution mapping stays the contract asserted here.
const project = (crossings) => crossings.map(({ id, resolution }) => ({ id, resolution }));

// The archived fixture is a bare X crossing. Cloning it into the T touch a photo
// Reader can report keeps every lifecycle rule: w2 ends inside w1 and both wires
// carry the same net label (NET_B), so merging them cannot create a net conflict.
const load = () =>
  JSON.parse(
    readFileSync(
      new URL('../../spec/dsh-schematic-spec/examples/ambiguous-crossing.ir.json', import.meta.url),
      'utf8',
    ),
  );
// Colors are asserted literally so a palette drift in crossingSvg fails here.
const COLORS = { line: '#253447', accent: '#b45309' };

function tJunction(overrides = {}) {
  const ir = load();
  ir.observations.wires[1].points = [
    [310, 250],
    [310, 450],
  ];
  ir.observations.crossings[0] = {
    ...ir.observations.crossings[0],
    geometry: 'T',
    dot: 'absent',
    bridge: 'absent',
    endpoint_touches_other_wire: true,
    resolution: 'connected',
    reason: 'clear T-intersection with contacting endpoint',
    ...overrides,
  };
  ir.components[1].terminals['1'] = 'NET_B';
  ir.uncertainties = [];
  return ir;
}

function markSvg(svg, id) {
  const group = new RegExp(`<g aria-label="${id}: [^"]*">([\\s\\S]*?)</g>`).exec(svg);
  assert.ok(group, `crossing ${id} is drawn`);
  const body = group[1];
  return {
    label: /^<g aria-label="([^"]*)">/.exec(group[0])[1],
    body,
    lines: [
      ...body.matchAll(/<line x1="(-?[\d.]+)" y1="(-?[\d.]+)" x2="(-?[\d.]+)" y2="(-?[\d.]+)"/g),
    ].map(([, x1, y1, x2, y2]) => ({
      x1: Number(x1),
      y1: Number(y1),
      x2: Number(x2),
      y2: Number(y2),
    })),
    circles: [
      ...body.matchAll(/<circle cx="(-?[\d.]+)" cy="(-?[\d.]+)" r="(-?[\d.]+)"([^>]*)\/>/g),
    ].map(([, cx, cy, r, attributes]) => ({
      cx: Number(cx),
      cy: Number(cy),
      r: Number(r),
      attributes,
    })),
  };
}

// The arm count is the regression itself: a T leaves one arm, an X leaves two.
function armsOf(mark) {
  const horizontal = mark.lines.find(({ y1, y2 }) => y1 === y2);
  assert.ok(horizontal, 'the crossing carries a through line');
  assert.equal(horizontal.x2 - horizontal.x1, 90);
  const x = (horizontal.x1 + horizontal.x2) / 2;
  const y = horizontal.y1;
  const arms = mark.lines
    .filter((line) => line.x1 === line.x2)
    .map((line) => [line.y1 - y, line.y2 - y]);
  return { x, y, arms };
}

test('no backend chooses an arm count for contradictory geometry at the same site', () => {
  const ir = tJunction({ dot: 'present' });
  const [observedT] = ir.observations.crossings;
  ir.observations.crossings.push({ ...observedT, id: 'contrary-x', geometry: 'X' });
  delete ir.observations.crossings[1].endpoint_touches_other_wire;
  const before = structuredClone(ir);
  for (const backend of ['svg', 'circuitikz', 'schemdraw']) {
    assert.throws(
      () => renderSchematic(ir, { backend, preset: 'default' }),
      (error) => {
        assert.equal(error.code, 'IR_INVALID');
        assert.match(error.details.join('; '), /conflicting geometry at the same crossing site/u);
        return true;
      },
    );
  }
  assert.deepEqual(ir, before);
});

function renderWithoutMutation(ir, options) {
  const snapshot = structuredClone(ir);
  const fingerprint = topologyFingerprint(ir);
  const result = renderSchematic(ir, options);
  assert.deepEqual(ir, snapshot, 'rendering must not mutate the IR');
  assert.equal(topologyFingerprint(ir), fingerprint);
  assert.equal(result.report.topology_fingerprint, fingerprint);
  assert.equal(result.report.electrical_netlist_unchanged, true);
  return result;
}

test('a connected T touch draws one fixed-side arm and the junction dot without touching the IR', () => {
  const ir = tJunction();
  assert.equal(validateIRLifecycle(ir).valid, true);
  const result = renderWithoutMutation(ir, { backend: 'svg', preset: 'default' });
  const mark = markSvg(result.svg, 'x1');
  assert.equal(mark.label, 'x1: connected');
  const { x, y, arms } = armsOf(mark);
  assert.deepEqual(arms, [[0, 30]], 'a T has one fixed-side arm, not a both-side cross');
  assert.equal(x, 350);
  const [dot, ...extraDots] = mark.circles.filter(({ r }) => r === 5);
  assert.equal(dot?.cx, x);
  assert.equal(dot?.cy, y);
  assert.deepEqual(extraDots, []);
  assert.match(dot.attributes, new RegExp(`fill="${COLORS.line}"`));
  assert.match(mark.body, />junction_dot<\/text>/);
  assert.deepEqual(project(result.report.crossings), [{ id: 'x1', resolution: 'connected' }]);
  assert.deepEqual(result.report.unresolved_crossings, []);
  assert.doesNotMatch(result.svg, /UNRESOLVED CONNECTIVITY/);
  assert.ok(!result.warnings.some((warning) => warning.includes('UNRESOLVED')));
  assert.deepEqual(
    result.report.components.map(({ id, terminals }) => [id, terminals]),
    [
      ['R1', { 1: 'NET_A', 2: 'NET_B' }],
      ['R2', { 1: 'NET_B', 2: 'GND' }],
    ],
  );
});

test('a T distinguishes direct dot evidence from a clear touch with unreadable fill', () => {
  for (const [observation, strength] of [
    [{ dot: 'present', endpoint_touches_other_wire: false }, 'direct'],
    [{ dot: 'unknown', endpoint_touches_other_wire: true }, 'geometric'],
  ]) {
    const ir = tJunction(observation);
    const analysis = validateIRLifecycle(ir);
    assert.equal(analysis.crossings[0].resolution, 'connected');
    assert.equal(analysis.crossings[0].evidence_strength, strength);
    assert.deepEqual(
      analysis.topology.groups.map(({ wires }) => wires),
      [['w1', 'w2']],
    );
    const preview = renderWithoutMutation(ir, { backend: 'svg', preset: 'default' });
    assert.equal(markSvg(preview.svg, 'x1').circles.length, 1);
    assert.equal(ir.observations.crossings[0].dot, observation.dot);
  }
});

test('a connected X crossing keeps both through arms so the T fix stays geometry-specific', () => {
  const ir = load();
  ir.observations.crossings[0] = {
    ...ir.observations.crossings[0],
    dot: 'present',
    bridge: 'absent',
    resolution: 'connected',
    reason: 'visible junction dot',
  };
  ir.components[1].terminals['1'] = 'NET_B';
  ir.uncertainties = [];
  assert.equal(validateIRLifecycle(ir).valid, true);
  const result = renderWithoutMutation(ir, { backend: 'svg', preset: 'default' });
  const mark = markSvg(result.svg, 'x1');
  assert.equal(mark.label, 'x1: connected');
  const { x, y, arms } = armsOf(mark);
  assert.deepEqual(arms, [[-30, 30]]);
  const dot = mark.circles.find(({ r }) => r === 5);
  assert.equal(dot?.cx, x);
  assert.equal(dot?.cy, y);
  assert.match(mark.body, />junction_dot<\/text>/);
  assert.deepEqual(project(result.report.crossings), [{ id: 'x1', resolution: 'connected' }]);
});

test('offset T contacts on one through conductor keep separate observations and evidence', () => {
  const ir = tJunction();
  ir.observations.wires.push({
    id: 'w3',
    points: [
      [360, 250],
      [360, 110],
    ],
  });
  ir.observations.crossings.push({
    ...ir.observations.crossings[0],
    id: 'x2',
    wire_b: 'w3',
    xy: [360, 250],
  });
  const connected = validateIRLifecycle(ir);
  assert.equal(connected.valid, true);
  assert.deepEqual(
    connected.topology.groups.map(({ wires }) => wires),
    [['w1', 'w2', 'w3']],
  );
  const preview = renderWithoutMutation(ir, { backend: 'svg' });
  assert.deepEqual(project(preview.report.crossings), [
    { id: 'x1', resolution: 'connected' },
    { id: 'x2', resolution: 'connected' },
  ]);
  for (const id of ['x1', 'x2']) assert.deepEqual(armsOf(markSvg(preview.svg, id)).arms, [[0, 30]]);

  // Obscuring only the second contact must not transfer evidence from the first.
  const unresolved = structuredClone(ir);
  Object.assign(unresolved.observations.crossings[1], {
    endpoint_touches_other_wire: false,
    resolution: 'ambiguous',
    reason: 'The second endpoint is obscured.',
  });
  unresolved.uncertainties = [
    {
      target: 'observations.crossings.x2',
      question: 'Does this second branch touch the through conductor?',
    },
  ];
  const checked = validateIRLifecycle(unresolved);
  assert.equal(checked.valid, true);
  assert.deepEqual(
    checked.topology.groups.map(({ wires }) => wires),
    [['w1', 'w2'], ['w3']],
  );
  assert.deepEqual(checked.topology.ambiguous_crossings, ['x2']);
  assert.throws(() => exportSpice(unresolved), /unresolved crossings: x2/u);
  for (const backend of ['schemdraw', 'circuitikz'])
    assert.throws(() => renderSchematic(unresolved, { backend }), { code: 'RENDER_UNSUPPORTED' });
});

test('offset double T and dotted four-arm forms preserve the same declared electrical net', () => {
  // Equivalent circuit drawn as S00021-like and S00022-like observations.
  // Use distinct branches with their own physical terminal in the offset form.
  const offset = tJunction();
  offset.read_status = 'author-confirmed';
  offset.components.push({
    id: 'R3',
    type: 'passive.resistor',
    value: '2 kΩ',
    terminals: { 1: 'NET_B', 2: 'GND' },
  });
  for (const [i, value] of ['10k', '1k', '2k'].entries()) offset.components[i].spice_value = value;
  offset.observations.wires.push({
    id: 'w3',
    points: [
      [360, 110],
      [360, 250],
    ],
    pins: ['R3.1'],
  });
  offset.observations.crossings.push({
    ...offset.observations.crossings[0],
    id: 'x2',
    wire_b: 'w3',
    xy: [360, 250],
  });
  const dotted = structuredClone(offset);
  dotted.observations.wires.pop();
  dotted.observations.wires[1].points.unshift([310, 110]);
  dotted.observations.wires[1].pins.push('R3.1');
  dotted.observations.crossings.pop();
  const one = dotted.observations.crossings[0];
  delete one.endpoint_touches_other_wire;
  Object.assign(one, { geometry: 'X', dot: 'present', reason: 'visible junction dot' });

  const separate = validateIRLifecycle(offset);
  const combined = validateIRLifecycle(dotted);
  assert.deepEqual(
    separate.crossings.map(({ evidence_strength }) => evidence_strength),
    ['geometric', 'geometric'],
  );
  assert.deepEqual(
    combined.crossings.map(({ evidence_strength }) => evidence_strength),
    ['direct'],
  );
  assert.deepEqual(
    separate.topology.groups.map(({ wires }) => wires),
    [['w1', 'w2', 'w3']],
  );
  assert.deepEqual(
    combined.topology.groups.map(({ wires }) => wires),
    [['w1', 'w2']],
  );
  const deck = exportSpice(offset);
  assert.deepEqual(
    deck.split('\n').filter((line) => /^R[1-3] /u.test(line)),
    ['R1 NET_A NET_B 10k', 'R2 NET_B 0 1k', 'R3 NET_B 0 2k'],
  );
  assert.equal(exportSpice(dotted), deck, 'SPICE uses connectivity rather than graphical form');

  one.dot = 'absent';
  one.resolution = 'ambiguous';
  one.reason = 'no observed dot at this X';
  dotted.uncertainties = [
    { target: 'observations.crossings.x1', question: 'Is there a junction here?' },
  ];
  dotted.read_status = 'provisional';
  assert.throws(() => exportSpice(dotted), /unresolved crossings: x1/u);
});

test('indeterminate fill at an X does not become a bare crossing under a verified local convention', () => {
  const ir = load();
  Object.assign(ir.interpretation, {
    crossing_convention: 'plain_bridge',
    convention_verified: true,
  });
  // Same labels remove the net-conflict check as a fallback; only observation rules keep wires separate.
  ir.components[1].terminals['1'] = 'NET_B';
  const [crossing] = ir.observations.crossings;
  crossing.dot = 'unknown';
  crossing.reason = 'Ring versus filled dot is obscured';
  const analysis = validateIRLifecycle(ir);
  assert.equal(analysis.valid, true, analysis.errors?.join('; '));
  assert.equal(analysis.crossings[0].resolution, 'ambiguous');
  assert.deepEqual(
    analysis.topology.groups.map(({ wires }) => wires),
    [['w1'], ['w2']],
  );
  assert.throws(() => exportSpice(ir), /unresolved crossings/u);
  const svg = renderWithoutMutation(ir, { backend: 'svg' });
  const mark = markSvg(svg.svg, crossing.id);
  assert.match(mark.body, />\?<\/text>/u);
  assert.ok(!mark.circles.some(({ r }) => r === 5), 'no filled junction dot was invented');
  for (const backend of ['schemdraw', 'circuitikz'])
    assert.throws(() => renderSchematic(ir, { backend }), { code: 'RENDER_UNSUPPORTED' });

  // Control: when the dot is proven absent, the verified local rule applies to the bare X.
  const bare = structuredClone(ir);
  Object.assign(bare.observations.crossings[0], { dot: 'absent', resolution: 'connected' });
  bare.uncertainties = [];
  const connected = validateIRLifecycle(bare);
  assert.equal(connected.valid, true, connected.errors?.join('; '));
  assert.equal(connected.crossings[0].resolution, 'connected');
  assert.deepEqual(
    connected.topology.groups.map(({ wires }) => wires),
    [['w1', 'w2']],
  );
});

test('contradictory direct junction and bridge marks at a T require review', () => {
  const ir = tJunction({
    dot: 'present',
    bridge: 'present',
    resolution: 'ambiguous',
    reason: 'A junction dot and an overpass are both reported on this pair.',
  });
  ir.uncertainties = [{ target: 'observations.crossings.x1', question: 'Junction or overpass?' }];
  const analysis = validateIRLifecycle(ir);
  assert.equal(analysis.crossings[0].evidence_strength, 'conflict');
  assert.deepEqual(
    analysis.topology.groups.map(({ wires }) => wires),
    [['w1'], ['w2']],
  );
  assert.deepEqual(analysis.topology.ambiguous_crossings, ['x1']);
  assert.match(
    markSvg(renderWithoutMutation(ir, { backend: 'svg' }).svg, 'x1').body,
    />\?<\/text>/u,
  );
  for (const backend of ['schemdraw', 'circuitikz'])
    assert.throws(() => renderSchematic(ir, { backend }), { code: 'RENDER_UNSUPPORTED' });
  assert.throws(() => exportSpice(ir), /unresolved crossings: x1/u);

  // Retaining a determinate guess instead must not make the record valid.
  for (const resolution of ['connected', 'disconnected']) {
    const asserted = structuredClone(ir);
    asserted.observations.crossings[0].resolution = resolution;
    assert.throws(() => validateIRLifecycle(asserted), { code: 'IR_INVALID' });
  }
});

test('an unresolved T keeps its ? marker and still blocks mechanical source export', () => {
  const ir = tJunction({
    endpoint_touches_other_wire: false,
    resolution: 'ambiguous',
    reason: 'endpoint contact is obscured; connection unconfirmed',
  });
  ir.uncertainties = [
    {
      target: 'observations.crossings.x1',
      question: 'Does w2 end on w1?',
      alternatives: ['connected', 'disconnected'],
    },
  ];
  assert.equal(validateIRLifecycle(ir).valid, true);
  assert.equal(validateIRLifecycle(ir).crossings[0].resolution, 'ambiguous');
  const result = renderWithoutMutation(ir, { backend: 'svg' });
  const mark = markSvg(result.svg, 'x1');
  assert.equal(mark.label, 'x1: ambiguous');
  const { arms } = armsOf(mark);
  assert.deepEqual(arms, [[0, 30]], 'the observed geometry stays a T while the connection is open');
  const dashed = mark.circles.find(({ r }) => r === 15);
  assert.ok(dashed, 'the unresolved marker keeps its dashed halo');
  assert.match(dashed.attributes, new RegExp(`stroke="${COLORS.accent}"`));
  assert.match(dashed.attributes, /stroke-dasharray="3 3"/);
  assert.match(mark.body, />\?<\/text>/);
  assert.match(mark.body, />UNRESOLVED<\/text>/);
  assert.deepEqual(result.report.unresolved_crossings, ['x1']);
  assert.match(result.svg, /UNRESOLVED CONNECTIVITY/);
  assert.ok(result.warnings.some((warning) => warning.includes('UNRESOLVED')));
  for (const backend of ['schemdraw', 'circuitikz'])
    assert.throws(() => renderSchematic(ir, { backend }), {
      code: 'RENDER_UNSUPPORTED',
      message: /unresolved/,
    });
});

test('an unreadable bridge keeps a known T touch unresolved and blocks export', () => {
  const ir = tJunction({
    bridge: 'unknown',
    resolution: 'ambiguous',
    reason: 'The end touches the through line, but an apparent bridge cannot be resolved.',
  });
  ir.uncertainties = [
    {
      target: 'observations.crossings.x1',
      question: 'Does the mark show a bridge or an actual T junction?',
      alternatives: ['connected', 'disconnected'],
    },
  ];
  const analysis = validateIRLifecycle(ir);
  assert.equal(analysis.valid, true, analysis.errors?.join('; '));
  assert.equal(analysis.crossings[0].resolution, 'ambiguous');
  assert.equal(analysis.crossings[0].evidence_strength, 'insufficient');
  assert.deepEqual(
    analysis.topology.groups.map(({ wires }) => wires),
    [['w1'], ['w2']],
  );
  assert.equal(analysis.topology.safe_for_full_netlist, false);
  const preview = renderWithoutMutation(ir, { backend: 'svg' });
  const mark = markSvg(preview.svg, 'x1');
  assert.deepEqual(preview.report.unresolved_crossings, ['x1']);
  assert.equal(mark.label, 'x1: ambiguous');
  assert.deepEqual(armsOf(mark).arms, [[0, 30]]);
  assert.match(mark.body, />\?<\/text>/u);
  assert.doesNotMatch(mark.body, />junction_dot<\/text>/u);
  for (const backend of ['schemdraw', 'circuitikz'])
    assert.throws(() => renderSchematic(ir, { backend }), {
      code: 'RENDER_UNSUPPORTED',
      message: /unresolved/u,
    });
  assert.throws(() => exportSpice(ir), /unresolved crossings: x1/u);
});

test('an uncertain harness entry recorded as other does not join either wire', () => {
  const ir = tJunction({
    geometry: 'other',
    resolution: 'ambiguous',
    reason: 'Ink touches the harness entry mark, but a through conductor is not established.',
  });
  ir.uncertainties = [
    {
      target: 'observations.crossings.x1',
      question: 'Is this a T junction or only a harness entry mark?',
      alternatives: ['connected', 'disconnected'],
    },
  ];
  const analysis = validateIRLifecycle(ir);
  assert.equal(analysis.valid, true);
  assert.equal(analysis.crossings[0].evidence_strength, 'insufficient');
  assert.deepEqual(
    analysis.topology.groups.map(({ wires }) => wires),
    [['w1'], ['w2']],
  );
  assert.equal(analysis.topology.safe_for_full_netlist, false);
  const preview = renderWithoutMutation(ir, { backend: 'svg' });
  const mark = markSvg(preview.svg, 'x1');
  assert.equal(mark.label, 'x1: ambiguous');
  assert.match(mark.body, />\?<\/text>/);
  assert.match(mark.body, /UNRESOLVED: other/u);
  assert.deepEqual(mark.lines, [], 'unknown local geometry cannot justify X or T arms');
  assert.doesNotMatch(mark.body, /<path\b|>junction_dot<\/text>/u);
  assert.deepEqual(preview.report.unresolved_crossings, ['x1']);
  for (const backend of ['schemdraw', 'circuitikz'])
    assert.throws(() => renderSchematic(ir, { backend }), {
      code: 'RENDER_UNSUPPORTED',
      message: /unresolved/,
    });
  assert.throws(() => exportSpice(ir), /unresolved crossings: x1/);
});

test('render report discloses geometry, marks, evidence strength and confirmation', () => {
  const t = tJunction();
  const geometric = renderWithoutMutation(t, { backend: 'svg' }).report.crossings[0];
  assert.deepEqual(geometric, {
    id: 'x1',
    resolution: 'connected',
    geometry: 'T',
    dot: 'absent',
    bridge: 'absent',
    evidence_strength: 'geometric',
  });
  const collinear = structuredClone(t);
  Object.assign(collinear.observations.crossings[0], {
    geometry: 'collinear',
    dot: 'present',
    resolution: 'connected',
  });
  const undrawable = renderWithoutMutation(collinear, { backend: 'svg' });
  assert.equal(undrawable.report.crossings[0].geometry, 'collinear');
  assert.match(undrawable.svg, /GEOMETRY NOT DEPICTED: collinear/);
  const confirmed = structuredClone(collinear);
  Object.assign(confirmed.observations.crossings[0], {
    bridge: 'present',
    resolution: 'disconnected',
    user_confirmation: { kind: 'user-confirmation', note: '端头未接触' },
  });
  const reviewed = renderWithoutMutation(confirmed, { backend: 'svg' });
  assert.equal(reviewed.report.crossings[0].user_confirmed, true);
  assert.equal(reviewed.report.crossings[0].resolution, 'disconnected');
});

test('explicit non-X/T geometry keeps the declared state, not an invented crossing glyph', () => {
  for (const [geometry, marks, resolution] of [
    ['collinear', { dot: 'present', bridge: 'absent' }, 'connected'],
    ['other', { dot: 'absent', bridge: 'present' }, 'disconnected'],
  ]) {
    const ir = tJunction({ geometry, ...marks, resolution });
    const explicitX = structuredClone(ir);
    explicitX.observations.crossings[0].geometry = 'X';
    const before = structuredClone(ir);
    for (const backend of ['svg', 'circuitikz', 'schemdraw']) {
      const result = renderWithoutMutation(ir, { backend });
      const mark = markSvg(result.svg, 'x1');
      assert.equal(mark.label, `x1: ${resolution}`);
      assert.deepEqual(project(result.report.crossings), [{ id: 'x1', resolution }]);
      assert.deepEqual(result.report.unresolved_crossings, []);
      assert.deepEqual(mark.lines, []);
      assert.deepEqual(mark.circles, []);
      assert.doesNotMatch(mark.body, /<path\b|>\?<\/text>/u);
      assert.ok(mark.body.includes(`GEOMETRY NOT DEPICTED: ${geometry}`));
      assert.equal(result.source, renderSchematic(explicitX, { backend }).source);
    }
    assert.deepEqual(ir, before);
    for (const preset of ['gbt-strict', 'iec-standard']) {
      assert.throws(() => renderSchematic(ir, { backend: 'svg', preset }), {
        code: 'SYMBOL_UNVERIFIED',
      });
    }
  }
});

test('omitted geometry keeps the existing schematic legend fallback', () => {
  const ir = tJunction({ dot: 'present', bridge: 'absent' });
  delete ir.observations.crossings[0].geometry;
  const { svg } = renderWithoutMutation(ir, { backend: 'svg' });
  const mark = markSvg(svg, 'x1');
  assert.deepEqual(armsOf(mark).arms, [[-30, 30]]);
  assert.match(mark.body, />junction_dot<\/text>/u);
});

test('the legacy crossing display keeps the single T arm and its dot policy', () => {
  const ir = tJunction();
  ir.render_request = {
    preset: 'legacy-textbook',
    backend: 'auto',
    crossing_compatibility: 'plain_bridge',
  };
  assert.equal(validateIRLifecycle(ir).valid, true);
  const result = renderWithoutMutation(ir);
  const mark = markSvg(result.svg, 'x1');
  const { arms } = armsOf(mark);
  assert.deepEqual(arms, [[0, 30]]);
  assert.deepEqual(mark.circles, [], 'plain_cross keeps the no-dot T form');
  assert.match(mark.body, />plain_cross<\/text>/);
});

test('the X-only arc bridge is untouched in the legacy crossing display', () => {
  const ir = load();
  ir.observations.crossings[0] = {
    ...ir.observations.crossings[0],
    geometry: 'X',
    dot: 'absent',
    bridge: 'absent',
    resolution: 'disconnected',
  };
  ir.interpretation.crossing_convention = 'dot_plain';
  ir.interpretation.convention_verified = true;
  ir.uncertainties = [];
  ir.render_request = {
    preset: 'legacy-textbook',
    backend: 'auto',
    crossing_compatibility: 'dot_bridge',
  };
  assert.equal(validateIRLifecycle(ir).valid, true);
  const result = renderWithoutMutation(ir);
  const mark = markSvg(result.svg, 'x1');
  const { x, y, arms } = armsOf(mark);
  assert.deepEqual(arms, [], 'the bridge replaces the straight vertical arm');
  assert.ok(
    mark.body.includes(
      `<path d="M${x} ${y - 30} V${y - 10} Q${x + 20} ${y} ${x} ${y + 10} V${y + 30}"/>`,
    ),
    mark.body,
  );
  assert.match(mark.body, />jump_bridge<\/text>/);
  assert.deepEqual(mark.circles, []);
});

test('a T that only a bridge can explain still fails closed instead of drawing a cross', () => {
  const ir = tJunction({ bridge: 'present', resolution: 'disconnected' });
  // Bridge observation wins over the endpoint touch, so no drawing can be honest:
  // a disconnected T needs a visible gap or re-route, which the preview does not invent.
  assert.equal(validateIRLifecycle(ir).valid, true);
  const snapshot = structuredClone(ir);
  for (const backend of ['svg', 'circuitikz', 'schemdraw']) {
    assert.throws(() => renderSchematic(ir, { backend }), {
      code: 'RENDER_UNSUPPORTED',
      message: /a disconnection at a T touch needs a visible gap or re-route; unsupported/,
    });
  }
  for (const preset of ['gbt-strict', 'iec-standard']) {
    assert.throws(() => renderSchematic(ir, { preset }), { code: 'SYMBOL_UNVERIFIED' });
  }
  assert.deepEqual(ir, snapshot, 'a rejected render must not mutate the IR');
});
