import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  checkPowerIntegrity,
  compareTerminalReadback,
  exportSpice,
  hashIR,
  resolvePower,
  runERC,
  topologyFingerprint,
  validateIRLifecycle,
} from '../../src/core/index.js';
import { renderSchematic } from '../../src/render/index.js';

const fixture = () =>
  JSON.parse(readFileSync(new URL('../fixtures/sn74hc00n-quad.ir.json', import.meta.url), 'utf8'));

// Pin roles from TI's SN74HC00 PDIP pin table; network assignments are a
// separate author-defined circuit, not an application circuit from the datasheet.
const units = {
  A: { A: '1', B: '2', Y: '3' },
  B: { A: '4', B: '5', Y: '6' },
  C: { A: '9', B: '10', Y: '8' },
  D: { A: '12', B: '13', Y: '11' },
};
const expectedNets = {
  IN_A: ['1'],
  IN_B: ['2'],
  IN_C: ['5'],
  IN_D: ['10'],
  IN_E: ['13'],
  Y1: ['3', '4'],
  Y2: ['6', '9'],
  Y3: ['8', '12'],
  OUT: ['11'],
  GND: ['7'],
  VCC: ['14'],
};
const groups = () =>
  Object.entries(expectedNets).map(([net, pins]) => ({
    terminals: pins.map((pin) => ['U1', pin]),
    referenceGround: net === 'GND',
  }));

test('T08 four NAND units use one physical 14-pin package and one shared power pair', () => {
  const ir = fixture();
  assert.equal(ir.components.length, 1);
  const [ic] = ir.components;
  assert.equal(ic.id, 'U1');
  assert.equal(ic.type, 'logic_basic.nand');
  assert.equal(ic.value, 'SN74HC00N');
  assert.deepEqual(ic.package_units, units);
  assert.deepEqual(ic.power_unit_connections, { 7: 'GND', 14: 'VCC' });
  assert.deepEqual(ic.required_supply_pins, ['7', '14']);
  assert.deepEqual(Object.keys(ic.power_terminals ?? {}), []);
  assert.deepEqual(
    [...Object.keys(ic.terminals), ...Object.keys(ic.power_unit_connections)]
      .map(Number)
      .sort((a, b) => a - b),
    Array.from({ length: 14 }, (_, i) => i + 1),
  );
  const { topology } = validateIRLifecycle(ir);
  assert.equal(topology.groups.length, 11);
  assert.deepEqual(topology.ambiguous_crossings, []);
  assert.deepEqual(
    Object.fromEntries(
      topology.groups.map(({ net_labels, pins }) => {
        assert.equal(net_labels.length, 1);
        return [net_labels[0], pins];
      }),
    ),
    Object.fromEntries(
      Object.entries(expectedNets).map(([net, pins]) => [
        net,
        pins.map((pin) => `U1.${pin}`).sort(),
      ]),
    ),
  );
  assert.equal(compareTerminalReadback(ir, groups()).matches, true);
  assert.equal(runERC(ir).valid, true);
});

test('T08 display choices retain the shared supply in IR, without claiming rendering', () => {
  const ir = fixture();
  const before = structuredClone(ir);
  const fingerprint = topologyFingerprint(ir);
  const hash = hashIR(ir);
  for (const supply_pins of ['show', 'hide']) {
    for (const shared_power_unit of ['inline', 'separate']) {
      const report = resolvePower(
        {
          diagram_context: 'engineering_schematic',
          device_class: 'independently_powered_ic',
          device_kind: 'logic_gate_ic',
        },
        { supply_pins, shared_power_unit },
      );
      assert.equal(report.display.supply_pins, supply_pins);
      assert.equal(report.display.shared_power_unit, shared_power_unit);
      assert.deepEqual(checkPowerIntegrity(ir, report), []);
      assert.equal(compareTerminalReadback(ir, groups()).matches, true);
      assert.equal(topologyFingerprint(ir), fingerprint);
      assert.equal(hashIR(ir), hash);
    }
  }
  assert.deepEqual(ir, before);
});

test('T08 an incomplete or contradictory shared VCC mapping stays invalid', () => {
  const incomplete = fixture();
  delete incomplete.components[0].power_unit_connections['14'];
  assert.ok(
    runERC(incomplete).findings.some(
      ({ code, message }) => code === 'POWER_INTEGRITY' && message.includes('14 not mapped'),
    ),
  );
  const conflict = fixture();
  conflict.components[0].power_terminals = { 14: 'GND' };
  const erc = runERC(conflict);
  assert.equal(erc.valid, false);
  assert.ok(
    erc.findings.some(
      ({ code, message }) =>
        code === 'POWER_INTEGRITY' && message.includes('conflicting supply terminal 14'),
    ),
  );
  assert.throws(() => exportSpice(conflict), /conflicting terminal assignments/);
});

test('T08 a swapped shared supply or omitted supply terminal does not match', () => {
  const swapped = groups();
  const positive = swapped.at(-1);
  const ground = swapped.at(-2);
  [positive.terminals, ground.terminals] = [ground.terminals, positive.terminals];
  assert.equal(compareTerminalReadback(fixture(), swapped).matches, false);
  const omitted = compareTerminalReadback(fixture(), groups().slice(0, -1));
  assert.equal(omitted.matches, false);
  assert.deepEqual(omitted.missingTerminals, [['U1', '14']]);
});

test('T08 fixture remains outside supported render and SPICE models', () => {
  const ir = fixture();
  for (const backend of ['svg', 'circuitikz', 'schemdraw']) {
    assert.throws(() => renderSchematic(ir, { backend }), { code: 'RENDER_UNSUPPORTED' });
    assert.throws(() => renderSchematic(ir, { backend, preset: 'gbt-strict' }), {
      code: 'SYMBOL_UNVERIFIED',
    });
  }
  assert.throws(() => exportSpice(ir), /unsupported component\/model: U1 type=logic_basic\.nand/);
});
