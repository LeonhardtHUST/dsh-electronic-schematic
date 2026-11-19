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

test('T09 fixture does not imply renderer, strict glyph or SPICE model support', () => {
  const ir = fixture();
  for (const backend of ['svg', 'schemdraw', 'circuitikz']) {
    assert.throws(() => renderSchematic(ir, { backend }), { code: 'RENDER_UNSUPPORTED' });
    assert.throws(() => renderSchematic(ir, { backend, preset: 'gbt-strict' }), {
      code: 'SYMBOL_UNVERIFIED',
    });
  }
  assert.throws(() => exportSpice(ir), /unsupported component\/model: U1 type=analog\.comparator/);
});
