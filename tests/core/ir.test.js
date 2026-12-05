import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  validateIR,
  analyzeIR,
  resolveCrossing,
  inferConvention,
  extractTopology,
  validateTerminalNets,
  exportSpice,
  UnionFind,
} from '../../src/core/index.js';
const load = (name) =>
  JSON.parse(
    readFileSync(
      new URL(`../../spec/dsh-schematic-spec/examples/${name}.ir.json`, import.meta.url),
      'utf8',
    ),
  );
const rc = () => load('rc-verified');
const ambiguous = () => load('ambiguous-crossing');
const x = (extra = {}) => ({
  id: 'x1',
  wire_a: 'w1',
  wire_b: 'w2',
  geometry: 'X',
  dot: 'absent',
  bridge: 'absent',
  ...extra,
});

for (const [event, options, expected] of [
  [x({ dot: 'present' }), {}, 'connected'],
  [x({ bridge: 'present' }), {}, 'disconnected'],
  [x(), {}, 'ambiguous'],
  [x(), { convention: 'dot_plain', convention_verified: true }, 'disconnected'],
  [x(), { convention: 'dot_bridge', convention_verified: true }, 'ambiguous'],
  [x(), { convention: 'plain_bridge', convention_verified: true }, 'connected'],
  [x(), { convention: 'plain_bridge', convention_verified: false }, 'ambiguous'],
  [x({ dot: 'present', bridge: 'present' }), {}, 'ambiguous'],
  [x({ geometry: 'T', endpoint_touches_other_wire: true }), {}, 'connected'],
  [x({ geometry: 'T', endpoint_touches_other_wire: true, dot: 'unknown' }), {}, 'connected'],
  [x({ geometry: 'T', endpoint_touches_other_wire: true, bridge: 'unknown' }), {}, 'ambiguous'],
  [x({ geometry: 'T', endpoint_touches_other_wire: false, bridge: 'present' }), {}, 'disconnected'],

  [x({ geometry: 'T' }), {}, 'ambiguous'],
  [x({ geometry: 'collinear' }), {}, 'ambiguous'],
  [x({ dot: 'unknown' }), {}, 'ambiguous'],
])
  test(`crossing ${JSON.stringify(event)} ${JSON.stringify(options)}`, () =>
    assert.equal(resolveCrossing(event, options).resolution, expected));
test('an omitted bridge observation is not evidence that a T touch lacks a bridge', () => {
  const event = x({ geometry: 'T', endpoint_touches_other_wire: true });
  delete event.bridge;
  assert.equal(resolveCrossing(event).resolution, 'ambiguous');
});

test('a verified convention does not turn missing crossing geometry into a bare X', () => {
  const observed = x();
  const unspecified = { ...observed };
  delete unspecified.geometry;
  for (const [convention, expected] of [
    ['dot_plain', 'disconnected'],
    ['plain_bridge', 'connected'],
  ]) {
    const options = { convention, convention_verified: true };
    assert.equal(resolveCrossing(observed, options).resolution, expected);
    assert.equal(resolveCrossing(unspecified, options).resolution, 'ambiguous');
    assert.equal(
      resolveCrossing({ ...unspecified, dot: 'present' }, options).resolution,
      'connected',
    );
    assert.equal(
      resolveCrossing({ ...unspecified, bridge: 'present' }, options).resolution,
      'disconnected',
    );
  }
});

test('convention inference is never verified by image marks alone', () => {
  assert.equal(inferConvention([x({ bridge: 'present' })]).convention, 'unknown');
  assert.ok(inferConvention([x({ bridge: 'present' })]).candidates.includes('plain_bridge'));
  const result = inferConvention([
    x({ dot: 'present', xy: [10, 20] }),
    x({ id: 'x2', bridge: 'present', xy: [30, 40] }),
  ]);
  assert.equal(result.convention, 'dot_bridge');
  assert.equal(result.certainty, 'suggestive');
  assert.equal(inferConvention([]).certainty, 'insufficient');
  assert.equal(inferConvention([x({ dot: 'present' })]).convention, 'unknown');
  assert.throws(() => resolveCrossing(x(), { convention: 'made-up' }));
  assert.throws(() => resolveCrossing(x({ dot: 'maybe' })));
  assert.throws(() => resolveCrossing(x({ geometry: 'Y' })));
});
test('only an observed X geometry contributes to X convention hints', () => {
  const dot = x({ dot: 'present', xy: [10, 20] });
  const bridge = x({ id: 'x2', bridge: 'present', xy: [30, 40] });
  const unspecified = { ...dot };
  delete unspecified.geometry;
  assert.deepEqual(inferConvention([unspecified, bridge]), inferConvention([bridge]));
  assert.equal(
    resolveCrossing(unspecified).resolution,
    'connected',
    'a direct dot still counts locally',
  );
  assert.deepEqual(
    inferConvention([unspecified, { ...dot, id: 'repeat' }, bridge]),
    inferConvention([dot, bridge]),
  );
});

test('conflicting marks at one crossing do not count as distinct evidence for a convention', () => {
  const conflict = x({ xy: [10, 20], dot: 'present', bridge: 'present' });
  const snapshot = structuredClone(conflict);
  const dot = x({ id: 'x2', xy: [20, 30], dot: 'present' });
  const bridge = x({ id: 'x3', xy: [30, 40], bridge: 'present' });
  assert.equal(resolveCrossing(conflict).evidence_strength, 'conflict');
  for (const evidence of [[], [dot], [bridge], [dot, bridge]])
    assert.deepEqual(inferConvention([conflict, ...evidence]), inferConvention(evidence));
  assert.deepEqual(conflict, snapshot);
});

test('convention hints count exact crossing sites, not duplicate or opposing IDs', () => {
  const dot = x({ xy: [10, 20], dot: 'present' });
  const duplicate = x({
    id: 'second-dot',
    wire_a: 'w2',
    wire_b: 'w1',
    xy: [10, 20],
    dot: 'present',
  });
  const bridge = x({ id: 'bridge', wire_a: 'w2', wire_b: 'w1', xy: [10, 20], bridge: 'present' });
  const nextSite = { ...bridge, id: 'next-site', xy: [10, 21] };
  const before = structuredClone([dot, duplicate, bridge, nextSite]);
  assert.deepEqual(inferConvention([dot, duplicate]), inferConvention([dot]));
  assert.deepEqual(
    inferConvention([dot, { ...duplicate, dot: 'unknown' }]),
    inferConvention([dot]),
  );
  assert.deepEqual(inferConvention([dot, { ...duplicate, dot: 'absent' }]), inferConvention([]));
  assert.deepEqual(inferConvention([dot, duplicate, bridge]), inferConvention([]));
  assert.deepEqual(
    inferConvention([bridge, dot, duplicate, nextSite]),
    inferConvention([nextSite]),
  );
  assert.deepEqual(inferConvention([dot, nextSite]).evidence, { dots: 1, bridges: 1 });
  const t = { ...duplicate, geometry: 'T' };
  assert.deepEqual(inferConvention([dot, t]), inferConvention([]));
  assert.deepEqual([dot, duplicate, bridge, nextSite], before);
});

test('ambiguous traces never union; explicit connected/disconnected trace behavior', () => {
  const doc = ambiguous();
  const topology = extractTopology(doc);
  assert.equal(topology.groups.length, 2);
  assert.equal(topology.safe_for_full_netlist, false);
  assert.deepEqual(topology.ambiguous_crossings, ['x1']);
  doc.observations.crossings[0].resolution = 'connected';
  assert.equal(extractTopology(doc).groups.length, 1);
  assert.equal(extractTopology(doc).safe_for_full_netlist, true);
  assert.deepEqual(extractTopology(doc).issues, []);
  assert.ok(validateTerminalNets(doc).length);
  doc.observations.crossings[0].resolution = 'disconnected';
  assert.equal(extractTopology(doc).groups.length, 2);
});
test('scoped labels and shared terminal references form connected groups', () => {
  const doc = ambiguous();
  doc.observations.crossings = [];
  for (const wire of doc.observations.wires) wire.net_labels = ['COMMON'];
  assert.equal(extractTopology(doc).groups.length, 1);
  doc.observations.wires[0].label_scope = 'sheet1';
  doc.observations.wires[1].label_scope = 'sheet2';
  assert.equal(extractTopology(doc).groups.length, 2);
  for (const wire of doc.observations.wires) wire.pins = ['R1.1'];
  assert.equal(extractTopology(doc).groups.length, 1);
});
test('independent same-scope labels do not decide an ambiguous or disconnected local crossing', () => {
  const ir = ambiguous();
  ir.components[1].terminals['1'] = 'NET_B';
  for (const [i, wire] of ir.observations.wires.entries()) {
    wire.net_labels = ['NET_B'];
    wire.label_scope = `sheet${i + 1}`;
  }
  const isolated = analyzeIR(ir);
  assert.equal(isolated.valid, true);
  assert.equal(
    isolated.topology.groups.length,
    2,
    'same printed name in different scopes is not a link',
  );

  ir.observations.wires[1].label_scope = ir.observations.wires[0].label_scope;
  const unresolved = analyzeIR(ir);
  assert.equal(unresolved.valid, true);
  assert.equal(unresolved.topology.groups.length, 1, 'explicit scoped net evidence is independent');
  assert.equal(unresolved.crossings[0].resolution, 'ambiguous');
  assert.equal(unresolved.topology.safe_for_full_netlist, false);

  Object.assign(ir.observations.crossings[0], { bridge: 'present', resolution: 'disconnected' });
  ir.uncertainties = [];
  const bridged = analyzeIR(ir);
  assert.equal(bridged.valid, true);
  assert.equal(
    bridged.topology.groups.length,
    1,
    'non-connection at an intersection is not global net inequality',
  );
  assert.equal(bridged.crossings[0].resolution, 'disconnected');
  assert.equal(bridged.topology.safe_for_full_netlist, true);
});

test('different IDs and reversed wire order must not resolve conflicting observations at one site', () => {
  const ir = rc();
  const dot = x({ xy: [10, 20], dot: 'present', resolution: 'connected' });
  const bridge = x({
    id: 'x2',
    wire_a: 'w2',
    wire_b: 'w1',
    xy: [10, 20],
    bridge: 'present',
    resolution: 'disconnected',
  });
  ir.observations = { wires: [{ id: 'w1' }, { id: 'w2' }], crossings: [dot, bridge] };
  ir.uncertainties = [];
  for (const crossings of [
    [dot, bridge],
    [bridge, dot],
  ]) {
    ir.observations.crossings = crossings;
    const before = structuredClone(ir);
    assert.equal(validateIR(ir).valid, true);
    const analysis = analyzeIR(ir);
    assert.equal(analysis.valid, false);
    assert.equal(analysis.topology, null);
    assert.match(analysis.errors.join('; '), /conflicting resolutions at the same crossing site/u);
    assert.throws(() => exportSpice(ir), /conflicting resolutions at the same crossing site/u);
    assert.deepEqual(ir, before);
  }
  // A local bridge does not undo a connection between the same wires elsewhere.
  bridge.xy = [10, 21];
  const separate = analyzeIR(ir);
  assert.equal(separate.valid, true);
  assert.deepEqual(
    separate.topology.groups.map(({ wires }) => wires),
    [['w1', 'w2']],
  );
  // Identical positions of different wire pairs are not one observation.
  ir.observations.wires.push({ id: 'w3' });
  ir.observations.crossings = [dot, { ...bridge, wire_b: 'w3', xy: dot.xy }];
  const otherPair = analyzeIR(ir);
  assert.equal(otherPair.valid, true);
  assert.deepEqual(
    otherPair.topology.groups.map(({ wires }) => wires),
    [['w1', 'w2'], ['w3']],
  );
  ir.observations.wires.pop();
  // One unresolved local observation is valid and never merges the traces.
  ir.observations.crossings = [{ ...dot, bridge: 'present', resolution: 'ambiguous' }];
  ir.uncertainties = [{ target: dot.id, question: 'Are the two conductors connected here?' }];
  const unresolved = analyzeIR(ir);
  assert.equal(unresolved.valid, true);
  assert.deepEqual(unresolved.topology.ambiguous_crossings, [dot.id]);
  assert.equal(unresolved.topology.groups.length, 2);
});

test('equal resolutions do not hide explicit T and X observations at one site', () => {
  const ir = rc();
  const fourArms = x({ xy: [10, 20], dot: 'present', resolution: 'connected' });
  const t = { ...fourArms, id: 't', wire_a: 'w2', wire_b: 'w1', geometry: 'T' };
  const withoutGeometry = { ...fourArms, id: 'unspecified' };
  delete withoutGeometry.geometry;
  ir.observations = { wires: [{ id: 'w1' }, { id: 'w2' }], crossings: [] };
  for (const crossings of [
    [fourArms, withoutGeometry, t],
    [t, withoutGeometry, fourArms],
  ]) {
    ir.observations.crossings = crossings;
    const before = structuredClone(ir);
    assert.equal(validateIR(ir).valid, true);
    const result = analyzeIR(ir);
    assert.equal(result.valid, false);
    assert.equal(result.topology, null);
    assert.match(result.errors.join('; '), /conflicting geometry at the same crossing site/u);
    assert.throws(() => exportSpice(ir), /conflicting geometry at the same crossing site/u);
    assert.deepEqual(ir, before);
  }
  ir.observations.crossings = [fourArms, withoutGeometry, { ...t, geometry: 'X' }];
  assert.equal(analyzeIR(ir).topology.safe_for_full_netlist, true);
  ir.observations.crossings = [fourArms, { ...t, xy: [10, 21] }];
  assert.equal(analyzeIR(ir).topology.safe_for_full_netlist, true);
});

test('equal local decisions do not hide opposite observed mark states', () => {
  const ir = rc();
  ir.interpretation.crossing_convention = 'dot_plain';
  ir.interpretation.convention_verified = true;
  ir.observations = { wires: [{ id: 'w1' }, { id: 'w2' }], crossings: [] };
  for (const [mark, site] of [
    [
      'dot',
      x({
        xy: [10, 20],
        geometry: 'T',
        endpoint_touches_other_wire: true,
        resolution: 'connected',
      }),
    ],
    ['bridge', x({ xy: [10, 20], resolution: 'disconnected' })],
  ]) {
    const present = { ...site, [mark]: 'present' };
    const absent = { ...site, id: 'other', wire_a: 'w2', wire_b: 'w1', [mark]: 'absent' };
    const policy = { convention: ir.interpretation.crossing_convention, convention_verified: true };
    assert.equal(resolveCrossing(present, policy).resolution, site.resolution);
    assert.equal(resolveCrossing(absent, policy).resolution, site.resolution);
    const permutations = [
      [present, absent],
      [absent, present],
    ];
    // A T can still be determined from its contact when dot fill is unknown.
    if (mark === 'dot') {
      const unknown = { ...site, id: 'unreadable', dot: 'unknown' };
      permutations.push(
        [present, unknown, absent],
        [absent, unknown, present],
        [unknown, present, absent],
      );
      ir.observations.crossings = [present, unknown];
      assert.equal(analyzeIR(ir).topology.safe_for_full_netlist, true);
      ir.observations.crossings = [unknown, present, absent];
      assert.deepEqual(analyzeIR(ir).errors, [
        'crossings x1, other: conflicting dot observations at the same crossing site',
      ]);
    }
    const diagnostic = new RegExp(
      `conflicting ${mark} observations at the same crossing site`,
      'u',
    );
    for (const crossings of permutations) {
      ir.observations.crossings = crossings;
      assert.equal(validateIR(ir).valid, true);
      assert.equal(analyzeIR(ir).topology, null);
      assert.throws(() => exportSpice(ir), diagnostic);
    }
    ir.observations.crossings = [present, { ...absent, xy: [10, 21] }];
    assert.equal(analyzeIR(ir).topology.safe_for_full_netlist, true);
  }
});

test('same-site T contact observations cannot contradict each other behind a matching dot', () => {
  const ir = rc();
  const touching = x({
    xy: [10, 20],
    geometry: 'T',
    dot: 'present',
    endpoint_touches_other_wire: true,
    resolution: 'connected',
  });
  const gap = {
    ...touching,
    id: 'gap',
    wire_a: 'w2',
    wire_b: 'w1',
    endpoint_touches_other_wire: false,
  };
  const unreadable = { ...touching, id: 'unreadable' };
  delete unreadable.endpoint_touches_other_wire;
  ir.observations = { wires: [{ id: 'w1' }, { id: 'w2' }], crossings: [touching, unreadable] };
  assert.equal(analyzeIR(ir).topology.safe_for_full_netlist, true);
  for (const crossings of [
    [touching, unreadable, gap],
    [gap, unreadable, touching],
  ]) {
    ir.observations.crossings = crossings;
    const before = structuredClone(ir);
    const result = analyzeIR(ir);
    assert.equal(result.valid, false);
    const diagnostic = /conflicting endpoint contacts at the same crossing site/u;
    assert.match(result.errors.join('; '), diagnostic);
    assert.throws(() => exportSpice(ir), diagnostic);
    assert.deepEqual(ir, before);
  }
  ir.observations.crossings = [touching, { ...gap, xy: [10, 21] }];
  assert.equal(analyzeIR(ir).topology.safe_for_full_netlist, true);
});

test('opposed determinate crossings need locations that distinguish the same wire pair', () => {
  const ir = rc();
  const dot = x({ dot: 'present', resolution: 'connected' });
  const bridge = x({
    id: 'bridge',
    wire_a: 'w2',
    wire_b: 'w1',
    bridge: 'present',
    resolution: 'disconnected',
  });
  ir.observations = { wires: [{ id: 'w1' }, { id: 'w2' }], crossings: [] };
  ir.uncertainties = [];
  const located = { ...dot, xy: [10, 20] };
  for (const records of [
    [dot, bridge],
    [bridge, dot],
    [located, bridge],
    [bridge, located],
  ]) {
    ir.observations.crossings = records;
    assert.equal(validateIR(ir).valid, true, 'xy is optional in the v1 envelope');
    const result = analyzeIR(ir);
    assert.equal(result.valid, false);
    assert.equal(result.topology, null);
    assert.match(result.errors.join('; '), /cannot distinguish opposed crossing locations/u);
    assert.throws(() => exportSpice(ir), /cannot distinguish opposed crossing locations/u);
    assert.deepEqual(inferConvention(records).evidence, { dots: 0, bridges: 0 });
  }
  ir.observations.crossings = [dot];
  assert.equal(analyzeIR(ir).topology.safe_for_full_netlist, true);
  assert.deepEqual(inferConvention([dot]).evidence, { dots: 1, bridges: 0 });
  ir.observations.crossings.push({ ...dot, id: 'repeat' });
  assert.equal(
    analyzeIR(ir).topology.safe_for_full_netlist,
    true,
    'agreeing decisions do not oppose',
  );
  assert.deepEqual(inferConvention(ir.observations.crossings).evidence, { dots: 0, bridges: 0 });
  ir.observations.crossings = [located, { ...bridge, xy: [10, 21] }];
  assert.equal(analyzeIR(ir).topology.safe_for_full_netlist, true);
  assert.deepEqual(inferConvention(ir.observations.crossings).evidence, { dots: 1, bridges: 1 });
  ir.observations.wires.push({ id: 'w3' });
  ir.observations.crossings = [dot, { ...bridge, wire_b: 'w3' }];
  assert.equal(analyzeIR(ir).topology.safe_for_full_netlist, true);
  assert.deepEqual(inferConvention(ir.observations.crossings).evidence, { dots: 1, bridges: 1 });
});

test('conflicting observed labels and semantic assignments report errors', () => {
  const doc = ambiguous();
  doc.observations.crossings[0].resolution = 'connected';
  doc.observations.wires[0].net_labels = ['VCC'];
  doc.observations.wires[1].net_labels = ['GND'];
  assert.ok(extractTopology(doc).issues.length);
  assert.ok(validateTerminalNets(doc).some((s) => s.includes('semantic nets conflict')));
});
for (const [label, mutate] of [
  [
    'unknown wire',
    (d) => {
      d.observations.crossings[0].wire_b = 'ghost';
    },
  ],
  [
    'duplicate wire',
    (d) => {
      d.observations.wires.push(structuredClone(d.observations.wires[0]));
    },
  ],
  [
    'duplicate crossing',
    (d) => {
      d.observations.crossings.push(structuredClone(d.observations.crossings[0]));
    },
  ],
  [
    'same wire crossing',
    (d) => {
      d.observations.crossings[0].wire_b = 'w1';
    },
  ],
  [
    'bad resolution',
    (d) => {
      d.observations.crossings[0].resolution = 'likely';
    },
  ],
])
  test(`topology rejects ${label}`, () => {
    const doc = ambiguous();
    mutate(doc);
    assert.throws(() => extractTopology(doc));
    assert.equal(analyzeIR(doc).valid, false);
  });
test('semantic validation rejects unknown pins/components/nets and conflicting power terminals', () => {
  for (const ref of ['ghost.1', 'R1.unknown']) {
    const doc = ambiguous();
    doc.observations.wires[0].pins = [ref];
    assert.ok(validateTerminalNets(doc).some((s) => s.includes('unknown observed')));
  }
  let doc = rc();
  doc.components[0].terminals['1'] = 'unknown';
  assert.ok(validateTerminalNets(doc).some((s) => s.includes('undeclared net')));
  doc = rc();
  doc.components.push(structuredClone(doc.components[0]));
  assert.equal(analyzeIR(doc).valid, false);
  doc = rc();
  doc.components[0].power_terminals = { 1: 'GND' };
  assert.ok(validateTerminalNets(doc).some((s) => s.includes('conflicting terminal')));
  doc = ambiguous();
  doc.observations.wires[0].net_labels = ['unknown'];
  assert.equal(analyzeIR(doc).valid, false);
});
test('analysis rechecks crossing evidence without mutating the input', () => {
  const doc = ambiguous();
  const before = structuredClone(doc);
  assert.equal(analyzeIR(doc).valid, true);
  assert.deepEqual(doc, before);
  doc.observations.crossings[0].resolution = 'connected';
  const result = analyzeIR(doc);
  assert.equal(result.valid, false);
  assert.equal(result.crossings[0].resolution, 'ambiguous');
  assert.equal(result.topology.groups.length, 2);
  doc.interpretation.crossing_convention = 'plain_bridge';
  doc.interpretation.convention_verified = true;
  assert.equal(analyzeIR(doc).crossings[0].resolution, 'connected');
});
test('union-find handles deep chains and unknown keys safely', () => {
  const items = Array.from({ length: 15000 }, (_, i) => `w${i}`),
    uf = new UnionFind(items);
  for (let i = 1; i < items.length; i++) uf.union(items[i], items[i - 1]);
  assert.equal(uf.find('w0'), uf.find('w14999'));
  assert.throws(() => uf.find('constructor'));
});
test('bundled reference IRs pass draft-2020 JSON schema', () => {
  for (const doc of [rc(), ambiguous()])
    assert.deepEqual(validateIR(doc), { valid: true, errors: [] });
  assert.equal(validateIR({}).valid, false);
  assert.equal(analyzeIR({}).topology, null);
  const bad = rc();
  bad.components[0].terminals['1'] = 10;
  assert.equal(validateIR(bad).valid, false);
});
test('JSON safety rejects prototype keys, inherited properties, accessors, cycles and nonfinite values', () => {
  for (const key of ['__proto__', 'constructor', 'prototype']) {
    const doc = rc();
    doc.nets = JSON.parse(`{"${key}":{}}`);
    assert.equal(validateIR(doc).valid, false);
    assert.throws(() => exportSpice(doc), /unsafe object key/);
  }
  const inherited = Object.create(rc());
  assert.equal(validateIR(inherited).valid, false);
  const getter = rc();
  Object.defineProperty(getter, 'danger', {
    enumerable: true,
    get() {
      throw new Error('must not invoke getter');
    },
  });
  assert.equal(validateIR(getter).valid, false);
  const cyclic = rc();
  cyclic.extra = cyclic;
  assert.equal(validateIR(cyclic).valid, false);
  const nonfinite = rc();
  nonfinite.source.image_width = Infinity;
  assert.equal(validateIR(nonfinite).valid, false);
});
test('verified RC exports ordered primitives and explicit reference ground', () => {
  const doc = rc(),
    before = structuredClone(doc),
    out = exportSpice(doc);
  for (const expected of ['R1 VIN VOUT 1k', 'C1 VOUT 0 1u', 'V1 VIN 0 DC 5'])
    assert.ok(out.includes(expected));
  assert.ok(out.endsWith('.end\n'));
  assert.deepEqual(doc, before);
});
for (const [label, mutate, message] of [
  ['ambiguous', () => {}, /unresolved crossings/],
  [
    'unverified',
    (d) => {
      d.read_status = 'provisional';
    },
    /verified/,
  ],
  [
    'unsupported IC',
    (d) => {
      d.components.push({ id: 'U1', type: 'analog.opamp', terminals: {} });
    },
    /unsupported component/,
  ],
  [
    'no ground',
    (d) => {
      delete d.nets.GND.spice_ground;
    },
    /ground/,
  ],
  [
    'multiple grounds',
    (d) => {
      d.nets.VIN.spice_ground = true;
    },
    /ground/,
  ],
  [
    'unknown net',
    (d) => {
      d.components[0].terminals['1'] = 'unknown';
    },
    /undeclared net/,
  ],
  [
    'missing terminal',
    (d) => {
      delete d.components[0].terminals['2'];
    },
    /terminals/,
  ],
  [
    'extra terminal',
    (d) => {
      d.components[0].terminals['3'] = 'GND';
    },
    /terminals/,
  ],
  [
    'wrong ID prefix',
    (d) => {
      d.components[0].id = 'U1';
    },
    /ID/,
  ],
  [
    'case duplicate ref',
    (d) => {
      d.components.push({ ...d.components[1], id: 'r1' });
    },
    /duplicate.*ref/,
  ],
  [
    'case duplicate net',
    (d) => {
      d.nets.vin = {};
    },
    /duplicate.*net/,
  ],
  [
    'unresolved uncertainty',
    (d) => {
      d.uncertainties.push({ target: 'R1', question: 'value?' });
    },
    /uncertainties/,
  ],
  [
    'unobserved pin',
    (d) => {
      d.components[0].pins_unobserved = ['1'];
    },
    /unobserved/,
  ],
  [
    'unsupported model',
    (d) => {
      d.components[0].model = { name: 'untrusted' };
    },
    /unsupported model/,
  ],
  [
    'no components',
    (d) => {
      d.components = [];
    },
    /no components/,
  ],
  [
    'no nets',
    (d) => {
      d.nets = {};
      d.components = [];
    },
    /no semantic nets/,
  ],
])
  test(`SPICE rejects ${label}`, () => {
    const doc = label === 'ambiguous' ? ambiguous() : rc();
    mutate(doc);
    assert.throws(() => exportSpice(doc), message);
  });
for (const value of [
  '1\n.control',
  '1\r.end',
  '1\n',
  '1\0',
  '1 ; shell bad',
  '1 $ comment',
  '1 2',
  '{system("bad")}',
  'PWL(0 0 1 1)',
  '.include foo',
  '1k\u2028.end',
  'DC 5 AC 1',
  '',
  'NaN',
  'Infinity',
])
  test(`SPICE rejects value injection ${JSON.stringify(value)}`, () => {
    const doc = rc();
    doc.components[1].spice_value = value;
    assert.throws(() => exportSpice(doc), /spice_value/);
  });
for (const identifier of [
  'VIN\n.end',
  'VIN\n',
  'VIN extra',
  'VIN;bad',
  '.include',
  '*comment',
  'a\0b',
])
  test(`SPICE rejects net/ref injection ${JSON.stringify(identifier)}`, () => {
    const doc = rc();
    doc.nets[identifier] = {};
    doc.components[1].terminals['1'] = identifier;
    assert.throws(() => exportSpice(doc), /identifier/);
    const ref = rc();
    ref.components[1].id = `R${identifier}`;
    assert.throws(() => exportSpice(ref));
  });
test('SPICE supports only explicit numeric DC current and voltage, R/C/L values', () => {
  const doc = rc();
  doc.components.push({
    id: 'I1',
    type: 'energy.dc_current_source',
    terminals: { 1: 'VIN', 2: 'GND' },
    spice_value: 'DC -1m',
  });
  doc.components.push({
    id: 'L1',
    type: 'passive.inductor',
    terminals: { 1: 'VIN', 2: 'VOUT' },
    spice_value: '1e-3',
  });
  assert.ok(exportSpice(doc).includes('I1 VIN 0 DC -1m'));
  assert.ok(exportSpice(doc).includes('L1 VIN VOUT 1e-3'));
});
