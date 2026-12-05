import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  compareTerminalReadback,
  exportComponentsCsv,
  exportSpice,
  hashIR,
  resolvePower,
  runERC,
  topologyFingerprint,
  validateIRLifecycle,
} from '../../src/core/index.js';
import { renderSchematic } from '../../src/render/index.js';

const fixture = () =>
  JSON.parse(readFileSync(new URL('../fixtures/lm393p-pullups.ir.json', import.meta.url), 'utf8'));

// Independently transcribed from TI PDIP pin functions and the authored circuit.
// These groups are expectations, not observations from a rendered artifact.
const pairs = {
  OUT_A: [
    ['U1', '1'],
    ['R1', '2'],
  ],
  REF_A: [['U1', '2']],
  IN_A: [['U1', '3']],
  IN_B: [['U1', '5']],
  REF_B: [['U1', '6']],
  OUT_B: [
    ['U1', '7'],
    ['R2', '2'],
  ],
  GND: [['U1', '4']],
  VCC_IC: [['U1', '8']],
  V_PULLUP: [
    ['R1', '1'],
    ['R2', '1'],
  ],
};
const expectedGroups = () =>
  Object.entries(structuredClone(pairs)).map(([net, terminals]) => ({
    terminals,
    referenceGround: net === 'GND',
  }));

test('T09 LM393P retains one comparator package and two external pull-up resistors', () => {
  const ir = fixture();
  assert.equal(ir.components.length, 3);
  const u = ir.components.find(({ id }) => id === 'U1');
  assert.equal(u.value, 'LM393P');
  assert.equal(u.device_kind, 'oc_comparator');
  assert.deepEqual(u.terminals, {
    1: 'OUT_A',
    2: 'REF_A',
    3: 'IN_A',
    5: 'IN_B',
    6: 'REF_B',
    7: 'OUT_B',
  });
  assert.deepEqual(u.power_terminals, { 4: 'GND', 8: 'VCC_IC' });
  assert.deepEqual(u.required_supply_pins, ['4', '8']);
  assert.deepEqual(u.package_units, {
    A: { IN_PLUS: '3', IN_MINUS: '2', OUT: '1' },
    B: { IN_PLUS: '5', IN_MINUS: '6', OUT: '7' },
  });
  for (const [id, out] of [
    ['R1', 'OUT_A'],
    ['R2', 'OUT_B'],
  ]) {
    const r = ir.components.find((c) => c.id === id);
    assert.equal(r.type, 'passive.resistor');
    assert.equal(r.spice_value, '4.7k');
    assert.deepEqual(r.terminals, { 1: 'V_PULLUP', 2: out });
  }
  const { topology } = validateIRLifecycle(ir);
  assert.equal(topology.groups.length, 9);
  assert.deepEqual(topology.ambiguous_crossings, []);
  assert.deepEqual(Object.keys(ir.nets).sort(), Object.keys(pairs).sort());
  assert.equal(compareTerminalReadback(ir, expectedGroups()).matches, true);
  assert.equal(runERC(ir).valid, true);
});

for (const diagram_context of ['analog_analysis', 'engineering_schematic']) {
  test(`T09 ${diagram_context} supply visibility does not control external pull-ups`, () => {
    const ir = fixture();
    const before = structuredClone(ir);
    const hash = hashIR(ir);
    const fingerprint = topologyFingerprint(ir);
    const csv = exportComponentsCsv(ir);
    assert.match(csv, /R1,passive\.resistor,[^\r\n]*V_PULLUP[^\r\n]*OUT_A/);
    assert.match(csv, /R2,passive\.resistor,[^\r\n]*V_PULLUP[^\r\n]*OUT_B/);
    assert.match(csv, /U1,analog\.comparator,[^\r\n]*VCC_IC/);
    const context = {
      diagram_context,
      device_class: 'independently_powered_ic',
      device_kind: 'oc_comparator',
    };
    for (const supply_pins of ['show', 'hide']) {
      const normal = resolvePower(context, { supply_pins });
      assert.equal(normal.display.supply_pins, supply_pins);
      assert.equal(normal.display.external_pullups, 'show');
      const hidden = resolvePower(context, { supply_pins, external_pullups: 'hide-with-note' });
      assert.equal(hidden.display.supply_pins, supply_pins);
      assert.equal(hidden.display.external_pullups, 'hide-with-note');
      assert.ok(hidden.warnings.some((warning) => /visible note/.test(warning)));
      assert.equal(compareTerminalReadback(ir, expectedGroups()).matches, true);
      assert.equal(exportComponentsCsv(ir), csv);
      assert.equal(topologyFingerprint(ir), fingerprint);
      assert.equal(hashIR(ir), hash);
    }
    assert.deepEqual(ir, before);
  });
}

test('T09 merging chip VCC with pull-up rail is detected even without net names', () => {
  const groups = expectedGroups();
  const rail = groups.pop();
  const chipSupply = groups.at(-1);
  chipSupply.terminals.push(...rail.terminals);
  assert.equal(compareTerminalReadback(fixture(), groups).matches, false);
});

test('T09 omitting one external pull-up is detected', () => {
  const groups = expectedGroups();
  for (const group of groups) group.terminals = group.terminals.filter(([id]) => id !== 'R2');
  const result = compareTerminalReadback(fixture(), groups);
  assert.equal(result.matches, false);
  assert.deepEqual(result.missingTerminals, [
    ['R2', '1'],
    ['R2', '2'],
  ]);
});

test('T09 moving a pull-up from the output to the chip rail is detected', () => {
  const groups = expectedGroups();
  const chipSupply = groups.at(-2);
  chipSupply.terminals.push(groups[0].terminals.pop());
  assert.equal(compareTerminalReadback(fixture(), groups).matches, false);
});

function preview(
  ir,
  supply_pins,
  shared_power_unit,
  extras = {},
  diagram_context = 'analog_analysis',
) {
  return renderSchematic(ir, {
    backend: 'svg',
    preset: 'default',
    powerPresentation: {
      diagram_context,
      user_settings: { supply_pins, shared_power_unit, hidden_power_annotation: 'show', ...extras },
    },
  });
}
function pinGroup(svg, pin, net, polarity) {
  const matches = [
    ...svg.matchAll(
      new RegExp(`<g data-pin="${pin}" data-net="([^"]+)"[^>]*>([\\s\\S]*?)</g>`, 'g'),
    ),
  ];
  assert.equal(matches.length, 1, `one visible physical pin ${pin}`);
  assert.equal(matches[0][1], net);
  assert.match(matches[0][2], /<line\b/);
  const texts = [...matches[0][2].matchAll(/<text\b[^>]*>([^<]*)<\/text>/g)].map(
    (match) => match[1],
  );
  assert.ok(texts.includes(net));
  assert.ok(
    texts.some((text) => text !== net && text.includes(pin)),
    `physical pin label ${pin}`,
  );
  if (polarity)
    assert.ok(
      texts.some((text) => text.includes(polarity)),
      `pin ${pin} polarity ${polarity}`,
    );
  return matches[0][2];
}
function pullups(svg) {
  for (const [id, output] of [
    ['R1', 'OUT_A'],
    ['R2', 'OUT_B'],
  ]) {
    const matches = [
      ...svg.matchAll(
        new RegExp(
          `<g data-component="${id}" data-net-1="([^"]+)" data-net-2="([^"]+)"[^>]*>([\\s\\S]*?)</g>`,
          'g',
        ),
      ),
    ];
    assert.equal(matches.length, 1);
    assert.equal(matches[0][1], 'V_PULLUP');
    assert.equal(matches[0][2], output);
    assert.match(matches[0][3], /<line\b/);
    assert.match(matches[0][3], /<rect\b|<path\b/);
    assert.match(matches[0][3], />V_PULLUP</);
    assert.ok(matches[0][3].includes(`>${output}</text>`));
    assert.match(matches[0][3], />4\.7 kΩ</);
  }
}
for (const shared_power_unit of ['inline', 'separate']) {
  for (const supply_pins of ['show', 'hide']) {
    test(`T09 SVG ${shared_power_unit}/${supply_pins} preserves comparator polarity and explicit pullups`, () => {
      const ir = fixture(),
        before = structuredClone(ir),
        fingerprint = topologyFingerprint(ir);
      const result = preview(ir, supply_pins, shared_power_unit);
      assert.equal(result.format, 'svg');
      const units = [...result.svg.matchAll(/<g data-component="U1" data-unit="([^"]+)"/g)].map(
        (match) => match[1],
      );
      assert.deepEqual(units, ['A', 'B']);
      const startA = result.svg.indexOf('<g data-component="U1" data-unit="A"');
      const startB = result.svg.indexOf('<g data-component="U1" data-unit="B"');
      const bodyA = result.svg.slice(startA, startB);
      const bodyB = result.svg.slice(startB);
      pinGroup(bodyA, '3', 'IN_A', '+');
      pinGroup(bodyA, '2', 'REF_A', '−');
      pinGroup(bodyA, '1', 'OUT_A');
      pinGroup(bodyB, '5', 'IN_B', '+');
      pinGroup(bodyB, '6', 'REF_B', '−');
      pinGroup(bodyB, '7', 'OUT_B');
      const power = [
        ...result.svg.matchAll(/<g data-component="U1" data-package-power="([^"]+)"/g),
      ].map((match) => match[1]);
      if (supply_pins === 'show') {
        assert.deepEqual(power, [shared_power_unit]);
        pinGroup(result.svg, '4', 'GND');
        pinGroup(result.svg, '8', 'VCC_IC');
      } else {
        assert.deepEqual(power, []);
        assert.doesNotMatch(result.svg, /data-pin="(?:4|8)"/);
        assert.match(result.svg, />(?:U1: )?Supply pins hidden[^<]*</);
      }
      pullups(result.svg);
      assert.equal(result.report.components.length, 3);
      const component = result.report.components.find(({ id }) => id === 'U1');
      assert.deepEqual(component.terminals, before.components[0].terminals);
      assert.deepEqual(component.power_terminals, { 4: 'GND', 8: 'VCC_IC' });
      assert.deepEqual(component.package_units, before.components[0].package_units);
      assert.equal(component.supply_pins_rendered, supply_pins === 'show');
      assert.equal(component.power_presentation.display.external_pullups, 'show');
      assert.equal(result.report.topology_fingerprint, fingerprint);
      assert.equal(result.report.claim_strict_compliance, false);
      assert.equal(result.report.requires_standards_audit, true);
      assert.equal(topologyFingerprint(ir), fingerprint);
      assert.deepEqual(ir, before);
    });
  }
}
test('T09 LM393P candidate geometry attaches each physical signal lead to its own unit', () => {
  const { svg, report } = preview(fixture(), 'show', 'separate');
  const bodies = [
    ...svg.matchAll(
      /<g data-component="U1" data-unit="([AB])"[^>]*>([\s\S]*?)(?=<g data-component=|<\/svg>)/gu,
    ),
  ];
  assert.deepEqual(
    bodies.map(([, unit]) => unit),
    ['A', 'B'],
  );
  for (const [[, unit, body], pins] of [
    [
      bodies[0],
      [
        ['3', 'IN_A', '+'],
        ['2', 'REF_A', '−'],
        ['1', 'OUT_A', null],
      ],
    ],
    [
      bodies[1],
      [
        ['5', 'IN_B', '+'],
        ['6', 'REF_B', '−'],
        ['7', 'OUT_B', null],
      ],
    ],
  ]) {
    const triangle = /<path d="M([\d.]+) ([\d.]+) V([\d.]+) L([\d.]+) ([\d.]+) Z"/u.exec(body);
    assert.ok(triangle, `unit ${unit} has its own candidate body`);
    const [left, top, bottom, tip, center] = triangle.slice(1).map(Number);
    assert.ok(top < center && center < bottom && left < tip);
    for (const [pin, net, polarity] of pins) {
      const lead = /<line x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)"/u.exec(
        pinGroup(body, pin, net, polarity),
      );
      assert.ok(lead, `unit ${unit} pin ${pin} has a lead`);
      const [inner, y, outer, endY] = lead.slice(1).map(Number);
      assert.equal(y, endY);
      if (!polarity) {
        assert.equal(inner, tip);
        assert.equal(y, center);
        assert.ok(outer > tip);
      } else {
        assert.equal(inner, left);
        assert.ok(outer < left);
        assert.ok(polarity === '+' ? top < y && y < center : center < y && y < bottom);
        const mark = [
          ...body.matchAll(/<text x="([\d.]+)" y="([\d.]+)"[^>]*>([+−])<\/text>/gu),
        ].filter(([, , , mark]) => mark === polarity);
        assert.equal(mark.length, 1);
        const [x, baseline] = mark[0].slice(1, 3).map(Number);
        const halfHeight = baseline < center ? center - top : bottom - center;
        const boundary = left + (tip - left) * (1 - Math.abs(baseline - center) / halfHeight);
        assert.ok(left < x && x < boundary, 'polarity label anchor is inside the triangle');
        assert.ok(Math.abs(baseline - y) <= 5, 'polarity label is next to its input lead');
      }
    }
    assert.match(body, />OC<\/text>/u);
  }
  const { symbol_origin, audit_records } = report.components.find(({ id }) => id === 'U1');
  assert.equal(symbol_origin.audit, 'not-registered');
  assert.equal(symbol_origin.standard, null);
  assert.equal(symbol_origin.symbol_identifier, undefined);
  assert.ok(audit_records.includes('device.lm393p.comparator'));
});

test('T09 SVG engineering hidden supply still renders the separate power unit', () => {
  const result = preview(fixture(), 'hide', 'separate', {}, 'engineering_schematic');
  assert.match(result.svg, /Reference ground \(SPICE node 0\): GND/u);
  assert.match(result.svg, /data-component="U1" data-package-power="separate"/);
  pinGroup(result.svg, '4', 'GND');
  pinGroup(result.svg, '8', 'VCC_IC');
  pullups(result.svg);
  const component = result.report.components.find(({ id }) => id === 'U1');
  assert.equal(component.supply_pins_rendered, true);
  assert.equal(component.power_presentation.display.supply_pins, 'hide');
  assert.throws(() => preview(fixture(), 'hide', 'inline', {}, 'engineering_schematic'), {
    code: 'RENDER_UNSUPPORTED',
  });
});
test('T09 SVG hidden supply annotation can be omitted without removing pullups', () => {
  const result = preview(fixture(), 'hide', 'separate', { hidden_power_annotation: 'hide' });
  assert.doesNotMatch(result.svg, /Supply pins hidden|data-package-power=|data-pin="(?:4|8)"/);
  pullups(result.svg);
});
for (const supply_pins of ['show', 'hide']) {
  test(`T09 SVG ${supply_pins} refuses unverified external-pullup hiding`, () => {
    assert.throws(
      () => preview(fixture(), supply_pins, 'separate', { external_pullups: 'hide-with-note' }),
      { code: 'RENDER_UNSUPPORTED' },
    );
  });
}
for (const [name, mutate] of [
  [
    'missing pin table',
    (ic) => {
      delete ic.package_units;
    },
  ],
  [
    'swapped polarity',
    (ic) => {
      ic.package_units.A.IN_PLUS = '2';
      ic.package_units.A.IN_MINUS = '3';
    },
  ],
  [
    'bad second output',
    (ic) => {
      ic.package_units.B.OUT = '6';
    },
  ],
  [
    'extra unit',
    (ic) => {
      ic.package_units.C = { IN_PLUS: '3', IN_MINUS: '2', OUT: '1' };
    },
  ],
  [
    'wrong package',
    (ic) => {
      ic.value = 'LM393D';
    },
  ],
  [
    'missing supply',
    (ic) => {
      delete ic.power_terminals['8'];
    },
  ],
]) {
  test(`T09 SVG refuses ${name} rather than guessing the package`, () => {
    const ir = fixture();
    mutate(ir.components[0]);
    assert.throws(() => preview(ir, 'show', 'separate'));
  });
}

function markedFixture() {
  const ir = fixture();
  ir.components[0].external_pullup_branches = {
    1: { resistor_id: 'R1', rail_net: 'V_PULLUP' },
    7: { resistor_id: 'R2', rail_net: 'V_PULLUP' },
  };
  return ir;
}
const omit = (ir, extras = {}, context = 'analog_analysis') =>
  preview(ir, 'hide', 'separate', { external_pullups: 'hide-with-note', ...extras }, context);
const omittedReport = [
  {
    component_id: 'U1',
    output_pin: '1',
    resistor_id: 'R1',
    output_net: 'OUT_A',
    rail_net: 'V_PULLUP',
  },
  {
    component_id: 'U1',
    output_pin: '7',
    resistor_id: 'R2',
    output_net: 'OUT_B',
    rail_net: 'V_PULLUP',
  },
];
test('T09 a pull-up note alone does not supply a visible terminal for node zero', () => {
  const ir = markedFixture();
  delete ir.nets.GND.spice_ground;
  ir.nets.V_PULLUP.spice_ground = true; // Synthetic display probe only.
  const shown = preview(ir, 'show', 'separate');
  const omitted = omit(ir);
  assert.match(shown.svg, /Reference ground \(SPICE node 0\): V_PULLUP/u);
  assert.equal(omitted.report.omitted_pullups.length, 2);
  assert.doesNotMatch(omitted.svg, /Reference ground \(SPICE node 0\)/u);
  assert.equal(omitted.report.topology_fingerprint, shown.report.topology_fingerprint);
});

test('T09 explicit branches do not omit anything under default pullup policy', () => {
  const result = preview(markedFixture(), 'show', 'inline');
  pullups(result.svg);
  assert.equal(Object.hasOwn(result.report, 'omitted_pullups'), false);
  assert.doesNotMatch(result.svg, /data-omitted-pullup=/);
});
for (const reverse of [false, true]) {
  for (const hidden_power_annotation of ['show', 'hide']) {
    test(`T09 explicit pullup omission preserves electrical data, reversed=${reverse}, supply-note=${hidden_power_annotation}`, () => {
      const ir = markedFixture();
      if (reverse) {
        for (const r of ir.components.slice(1))
          [r.terminals['1'], r.terminals['2']] = [r.terminals['2'], r.terminals['1']];
        for (const wire of ir.observations.wires)
          wire.pins = wire.pins.map((pin) =>
            pin.startsWith('R')
              ? pin.replace(/\.(1|2)$/, (_, n) => `.${n === '1' ? '2' : '1'}`)
              : pin,
          );
      }
      ir.components.push({
        id: 'R3',
        type: 'passive.resistor',
        device_class: 'passive',
        value: '10 kΩ',
        spice_value: '10k',
        terminals: { 1: 'IN_A', 2: 'REF_A' },
      });
      const before = structuredClone(ir),
        fingerprint = topologyFingerprint(ir),
        csv = exportComponentsCsv(ir),
        hash = hashIR(ir);
      const baseline = preview(ir, 'hide', 'separate', { hidden_power_annotation });
      const result = omit(ir, { hidden_power_annotation });
      assert.doesNotMatch(result.svg, /data-component="R[12]"/);
      assert.match(result.svg, /data-component="R3" data-net-1="IN_A" data-net-2="REF_A"/);
      for (const [id, out] of [
        ['R1', 'OUT_A'],
        ['R2', 'OUT_B'],
      ]) {
        const notes = [
          ...result.svg.matchAll(
            new RegExp(`<g data-omitted-pullup="${id}"[^>]*>([\\s\\S]*?)</g>`, 'g'),
          ),
        ];
        assert.equal(notes.length, 1);
        const texts = [...notes[0][1].matchAll(/<text\b[^>]*>([^<]*)<\/text>/g)]
          .map((match) => match[1])
          .join(' ');
        for (const label of [id, out, 'V_PULLUP']) assert.ok(texts.includes(label));
      }
      assert.equal([...result.svg.matchAll(/data-omitted-pullup=/g)].length, 2);
      assert.deepEqual(result.report.omitted_pullups, omittedReport);
      const electrical = (components) =>
        components.map(({ power_presentation: _powerPresentation, ...component }) => component);
      assert.deepEqual(
        electrical(result.report.components),
        electrical(baseline.report.components),
      );
      assert.equal(result.report.components.length, 4);
      assert.equal(result.report.topology_fingerprint, fingerprint);
      assert.equal(topologyFingerprint(ir), fingerprint);
      assert.equal(hashIR(ir), hash);
      assert.equal(exportComponentsCsv(ir), csv);
      assert.deepEqual(ir, before);
    });
  }
}
for (const [name, mutate] of [
  [
    'missing branch',
    (ir) => {
      delete ir.components[0].external_pullup_branches['7'];
    },
  ],
  [
    'extra branch',
    (ir) => {
      ir.components[0].external_pullup_branches['3'] = { resistor_id: 'R1', rail_net: 'V_PULLUP' };
    },
  ],
  [
    'extra branch field',
    (ir) => {
      ir.components[0].external_pullup_branches['1'].trusted = true;
    },
  ],
  [
    'null declaration',
    (ir) => {
      ir.components[0].external_pullup_branches = null;
    },
  ],
  [
    'array declaration',
    (ir) => {
      ir.components[0].external_pullup_branches = [];
    },
  ],
  [
    'missing resistor',
    (ir) => {
      ir.components[0].external_pullup_branches['1'].resistor_id = 'R_MISSING';
    },
  ],
  [
    'non-resistor reference',
    (ir) => {
      ir.components[0].external_pullup_branches['1'].resistor_id = 'U1';
    },
  ],
  [
    'duplicate resistor reference',
    (ir) => {
      ir.components[0].external_pullup_branches['7'].resistor_id = 'R1';
    },
  ],
  [
    'undeclared rail',
    (ir) => {
      ir.components[0].external_pullup_branches['1'].rail_net = 'UNKNOWN';
    },
  ],
  [
    'wrong branch wiring',
    (ir) => {
      ir.components[1].terminals['2'] = 'IN_A';
    },
  ],
  [
    'chip positive supply as rail',
    (ir) => {
      ir.components[0].external_pullup_branches['1'].rail_net = 'VCC_IC';
      ir.components[1].terminals['1'] = 'VCC_IC';
    },
  ],
  [
    'chip ground as rail',
    (ir) => {
      ir.components[0].external_pullup_branches['1'].rail_net = 'GND';
      ir.components[1].terminals['1'] = 'GND';
    },
  ],
  [
    'other output as rail',
    (ir) => {
      ir.components[0].external_pullup_branches['1'].rail_net = 'OUT_B';
      ir.components[1].terminals['1'] = 'OUT_B';
    },
  ],
  [
    'same output nets',
    (ir) => {
      ir.components[0].terminals['7'] = 'OUT_A';
      ir.components[2].terminals['2'] = 'OUT_A';
    },
  ],
  [
    'extra resistor terminal',
    (ir) => {
      ir.components[1].terminals['3'] = 'IN_A';
    },
  ],
  [
    'duplicate component ID',
    (ir) => {
      ir.components.push(structuredClone(ir.components[1]));
    },
  ],
  [
    'unconfirmed read',
    (ir) => {
      ir.read_status = 'provisional';
    },
  ],
  [
    'unobserved pins',
    (ir) => {
      ir.components[0].pins_unobserved = ['1'];
    },
  ],
  [
    'uncertainty',
    (ir) => {
      ir.uncertainties.push({ id: 'u1', kind: 'unknown', message: 'unresolved observation' });
    },
  ],
]) {
  test(`T09 pullup omission refuses ${name}`, () => {
    const ir = markedFixture();
    mutate(ir);
    const wiringMessages = {
      'wrong branch wiring': 'the resistor must connect the declared rail and output',
      'chip positive supply as rail':
        'the pull-up rail must differ from chip supply and output networks',
      'chip ground as rail': 'the pull-up rail must differ from chip supply and output networks',
      'other output as rail': 'the pull-up rail must differ from chip supply and output networks',
    };
    if (Object.hasOwn(wiringMessages, name)) {
      // Keep authored observations coherent so this exercises the omission planner,
      // rather than an unrelated stale-observation rejection in IR validation.
      for (const wire of ir.observations.wires) {
        wire.pins = wire.pins.filter((pin) => !pin.startsWith('R1.'));
      }
      for (const [pin, net] of Object.entries(ir.components[1].terminals)) {
        const wire = ir.observations.wires.find(({ net_labels }) => net_labels.includes(net));
        assert.ok(wire);
        wire.pins.push(`R1.${pin}`);
      }
      assert.equal(validateIRLifecycle(ir).valid, true);
      assert.throws(
        () => omit(ir),
        (error) => {
          assert.equal(error.code, 'RENDER_UNSUPPORTED');
          assert.ok(error.message.includes(wiringMessages[name]));
          return true;
        },
      );
      return;
    }
    if (name === 'unconfirmed read') {
      assert.equal(validateIRLifecycle(ir).valid, true);
      assert.throws(() => omit(ir), {
        code: 'RENDER_UNSUPPORTED',
        message: /requires determinate analog-analysis preview/,
      });
      return;
    }
    const declarationOnly = [
      'missing branch',
      'extra branch',
      'extra branch field',
      'null declaration',
      'array declaration',
      'missing resistor',
      'non-resistor reference',
      'duplicate resistor reference',
      'undeclared rail',
    ].includes(name);
    if (declarationOnly) {
      assert.equal(
        validateIRLifecycle(ir).valid,
        true,
        'semantic rejection must use structurally valid IR',
      );
      assert.throws(() => omit(ir), { code: 'RENDER_UNSUPPORTED' });
    } else assert.throws(() => omit(ir));
  });
}
for (const context of [
  'engineering_schematic',
  'digital_logic',
  'mixed_signal',
  'spice_simulation',
]) {
  test(`T09 explicit pullup omission refuses context ${context}`, () => {
    assert.throws(() => omit(markedFixture(), {}, context));
  });
}

test('T09 fixture does not imply mechanical backend, strict glyph or SPICE model support', () => {
  const ir = fixture();
  for (const backend of ['svg', 'schemdraw', 'circuitikz']) {
    if (backend !== 'svg')
      assert.throws(() => renderSchematic(ir, { backend }), { code: 'RENDER_UNSUPPORTED' });
    assert.throws(() => renderSchematic(ir, { backend, preset: 'gbt-strict' }), {
      code: 'SYMBOL_UNVERIFIED',
    });
  }
  assert.throws(() => exportSpice(ir), /unsupported component\/model: U1 type=analog\.comparator/);
});
