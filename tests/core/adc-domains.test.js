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

test('T10 fixture does not enable rendering, certified glyphs or ADC SPICE models', () => {
  const ir = fixture();
  for (const backend of ['svg', 'circuitikz', 'schemdraw']) {
    assert.throws(() => renderSchematic(ir, { backend }), { code: 'RENDER_UNSUPPORTED' });
    assert.throws(() => renderSchematic(ir, { backend, preset: 'gbt-strict' }), {
      code: 'SYMBOL_UNVERIFIED',
    });
  }
  assert.throws(() => exportSpice(ir), /unsupported component\/model: U1 type=mixed_signal\.adc/);
});
