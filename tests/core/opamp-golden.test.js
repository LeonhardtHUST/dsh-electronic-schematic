import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  checkPowerIntegrity,
  compareTerminalReadback,
  exportSpice,
  hashIR,
  resolvePower,
  topologyFingerprint,
  validateIRLifecycle,
} from '../../src/core/index.js';
import { renderSchematic } from '../../src/render/index.js';

const load = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/opamp-${name}.ir.json`, import.meta.url), 'utf8'));

// Independent expectations: no network or pin list is derived from the input fixture.
const circuits = {
  inverting: {
    VIN: [['RIN', '1']],
    GND: [['U1', 'IN_PLUS']],
    FB: [
      ['U1', 'IN_MINUS'],
      ['RIN', '2'],
      ['RF', '2'],
    ],
    VOUT: [
      ['U1', 'OUT'],
      ['RF', '1'],
    ],
    VCC: [['U1', 'V_PLUS']],
    VEE: [['U1', 'V_MINUS']],
  },
  noninverting: {
    VIN: [['U1', 'IN_PLUS']],
    GND: [['RG', '2']],
    FB: [
      ['U1', 'IN_MINUS'],
      ['RG', '1'],
      ['RF', '2'],
    ],
    VOUT: [
      ['U1', 'OUT'],
      ['RF', '1'],
    ],
    VCC: [['U1', 'V_PLUS']],
    VEE: [['U1', 'V_MINUS']],
  },
};

for (const [name, expected] of Object.entries(circuits)) {
  const groups = () =>
    Object.entries(expected).map(([net, terminals]) => ({
      terminals: terminals.map((terminal) => [...terminal]),
      referenceGround: net === 'GND',
    }));

  test(`T02 ${name} preserves input polarity, feedback and separated supplies`, () => {
    const ir = load(name);
    const report = validateIRLifecycle(ir);
    assert.deepEqual(report.topology.ambiguous_crossings, []);
    assert.deepEqual(Object.keys(ir.nets).sort(), Object.keys(expected).sort());
    assert.deepEqual(
      Object.fromEntries(
        report.topology.groups.map(({ pins, net_labels }) => {
          assert.equal(net_labels.length, 1);
          return [net_labels[0], pins];
        }),
      ),
      Object.fromEntries(
        Object.entries(expected).map(([net, pins]) => [
          net,
          pins.map((pin) => pin.join('.')).sort(),
        ]),
      ),
    );
    assert.equal(report.topology.groups.length, 6);
    assert.equal(compareTerminalReadback(ir, groups()).matches, true);
  });

  test(`T02 ${name} showing or hiding supply pins leaves IR and source networks intact`, () => {
    const ir = load(name);
    const original = structuredClone(ir);
    const hash = hashIR(ir);
    const fingerprint = topologyFingerprint(ir);
    const context = {
      diagram_context: 'engineering_schematic',
      device_class: 'independently_powered_ic',
    };
    for (const supply_pins of ['show', 'hide']) {
      const presentation = resolvePower(context, { supply_pins });
      assert.equal(presentation.display.supply_pins, supply_pins);
      assert.deepEqual(checkPowerIntegrity(ir, context), []);
      assert.equal(hashIR(ir), hash);
      assert.equal(topologyFingerprint(ir), fingerprint);
      assert.equal(compareTerminalReadback(ir, groups()).matches, true);
    }
    assert.deepEqual(ir, original);
    // Hiding the view cannot substitute for the negative rail connection.
    ir.components.find(({ id }) => id === 'U1').power_terminals.V_MINUS = null;
    assert.match(checkPowerIntegrity(ir, context).join('\n'), /unresolved supply terminal V_MINUS/);
  });

  test(`T02 ${name} does not substitute an unsupported glyph or SPICE model`, () => {
    const ir = load(name);
    for (const backend of ['svg', 'circuitikz', 'schemdraw']) {
      assert.throws(
        () => renderSchematic(ir, { backend, preset: 'default' }),
        /unsupported render component\/model: U1 type=analog\.opamp/,
      );
      assert.throws(() => renderSchematic(ir, { backend, preset: 'gbt-strict' }), {
        code: 'SYMBOL_UNVERIFIED',
      });
    }
    assert.throws(() => exportSpice(ir), /unsupported component\/model: U1 type=analog\.opamp/);
  });
}

test('T02 negative-feedback and positive-input assignments distinguish the variants', () => {
  const groups = Object.entries(circuits.inverting).map(([net, terminals]) => ({
    terminals: terminals.map((terminal) => [...terminal]),
    referenceGround: net === 'GND',
  }));
  const report = compareTerminalReadback(load('noninverting'), groups);
  assert.equal(report.matches, false);
  assert.ok(
    report.missingGroups.some(({ terminals }) =>
      terminals.some(([id, pin]) => id === 'U1' && pin === 'IN_PLUS'),
    ),
  );
});
