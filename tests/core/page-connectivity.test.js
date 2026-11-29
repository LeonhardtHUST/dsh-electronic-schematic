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
