import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { exportSpice, topologyFingerprint, validateIRLifecycle } from '../../src/core/index.js';
import { renderSchematic } from '../../src/render/index.js';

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
  assert.deepEqual(result.report.crossings, [{ id: 'x1', resolution: 'connected' }]);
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
  assert.deepEqual(result.report.crossings, [{ id: 'x1', resolution: 'connected' }]);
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
  assert.doesNotMatch(mark.body, />junction_dot<\/text>/);
  assert.deepEqual(preview.report.unresolved_crossings, ['x1']);
  for (const backend of ['schemdraw', 'circuitikz'])
    assert.throws(() => renderSchematic(ir, { backend }), {
      code: 'RENDER_UNSUPPORTED',
      message: /unresolved/,
    });
  assert.throws(() => exportSpice(ir), /unresolved crossings: x1/);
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
