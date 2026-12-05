import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  compareTerminalReadback,
  exportSpice,
  migrateIR,
  resolvePower,
  runERC,
  topologyFingerprint,
  validateIRLifecycle,
} from '../../src/core/index.js';
import { renderSchematic } from '../../src/render/index.js';

const fixture = () =>
  JSON.parse(
    readFileSync(new URL('../fixtures/ads8681w-domains.ir.json', import.meta.url), 'utf8'),
  );

// TI Table 4-1 pin numbers, with the fixture's explicit REFGND-to-AGND tie.
// These are expected groups, not data extracted from an artifact.
const expectedGroups = () => [
  {
    terminals: [
      ['U1', '1'],
      ['U1', '3'],
    ],
    referenceGround: true,
  },
  ...['2', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13', '14', '15', '16'].map((pin) => ({
    terminals: [['U1', pin]],
    referenceGround: false,
  })),
];

test('T10 ADS8681W has all 16 numbered pins and independent domain roles', () => {
  const ir = fixture();
  assert.equal(ir.components.length, 1);
  const [adc] = ir.components;
  assert.equal(adc.value, 'ADS8681W');
  assert.equal(adc.device_kind, 'adc');
  assert.deepEqual(adc.power_terminals, {
    1: 'AGND',
    3: 'AGND',
    14: 'DVDD',
    15: 'DGND',
    16: 'AVDD',
  });
  assert.deepEqual(adc.terminal_roles, {
    1: 'AGND',
    2: 'VREF',
    3: 'REFGND',
    4: 'REFCAP',
    14: 'DVDD',
    15: 'DGND',
    16: 'AVDD',
  });
  assert.deepEqual(adc.required_supply_pins, ['1', '3', '14', '15', '16']);
  assert.deepEqual(adc.terminals, {
    2: 'VREF',
    4: 'REFCAP',
    5: 'AIN_P',
    6: 'AIN_M',
    7: 'RST',
    8: 'SDI',
    9: 'CONVST_CS',
    10: 'SCLK',
    11: 'SDO_0',
    12: 'ALARM_SDO_1_GPO',
    13: 'RVS',
  });
  assert.equal(ir.nets.AGND.ground_role, 'analog_ground');
  assert.equal(ir.nets.DGND.ground_role, 'digital_ground');
  assert.deepEqual(
    Object.keys(ir.nets).filter((net) => ir.nets[net].spice_ground === true),
    ['AGND'],
  );
  assert.equal(validateIRLifecycle(ir).topology.groups.length, 15);
  assert.equal(runERC(ir).valid, true);
  assert.equal(compareTerminalReadback(ir, expectedGroups()).matches, true);
});

for (const [name, pinA, pinB] of [
  ['analog and digital supplies', '16', '14'],
  ['analog and digital grounds', '1', '15'],
  ['reference and analog supply', '2', '16'],
  ['reference buffer and input/output reference', '4', '2'],
]) {
  test(`T10 comparator detects an unintended merge of ${name}`, () => {
    const groups = expectedGroups();
    const target = groups.find(({ terminals }) => terminals.some(([, pin]) => pin === pinA));
    const source = groups.find(({ terminals }) => terminals.some(([, pin]) => pin === pinB));
    target.terminals.push(...source.terminals);
    const result = compareTerminalReadback(
      fixture(),
      groups.filter((group) => group !== source),
    );
    assert.equal(result.matches, false);
    assert.deepEqual(result.missingTerminals, []);
    assert.deepEqual(result.extraTerminals, []);
  });
}

test('T10 comparator detects a reference ground change without a partition change', () => {
  const groups = expectedGroups();
  groups[0].referenceGround = false;
  groups.find(({ terminals }) => terminals[0][1] === '15').referenceGround = true;
  assert.equal(compareTerminalReadback(fixture(), groups).matches, false);
});

test('T10 migration preserves roles, and the IR fingerprint distinguishes role changes', () => {
  const ir = fixture();
  const before = structuredClone(ir);
  assert.deepEqual(migrateIR(ir).ir, before);
  const fingerprint = topologyFingerprint(ir);
  ir.components[0].terminal_roles['2'] = 'AVDD';
  assert.notEqual(topologyFingerprint(ir), fingerprint);
  // A connectivity-only comparison cannot detect a role change on the same net.
  assert.equal(compareTerminalReadback(ir, expectedGroups()).matches, true);
  ir.components[0].terminal_roles['2'] = 'VREF';
  ir.nets.DGND.ground_role = 'analog_ground';
  assert.notEqual(topologyFingerprint(ir), fingerprint);
});

test('T10 reference visibility is independent of supply visibility and changes no IR', () => {
  const ir = fixture();
  const before = structuredClone(ir);
  const context = { diagram_context: 'mixed_signal', device_kind: 'adc' };
  for (const supply_pins of ['show', 'hide']) {
    assert.equal(resolvePower(context, { supply_pins }).display.reference_voltage_pins, 'show');
    for (const reference_voltage_pins of ['show', 'hide']) {
      const { display } = resolvePower(context, { supply_pins, reference_voltage_pins });
      assert.equal(display.supply_pins, supply_pins);
      assert.equal(display.reference_voltage_pins, reference_voltage_pins);
    }
  }
  assert.deepEqual(ir, before);
});

const adcFindings = (report) => report.findings.filter(({ code }) => code.startsWith('ADC_'));

// Reassign a physical pin together with its observations. This isolates role
// checking from the general rejection of electrical/observation disagreement.
function wirePinTo(ir, pin, net) {
  const [adc] = ir.components;
  const table = Object.hasOwn(adc.terminals, pin) ? adc.terminals : adc.power_terminals;
  table[pin] = net;
  const pinRef = `U1.${pin}`;
  for (const wire of ir.observations.wires) wire.pins = wire.pins.filter((p) => p !== pinRef);
  ir.observations.wires = ir.observations.wires.filter(({ pins }) => pins.length);
  const target = ir.observations.wires.find(({ net_labels }) => net_labels.includes(net));
  if (target) target.pins.push(pinRef);
  else ir.observations.wires.push({ id: `w_rewire_${pin}`, pins: [pinRef], net_labels: [net] });
}

for (const [label, mutate] of [
  [
    'missing role map',
    (adc) => {
      delete adc.terminal_roles;
    },
  ],
  [
    'non-object role map',
    (adc) => {
      adc.terminal_roles = ['VREF'];
    },
  ],
  [
    'missing REFCAP role',
    (adc) => {
      delete adc.terminal_roles['4'];
    },
  ],
  [
    'VREF reclassified as a supply',
    (adc) => {
      adc.terminal_roles['2'] = 'AVDD';
    },
  ],
  [
    'role added on an unrelated pin',
    (adc) => {
      adc.terminal_roles['10'] = 'VREF';
    },
  ],
]) {
  test(`T10 ERC reports ${label} without modifying the IR`, () => {
    const ir = fixture();
    mutate(ir.components[0]);
    const before = structuredClone(ir);
    assert.equal(validateIRLifecycle(ir).valid, true);
    const report = runERC(ir);
    assert.equal(report.valid, false);
    assert.ok(
      adcFindings(report).some(
        ({ code, severity }) => code === 'ADC_PIN_ROLE' && severity === 'error',
      ),
    );
    assert.deepEqual(ir, before);
  });
}

for (const [pin, original, destination] of [
  ['2', 'terminals', 'power_terminals'],
  ['16', 'power_terminals', 'terminals'],
  ['3', 'power_terminals', 'power_unit_connections'],
]) {
  test(`T10 ERC reports ADC pin ${pin} in the wrong terminal table`, () => {
    const ir = fixture();
    const [adc] = ir.components;
    adc[destination] ??= {};
    adc[destination][pin] = adc[original][pin];
    delete adc[original][pin];
    assert.equal(validateIRLifecycle(ir).valid, true);
    assert.ok(
      adcFindings(runERC(ir)).some(
        ({ code, severity }) => code === 'ADC_PIN_MAPPING' && severity === 'error',
      ),
    );
  });
}

for (const [pin, net] of [
  ['16', 'DGND'],
  ['2', 'AGND'],
  ['4', 'DGND'],
  ['4', 'VREF'],
  ['3', 'DGND'],
]) {
  test(`T10 ERC reports the explicit ADC role conflict at ${pin} on ${net}`, () => {
    const ir = fixture();
    wirePinTo(ir, pin, net);
    assert.equal(validateIRLifecycle(ir).valid, true);
    const before = structuredClone(ir);
    for (const diagram_context of ['mixed_signal', 'engineering_schematic']) {
      const report = runERC(ir, { diagram_context });
      assert.equal(report.valid, false);
      assert.ok(
        adcFindings(report).some(
          ({ code, severity }) => code === 'ADC_ROLE_CONFLICT' && severity === 'error',
        ),
      );
    }
    assert.deepEqual(ir, before);
  });
}

test('T10 ERC accepts explicitly shared supplies and grounds without merging pin roles', () => {
  const ir = fixture();
  wirePinTo(ir, '15', 'AGND');
  wirePinTo(ir, '14', 'AVDD');
  assert.equal(validateIRLifecycle(ir).valid, true);
  const before = structuredClone(ir);
  const report = runERC(ir);
  assert.equal(report.valid, true);
  assert.deepEqual(adcFindings(report), []);
  assert.deepEqual(ir, before);
});

test('T10 ERC warns when reference shares a supply without reclassifying or certifying it', () => {
  const ir = fixture();
  wirePinTo(ir, '2', 'DVDD');
  assert.equal(validateIRLifecycle(ir).valid, true);
  const before = structuredClone(ir);
  const report = runERC(ir);
  assert.equal(report.valid, true);
  assert.equal(report.certified, false);
  assert.deepEqual(
    adcFindings(report).map(({ code, severity }) => [code, severity]),
    [['ADC_REFERENCE_SHARES_SUPPLY', 'warning']],
  );
  assert.equal(ir.components[0].terminal_roles['2'], 'VREF');
  assert.deepEqual(ir, before);
});

test('T10 named ADC checks are not inferred from a net label or imposed on other ADCs', () => {
  const ir = fixture();
  const [adc] = ir.components;
  for (const wire of ir.observations.wires) {
    const [net] = wire.net_labels;
    const next = `node_${wire.pins[0].split('.')[1]}`;
    ir.nets[next] = ir.nets[net];
    delete ir.nets[net];
    wire.net_labels = [next];
    for (const pinRef of wire.pins) {
      const pin = pinRef.split('.')[1];
      const table = Object.hasOwn(adc.terminals, pin) ? adc.terminals : adc.power_terminals;
      table[pin] = next;
    }
  }
  assert.equal(validateIRLifecycle(ir).valid, true);
  assert.deepEqual(adcFindings(runERC(ir)), []);
  adc.value = 'other-ADC';
  delete adc.terminal_roles;
  assert.deepEqual(adcFindings(runERC(ir)), []);
});

const preview = (ir, overrides = {}, diagram_context = 'mixed_signal') =>
  renderSchematic(ir, {
    backend: 'svg',
    powerPresentation: { diagram_context, user_settings: overrides },
  });
const svgPins = (svg) => [
  ...svg.matchAll(/<g data-pin="(\d+)" data-net="([^"]+)"[^>]*>([\s\S]*?)<\/g>/g),
];

for (const supply_pins of ['show', 'hide']) {
  for (const reference_voltage_pins of ['show', 'hide']) {
    test(`T10 preview supply=${supply_pins} and reference=${reference_voltage_pins} are independent`, () => {
      const ir = fixture();
      const before = structuredClone(ir);
      const [adc] = ir.components;
      const result = preview(ir, {
        supply_pins,
        reference_voltage_pins,
        power_domain_labels: 'show',
        hidden_power_annotation: 'show',
      });
      const { svg, report } = result;
      const pins = svgPins(svg);
      const expected = { ...adc.terminals, ...(supply_pins === 'show' ? adc.power_terminals : {}) };
      if (reference_voltage_pins === 'hide') delete expected['2'];
      assert.deepEqual(Object.fromEntries(pins.map(([, pin, net]) => [pin, net])), expected);
      assert.equal(pins.length, new Set(pins.map(([, pin]) => pin)).size);
      for (const [, pin, , contents] of pins) {
        assert.match(contents, /<line\b/);
        assert.match(contents, new RegExp(`<text[^>]*>${pin} `));
      }
      const domains = {};
      for (const [, domain, body] of svg.matchAll(
        /<g data-component="U1" data-adc-domain="(\w+)"[^>]*>((?:(?!<g data-component=)[\s\S])*)/g,
      )) {
        (domains[domain] ??= []).push(...svgPins(body).map(([, pin]) => pin));
      }
      assert.deepEqual(domains, {
        analog: ['5', '6'],
        digital: ['7', '8', '9', '10', '11', '12', '13'],
        ...(supply_pins === 'show' ? { power: ['1', '3', '14', '15', '16'] } : {}),
        reference: reference_voltage_pins === 'show' ? ['2', '4'] : ['4'],
      });
      assert.equal(svg.includes('Supply pins hidden'), supply_pins === 'hide');
      assert.equal(
        svg.includes('Reference input/output hidden'),
        reference_voltage_pins === 'hide',
      );
      assert.equal(report.components.length, 1);
      assert.deepEqual(report.components[0].terminals, adc.terminals);
      assert.deepEqual(report.components[0].power_terminals, adc.power_terminals);
      assert.deepEqual(report.components[0].terminal_roles, adc.terminal_roles);
      assert.equal(report.components[0].supply_pins_rendered, supply_pins === 'show');
      assert.equal(
        report.components[0].reference_voltage_pins_rendered,
        reference_voltage_pins === 'show',
      );
      assert.equal(report.topology_fingerprint, topologyFingerprint(ir));
      assert.equal(report.claim_strict_compliance, false);
      assert.deepEqual(ir, before);
    });
  }
}

test('T10 hiding the only visible REFIO terminal also hides its explicit node-zero legend', () => {
  const ir = fixture();
  delete ir.nets.AGND.spice_ground;
  ir.nets.VREF.spice_ground = true; // Synthetic display probe, not a hardware wiring recommendation.
  const before = structuredClone(ir);
  const show = preview(ir, { supply_pins: 'show', reference_voltage_pins: 'show' });
  const hide = preview(ir, { supply_pins: 'show', reference_voltage_pins: 'hide' });
  assert.match(show.svg, /Reference ground \(SPICE node 0\): VREF/u);
  assert.doesNotMatch(hide.svg, /Reference ground \(SPICE node 0\)/u);
  assert.ok(!svgPins(hide.svg).some(([, pin]) => pin === '2'));
  assert.equal(hide.report.components[0].terminals['2'], 'VREF');
  assert.equal(show.report.topology_fingerprint, hide.report.topology_fingerprint);
  assert.deepEqual(ir, before);
});

test('T10 ground-reference policy hides only the node-zero legend, not visible ADC pins', () => {
  const ir = fixture();
  const options = { supply_pins: 'show', reference_voltage_pins: 'show' };
  const defaults = preview(ir, options, 'digital_logic');
  const explicit = preview(ir, { ...options, ground_references: 'show' }, 'digital_logic');
  assert.doesNotMatch(defaults.svg, /data-reference-ground=/u);
  assert.match(explicit.svg, /Reference ground \(SPICE node 0\): AGND/u);
  const pinRows = (svg) => svgPins(svg).map(([markup, pin, net]) => ({ markup, pin, net }));
  const pins = pinRows(defaults.svg);
  assert.equal(pins.length, 16);
  assert.ok(pins.some(({ pin, net }) => pin === '1' && net === 'AGND'));
  assert.deepEqual(pins, pinRows(explicit.svg));
  assert.equal(defaults.report.topology_fingerprint, explicit.report.topology_fingerprint);
});

test('T10 hidden domain captions do not remove terminal roles or net labels', () => {
  const ir = fixture();
  const options = { supply_pins: 'show', reference_voltage_pins: 'show' };
  const labelled = preview(ir, { ...options, power_domain_labels: 'show' });
  const unlabelled = preview(ir, { ...options, power_domain_labels: 'hide' });
  assert.match(labelled.svg, /data-adc-domain-label/);
  assert.doesNotMatch(unlabelled.svg, /data-adc-domain-label/);
  assert.match(unlabelled.svg, /<text[^>]*>[^<]*U1[^<]*ADS8681W[^<]*<\/text>/);
  assert.deepEqual(
    svgPins(unlabelled.svg).map((pin) => pin.slice(1)),
    svgPins(labelled.svg).map((pin) => pin.slice(1)),
  );
  assert.equal(unlabelled.report.topology_fingerprint, labelled.report.topology_fingerprint);
});

for (const context of ['engineering_schematic', 'spice_simulation']) {
  for (const field of ['supply_pins', 'reference_voltage_pins']) {
    test(`T10 ${context} refuses hidden ADC ${field}`, () => {
      assert.throws(
        () =>
          preview(
            fixture(),
            { supply_pins: 'show', reference_voltage_pins: 'show', [field]: 'hide' },
            context,
          ),
        { code: 'RENDER_UNSUPPORTED' },
      );
    });
  }
}

test('T10 preview shows explicit shared networks without merging distinct roles', () => {
  const ir = fixture();
  wirePinTo(ir, '15', 'AGND');
  wirePinTo(ir, '14', 'AVDD');
  const { svg, report } = preview(ir, { supply_pins: 'show' });
  const pairs = Object.fromEntries(svgPins(svg).map(([, pin, net]) => [pin, net]));
  for (const pin of ['1', '3', '15']) assert.equal(pairs[pin], 'AGND');
  for (const pin of ['14', '16']) assert.equal(pairs[pin], 'AVDD');
  assert.equal(report.components[0].terminal_roles['15'], 'DGND');
  assert.equal(report.components[0].terminal_roles['14'], 'DVDD');
});

for (const [name, change] of [
  [
    'incorrect role',
    (ir) => {
      ir.components[0].terminal_roles['2'] = 'AVDD';
    },
  ],
  ['supply short', (ir) => wirePinTo(ir, '16', 'AGND')],
  [
    'unknown ADC',
    (ir) => {
      ir.components[0].value = 'other-ADC';
    },
  ],
  [
    'extra terminal',
    (ir) => {
      ir.components[0].terminals['17'] = 'SCLK';
    },
  ],
]) {
  test(`T10 preview refuses ${name} instead of guessing a pin map`, () => {
    const ir = fixture();
    change(ir);
    assert.equal(validateIRLifecycle(ir).valid, true);
    assert.throws(() => preview(ir), { code: 'RENDER_UNSUPPORTED' });
  });
}

test('T10 strict and external backends remain unsupported for ADC', () => {
  const ir = fixture();
  for (const backend of ['svg', 'circuitikz', 'schemdraw']) {
    if (backend !== 'svg')
      assert.throws(() => renderSchematic(ir, { backend }), { code: 'RENDER_UNSUPPORTED' });
    assert.throws(() => renderSchematic(ir, { backend, preset: 'gbt-strict' }), {
      code: 'SYMBOL_UNVERIFIED',
    });
  }
  assert.throws(() => exportSpice(ir), /unsupported component\/model: U1 type=mixed_signal\.adc/);
});
