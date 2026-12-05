import assert from 'node:assert/strict';
import test from 'node:test';
import { resolvePageConnectivity } from '../../scripts/page-connectivity.mjs';

const invalid = 'PAGE_CONNECTIVITY_INVALID';
const unresolved = 'PAGE_CONNECTIVITY_UNRESOLVED';
const privateEvidence = 'SENSITIVE_SOURCE_EVIDENCE_76892';

function page(...resistors) {
  return {
    ir_version: 'schematic-ir/1.0',
    document_id: 'reused-sheet',
    read_status: 'born-digital',
    source: { kind: 'generated' },
    interpretation: {
      detected_families: ['GB/T'],
      crossing_convention: 'dot_plain',
      convention_verified: true,
    },
    components: resistors.map(([id, a, b]) => ({
      id,
      type: 'passive.resistor',
      terminals: { 1: a, 2: b },
    })),
    nets: Object.fromEntries(
      resistors.flatMap(([, a, b]) => [
        [a, {}],
        [b, {}],
      ]),
    ),
    observations: { wires: [], crossings: [] },
    uncertainties: [],
  };
}

const endpoint = (net, ...instance) => ({ instance, net });

function document() {
  const root = page(['R1', 'LOCAL_SIG', 'PARENT'], ['R2', 'GND', 'REF']);
  root.nets.REF.spice_ground = true;
  return {
    schema_version: 'schematic-pages/0.1',
    instances: [
      { path: ['top'], ir: root },
      { path: ['top', 'CH'], ir: page(['R1', 'GND', 'PORT']) },
      { path: ['top', 'CH', 'CH'], ir: page(['R1', 'SIGNAL', 'PORT']) },
    ],
    global_nets: [
      {
        id: 'BUS',
        endpoints: [endpoint('LOCAL_SIG', 'top'), endpoint('SIGNAL', 'top', 'CH', 'CH')],
      },
    ],
    port_links: [
      { from: endpoint('PARENT', 'top'), to: endpoint('PORT', 'top', 'CH') },
      { from: endpoint('PORT', 'top', 'CH'), to: endpoint('PORT', 'top', 'CH', 'CH') },
    ],
  };
}

// Fixed oracle: serialized tuples for the descendants sort before their ancestors.
// There are no output net names, and the two GND nets are not a shared reference.
const expected = {
  schema_version: 'schematic-page-groups/0.1',
  groups: [
    {
      terminals: [
        [['top', 'CH', 'CH'], 'R1', '1'],
        [['top'], 'R1', '1'],
      ],
      referenceGround: false,
    },
    {
      terminals: [
        [['top', 'CH', 'CH'], 'R1', '2'],
        [['top', 'CH'], 'R1', '2'],
        [['top'], 'R1', '2'],
      ],
      referenceGround: false,
    },
    { terminals: [[['top', 'CH'], 'R1', '1']], referenceGround: false },
    { terminals: [[['top'], 'R2', '1']], referenceGround: false },
    { terminals: [[['top'], 'R2', '2']], referenceGround: true },
  ],
};

function reject(doc, code) {
  assert.throws(
    () => resolvePageConnectivity(doc),
    (error) => {
      assert.equal(error.code, code);
      assert.ok(
        !error.message.includes(privateEvidence),
        'diagnostic must not reveal raw evidence',
      );
      return true;
    },
  );
}

test('page groups use full instance paths and merge only explicit globals or adjacent ports', () => {
  assert.deepEqual(resolvePageConnectivity(document()), expected);
});

test('reciprocal page locators and repeated labels do not replace an explicit port binding', () => {
  const parent = page(['R1', 'SIGNAL', 'RETURN']);
  const child = page(['R1', 'SIGNAL', 'RETURN']);
  // Synthetic source navigation metadata, not a new v1 field with connectivity semantics.
  parent.source.page = 2;
  child.source.page = 3;
  parent.observations.wires = [
    { id: 'signal-stub', pins: ['R1.1'], net_labels: ['SIGNAL'], cross_reference: '/3.B2' },
  ];
  child.observations.wires = [
    { id: 'signal-stub', pins: ['R1.1'], net_labels: ['SIGNAL'], cross_reference: '/2.C4' },
  ];
  const wrapper = {
    schema_version: 'schematic-pages/0.1',
    instances: [
      { path: ['top'], ir: parent },
      { path: ['top', 'sheet3'], ir: child },
    ],
    global_nets: [],
    port_links: [],
  };
  const before = structuredClone(wrapper);
  const isShared = ({ groups }) => groups.find(({ terminals }) => terminals.length > 1);
  const unbound = resolvePageConnectivity(wrapper);
  assert.equal(unbound.groups.length, 4);
  assert.equal(isShared(unbound), undefined);
  assert.deepEqual(wrapper, before);

  const declared = {
    ...wrapper,
    port_links: [{ from: endpoint('SIGNAL', 'top'), to: endpoint('SIGNAL', 'top', 'sheet3') }],
  };
  const bound = resolvePageConnectivity(declared);
  assert.equal(bound.groups.length, 3);
  assert.deepEqual(isShared(bound), {
    terminals: [
      [['top', 'sheet3'], 'R1', '1'],
      [['top'], 'R1', '1'],
    ],
    referenceGround: false,
  });
  assert.deepEqual(wrapper, before);
});

test('one page preserves shared local memberships without treating the string 0 as ground', () => {
  const ir = page(['R2', '0', 'OUT'], ['R10', '0', 'IN']);
  assert.deepEqual(
    resolvePageConnectivity({
      schema_version: 'schematic-pages/0.1',
      instances: [{ path: ['top'], ir }],
      global_nets: [],
      port_links: [],
    }),
    {
      schema_version: 'schematic-page-groups/0.1',
      groups: [
        {
          terminals: [
            [['top'], 'R10', '1'],
            [['top'], 'R2', '1'],
          ],
          referenceGround: false,
        },
        { terminals: [[['top'], 'R10', '2']], referenceGround: false },
        { terminals: [[['top'], 'R2', '2']], referenceGround: false },
      ],
    },
  );
});

test('including more than one ground declaration is valid if they explicitly converge', () => {
  const doc = document();
  doc.instances[0].ir.nets.REF.spice_ground = false;
  doc.instances[0].ir.nets.PARENT.spice_ground = true;
  doc.instances[2].ir.nets.PORT.spice_ground = true;
  const groups = structuredClone(expected);
  groups.groups[1].referenceGround = true;
  groups.groups[4].referenceGround = false;
  assert.deepEqual(resolvePageConnectivity(doc), groups);

  doc.port_links.pop();
  reject(doc, invalid);
});

test('page groups are insensitive to input order and do not mutate or alias inputs', () => {
  const doc = document();
  for (const reorder of [false, true]) {
    if (reorder) {
      doc.instances.reverse();
      doc.global_nets[0].endpoints.reverse();
      doc.port_links.reverse();
      for (const { ir } of doc.instances) {
        ir.components.reverse();
        ir.nets = Object.fromEntries(Object.entries(ir.nets).reverse());
      }
    }
    const before = structuredClone(doc);
    const result = resolvePageConnectivity(doc);
    assert.deepEqual(result, expected);
    assert.deepEqual(doc, before);
    for (const { terminals } of result.groups) {
      for (const [path] of terminals) {
        assert.ok(!doc.instances.some((instance) => instance.path === path));
        assert.ok(
          !doc.global_nets.some(({ endpoints }) => endpoints.some((e) => e.instance === path)),
        );
        assert.ok(
          !doc.port_links.some(({ from, to }) => from.instance === path || to.instance === path),
        );
      }
    }
  }
});

test('eight-level explicit port bindings are invariant to local net renaming and link direction', () => {
  const paths = Array.from({ length: 8 }, (_, depth) => ['top', ...Array(depth).fill('child')]);
  const doc = {
    schema_version: 'schematic-pages/0.1',
    instances: paths.map((path, i) => {
      const ir = page(['R1', 'LOCAL', 'RETURN']);
      if (i === 0) ir.nets.RETURN.spice_ground = true;
      return { path, ir };
    }),
    global_nets: [],
    port_links: paths.slice(1).map((path, i) => ({
      from: endpoint('RETURN', ...paths[i]),
      to: endpoint('RETURN', ...path),
    })),
  };
  const before = structuredClone(doc);
  const groupMembers = (paths, pin) => paths.map((path) => [path, 'R1', pin]);
  const assertPartition = (groups, returnBranches) => {
    assert.equal(groups.length, paths.length + returnBranches.length);
    const singles = groups.filter(({ terminals }) => terminals[0][2] === '1');
    assert.deepEqual(
      singles,
      [...paths]
        .reverse()
        .map((path) => ({ terminals: [[path, 'R1', '1']], referenceGround: false })),
    );
    assert.deepEqual(
      groups.filter(({ terminals }) => terminals[0][2] === '2'),
      returnBranches,
    );
  };
  const all = [{ terminals: groupMembers([...paths].reverse(), '2'), referenceGround: true }];
  const baseline = resolvePageConnectivity(doc);
  assertPartition(baseline.groups, all);
  assert.deepEqual(doc, before);

  const reversed = {
    ...doc,
    port_links: doc.port_links.map(({ from, to }) => ({ from: to, to: from })),
  };
  assert.deepEqual(resolvePageConnectivity(reversed), baseline);

  const renamed = structuredClone(doc);
  const renamedReturn = new Map();
  for (const [i, { path, ir }] of renamed.instances.entries()) {
    const net = `PAGE_${i}_RETURN`;
    renamedReturn.set(JSON.stringify(path), net);
    ir.nets = { [`PAGE_${i}_LOCAL`]: ir.nets.LOCAL, [net]: ir.nets.RETURN };
    ir.components[0].terminals = { 1: `PAGE_${i}_LOCAL`, 2: net };
  }
  renamed.port_links = renamed.port_links.map(({ from, to }) => ({
    from: { ...from, net: renamedReturn.get(JSON.stringify(from.instance)) },
    to: { ...to, net: renamedReturn.get(JSON.stringify(to.instance)) },
  }));
  assert.deepEqual(resolvePageConnectivity(renamed), baseline);

  const cut = (value) => ({ ...value, port_links: value.port_links.filter((_, i) => i !== 3) });
  const branches = [
    { terminals: groupMembers(paths.slice(4).reverse(), '2'), referenceGround: false },
    { terminals: groupMembers(paths.slice(0, 4).reverse(), '2'), referenceGround: true },
  ];
  assertPartition(resolvePageConnectivity(cut(doc)).groups, branches);
  assertPartition(resolvePageConnectivity(cut(renamed)).groups, branches);
  const last = renamed.instances.at(-1);
  last.ir.nets.PAGE_7_RETURN.spice_ground = true;
  assert.doesNotThrow(() => resolvePageConnectivity(renamed));
  assert.throws(() => resolvePageConnectivity(cut(renamed)), {
    code: invalid,
    message: 'Multiple disconnected explicit reference grounds',
  });

  doc.instances.push({ path: [...paths.at(-1), 'child'], ir: page(['R1', 'LOCAL', 'RETURN']) });
  assert.throws(() => resolvePageConnectivity(doc), {
    code: invalid,
    message: 'Invalid instance path',
  });
});

test('one parent net may fan out in mixed link directions but one child net cannot bind twice', () => {
  const circuit = (path) => ({ path, ir: page(['R1', 'LOCAL', 'PORT']) });
  const root = endpoint('PORT', 'top');
  const left = endpoint('PORT', 'top', 'left');
  const right = endpoint('PORT', 'top', 'right');
  const doc = {
    schema_version: 'schematic-pages/0.1',
    instances: [circuit(root.instance), circuit(left.instance), circuit(right.instance)],
    global_nets: [],
    port_links: [
      { from: root, to: left },
      { from: root, to: right },
    ],
  };
  const expected = resolvePageConnectivity(doc);
  assert.equal(expected.groups.length, 4);
  assert.deepEqual(
    expected.groups.find(({ terminals }) => terminals.length === 3),
    {
      terminals: [
        [left.instance, 'R1', '2'],
        [right.instance, 'R1', '2'],
        [root.instance, 'R1', '2'],
      ],
      referenceGround: false,
    },
  );
  doc.port_links[1] = { from: right, to: root };
  assert.deepEqual(resolvePageConnectivity(doc), expected);

  doc.port_links.push({ from: left, to: root });
  assert.throws(() => resolvePageConnectivity(doc), {
    code: invalid,
    message: 'A child port net has more than one parent binding',
  });
});

test('global and parent-child declarations have independent 512-record budgets', () => {
  const count = 512;
  const root = ['top'];
  const child = ['top', 'child'];
  const fixture = () =>
    page(...Array.from({ length: count }, (_, i) => [`R${i}`, `BUS${i}`, `PORT${i}`]));
  const doc = {
    schema_version: 'schematic-pages/0.1',
    instances: [
      { path: root, ir: fixture() },
      { path: child, ir: fixture() },
    ],
    global_nets: Array.from({ length: count }, (_, i) => ({
      id: `GLOBAL${i}`,
      endpoints: [endpoint(`BUS${i}`, ...root), endpoint(`BUS${i}`, ...child)],
    })),
    port_links: Array.from({ length: count }, (_, i) => ({
      from: endpoint(`PORT${i}`, ...root),
      to: endpoint(`PORT${i}`, ...child),
    })),
  };
  const before = structuredClone(doc);
  const { groups } = resolvePageConnectivity(doc);
  assert.equal(groups.length, 2 * count);
  const expected = new Set(
    doc.instances[0].ir.components.flatMap(({ id }) => [`${id}.1`, `${id}.2`]),
  );
  for (const { terminals, referenceGround } of groups) {
    assert.equal(referenceGround, false);
    const [, id, pin] = terminals[0];
    assert.deepEqual(terminals, [
      [child, id, pin],
      [root, id, pin],
    ]);
    assert.ok(expected.delete(`${id}.${pin}`));
  }
  assert.equal(expected.size, 0);
  assert.deepEqual(doc, before);

  // A declaration on a previously port-only net (or global-only child net)
  // is structurally admissible; the overflowing channel alone must reject it.
  const global = {
    id: 'EXTRA',
    endpoints: [endpoint('PORT0', ...root), endpoint('PORT0', ...child)],
  };
  const port = { from: endpoint('BUS0', ...root), to: endpoint('BUS0', ...child) };
  for (const [field, extra] of [
    ['global_nets', global],
    ['port_links', port],
  ]) {
    assert.equal(
      resolvePageConnectivity({ ...doc, [field]: [...doc[field].slice(1), extra] }).groups.length,
      groups.length + 1,
    );
    assert.throws(() => resolvePageConnectivity({ ...doc, [field]: [...doc[field], extra] }), {
      code: invalid,
      message: 'Expected a bounded schematic-pages wrapper',
    });
  }
});

test('page envelopes require their four fields and the known version', () => {
  for (const key of ['schema_version', 'instances', 'global_nets', 'port_links']) {
    const doc = document();
    delete doc[key];
    reject(doc, invalid);
  }
  reject({ ...document(), schema_version: 'schematic-pages/99.0' }, invalid);
});

test('reject malformed hierarchies and link endpoints', async (t) => {
  const cases = {
    'duplicate instance path': (doc) => doc.instances.push(structuredClone(doc.instances[1])),
    'no root instance': (doc) => doc.instances.shift(),
    'multiple roots': (doc) => doc.instances.push({ path: ['other'], ir: page(['R1', 'A', 'B']) }),
    'missing immediate parent': (doc) => doc.instances.splice(1, 1),
    'global endpoint with missing instance': (doc) => {
      doc.global_nets[0].endpoints[1] = endpoint('SIGNAL', 'top', 'missing');
    },
    'global endpoint with missing net': (doc) => {
      doc.global_nets[0].endpoints[1].net = 'missing';
    },
    'port endpoint with missing child': (doc) => {
      doc.port_links[0].to = endpoint('PORT', 'top', 'missing');
    },
    'port endpoint with missing net': (doc) => {
      doc.port_links[0].from.net = 'missing';
    },
    'port link on one instance': (doc) => {
      doc.port_links[0].to = endpoint('LOCAL_SIG', 'top');
    },
    'port link skips a generation': (doc) => {
      doc.port_links[0].to = endpoint('PORT', 'top', 'CH', 'CH');
    },
    'port link to a sibling': (doc) => {
      doc.instances.push({ path: ['top', 'OTHER'], ir: page(['R1', 'GND', 'PORT']) });
      doc.port_links[0].from = endpoint('PORT', 'top', 'OTHER');
    },
  };
  for (const [name, modify] of Object.entries(cases)) {
    await t.test(name, () => {
      const doc = document();
      modify(doc);
      reject(doc, invalid);
    });
  }
});

test('reject distinct global IDs that meet only through a chain of port links', () => {
  const doc = document();
  const sharedIR = page(['R1', 'SIDE', 'N']);
  doc.instances.push(
    { path: ['top', 'LEFT'], ir: sharedIR },
    { path: ['top', 'RIGHT'], ir: sharedIR },
  );
  const busA = { id: 'A', endpoints: [endpoint('PARENT', 'top'), endpoint('SIDE', 'top', 'LEFT')] };
  const busB = {
    id: 'B',
    endpoints: [endpoint('SIDE', 'top', 'RIGHT'), endpoint('PORT', 'top', 'CH', 'CH')],
  };
  assert.doesNotThrow(() => resolvePageConnectivity({ ...doc, global_nets: [busA] }));
  assert.doesNotThrow(() => resolvePageConnectivity({ ...doc, global_nets: [busB] }));
  reject({ ...doc, global_nets: [busA, busB] }, invalid);
  reject({ ...doc, global_nets: [busB, busA] }, invalid);
});

test('reject a same-instance net merger through a global binding and a port link', () => {
  const doc = document();
  doc.global_nets = [
    { id: 'BUS', endpoints: [endpoint('GND', 'top'), endpoint('PORT', 'top', 'CH')] },
  ];
  assert.doesNotThrow(() => resolvePageConnectivity({ ...doc, port_links: [] }));
  reject(doc, invalid);
});

test('deduplicate agreeing terminal tables but reject a conflicting assignment before grouping', () => {
  const doc = document();
  const ir = doc.instances[0].ir;
  const [resistor] = ir.components;
  // Keep both local nets populated even if a conflicting table overwrites R1.1.
  ir.components.push({ ...resistor, id: 'R3', terminals: { ...resistor.terminals } });
  const baseline = resolvePageConnectivity(doc);
  resistor.power_terminals = { 1: 'LOCAL_SIG' };
  resistor.power_unit_connections = { 1: 'LOCAL_SIG' };
  assert.deepEqual(resolvePageConnectivity(doc), baseline);
  resistor.power_unit_connections['1'] = 'PARENT';
  reject(doc, invalid);
  delete resistor.power_unit_connections;
  resistor.power_terminals['1'] = 'PARENT';
  reject(doc, invalid);
});

test('reject a global declaration containing two distinct local nets of the same instance', () => {
  const doc = document();
  doc.global_nets[0].endpoints = [endpoint('LOCAL_SIG', 'top'), endpoint('GND', 'top')];
  reject(doc, invalid);
});

test('a terminal-free declaration cannot become a reference group through a binding', () => {
  const doc = document();
  doc.instances[1].ir.nets.EMPTY_REF = { spice_ground: true };
  doc.port_links.push({ from: endpoint('REF', 'top'), to: endpoint('EMPTY_REF', 'top', 'CH') });
  reject(doc, unresolved);
});

test('reject a malformed terminal reference without echoing the referenced string', () => {
  const doc = document();
  doc.instances[0].ir.components[0].terminals['1'] = privateEvidence;
  reject(doc, invalid);
});

test('reject unconfirmed or incomplete IR without exposing source evidence', async (t) => {
  const cases = {
    'provisional status': (ir) => {
      ir.read_status = 'provisional';
    },
    'unconfirmed crossing despite born-digital status': (ir) => {
      ir.observations.wires = [{ id: 'a' }, { id: 'b' }];
      ir.observations.crossings = [
        { id: 'x', wire_a: 'a', wire_b: 'b', resolution: 'ambiguous', reason: privateEvidence },
      ];
      ir.uncertainties = [{ target: 'x', question: privateEvidence }];
    },
    'null terminal assignment': (ir) => {
      ir.components[0].terminals['1'] = null;
    },
    'explicitly unobserved terminal': (ir) => {
      delete ir.components[0].terminals['1'];
      ir.components[0].pins_unobserved = ['1'];
    },
  };
  for (const [name, modify] of Object.entries(cases)) {
    await t.test(name, () => {
      const doc = document();
      const ir = doc.instances[0].ir;
      ir.source.file = privateEvidence;
      modify(ir);
      reject(doc, unresolved);
    });
  }
});
