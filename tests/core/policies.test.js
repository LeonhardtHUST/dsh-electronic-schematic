import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  resolvePreset,
  resolveProfile,
  selectSymbol,
  resolvePower,
  checkPowerIntegrity,
  crossingGlyph,
} from '../../src/core/index.js';
import { loadRegistry } from '../../src/core/data.js';
const symbol = (element, preset = 'default', options = {}) =>
  resolvePreset(preset, { element, ...options });

for (const [element, preset, field, value] of [
  ['logic_basic.and', 'default', 'system', 'IEEE'],
  ['passive.resistor', 'default', 'standard', 'GB/T 4728.4-2018'],
  ['analog.opamp', 'default', 'system', 'GB/T'],
  ['logic_sequential.d_flip_flop', 'default', 'system', 'IEEE'],
  ['logic_basic.and', 'iec-standard', 'standard', 'IEC 60617:2026 DB'],
  ['logic_basic.and', 'gbt-strict', 'audit', 'pending-per-symbol'],
])
  test(`preset ${preset} ${element} ${field}`, () =>
    assert.equal(symbol(element, preset)[field], value));
test('component overrides win over category overrides', () => {
  const result = symbol('passive.resistor', 'custom', {
    category_overrides: { passive: { system: 'IEC', standard: 'IEC 60617:2026 DB' } },
    component_overrides: { 'passive.resistor': { system: 'IEEE', standard: 'IEEE/ANSI 315-1975' } },
  });
  assert.equal(result.system, 'IEEE');
  assert.equal(result.compliance, 'hybrid-custom');
});
test('preset profiles inherit independently without mutation or certification', () => {
  const profile = resolvePreset('default');
  assert.equal(profile.system_default, 'GB/T');
  profile.categories.logic_basic.system = 'fake';
  assert.equal(resolvePreset('default').categories.logic_basic.system, 'IEEE');
  assert.equal(resolvePreset('gbt-strict').compliance, 'candidate-strict-requires-audit');
  // The Host passes `element: undefined` when a request omits the optional element.
  assert.equal(resolvePreset('default', { element: undefined }).system_default, 'GB/T');
});
test('unknown symbols, systems, standards, presets and inheritance cycles fail', () => {
  for (const element of [
    'passive.foobar',
    'unknown.x',
    'resistor',
    'constructor.x',
    'passive.constructor',
  ])
    assert.throws(() => symbol(element));
  for (const preset of ['none', '__proto__', 'constructor', 'toString'])
    assert.throws(() => resolvePreset(preset));
  assert.throws(() =>
    symbol('passive.resistor', 'custom', {
      component_overrides: { 'passive.resistor': { system: 'fake' } },
    }),
  );
  assert.throws(() =>
    symbol('passive.resistor', 'custom', {
      component_overrides: { 'passive.resistor': { standard: 'wrong' } },
    }),
  );
  assert.throws(
    () => resolveProfile({ presets: { a: { extends: 'b' }, b: { extends: 'a' } } }, 'a'),
    /cyclic/,
  );
  assert.throws(
    () =>
      selectSymbol(
        loadRegistry('standards'),
        loadRegistry('presets'),
        'default',
        'passive.resistor',
        JSON.parse('{"component_overrides":{"__proto__":{}}}'),
      ),
    /unsafe/,
  );
});
const power = (diagram_context, device_kind, extra = {}) =>
  resolvePower({ diagram_context, device_kind, ...extra });
test('logic hides IC supply but preserves pullups and semantics', () => {
  const result = power('digital_logic', 'logic_gate_ic');
  assert.equal(result.display.supply_pins, 'hide');
  assert.equal(result.display.supply_rails, 'hide');
  assert.equal(result.electrical_netlist_unchanged, true);
  assert.equal(power('digital_logic', 'od_gate_ic').display.external_pullups, 'show');
});
test('analog annotations and mixed-signal VREF remain independent', () => {
  assert.equal(power('analog_analysis', 'opamp').display.hidden_power_annotation, 'show');
  const result = power('mixed_signal', 'adc');
  assert.equal(result.display.supply_pins, 'hide');
  assert.equal(result.display.reference_voltage_pins, 'show');
  assert.equal(power('mixed_signal', 'opamp').display.reference_voltage_pins, 'not-applicable');
});
test('pullup hiding requires note and explicit setting', () => {
  assert.match(
    power('digital_logic', 'oc_gate_ic', { user_settings: { external_pullups: 'hide-with-note' } })
      .warnings[0],
    /pull-up/,
  );
});
test('passives and discrete transistors do not acquire fictitious supply pins', () => {
  assert.equal(
    power('engineering_schematic', 'resistor', { device_class: 'passive' }).display.supply_pins,
    'not-applicable',
  );
  const result = power('analog_analysis', 'discrete_bjt', { device_class: 'signal_path_powered' });
  assert.equal(result.display.supply_pins, 'not-applicable');
  assert.equal(result.display.supply_rails, 'show');
});
test('power settings precedence and context-specific warnings', () => {
  const context = {
    diagram_context: 'analog_analysis',
    user_settings: { supply_pins: 'show' },
    instance_overrides: { supply_pins: 'hide' },
  };
  assert.equal(resolvePower(context).display.supply_pins, 'hide');
  assert.equal(resolvePower(context, { supply_pins: 'show' }).display.supply_pins, 'show');
  assert.ok(
    power('ac_small_signal', 'discrete_mosfet', {
      device_class: 'signal_path_powered',
    }).warnings.some((s) => s.includes('derived')),
  );
  for (const c of ['engineering_schematic', 'spice_simulation'])
    assert.ok(resolvePower(c, { supply_pins: 'hide' }).warnings.length);
});
test('invalid power context, class, setting, and choice fail', () => {
  assert.throws(() => resolvePower('unknown'), /diagram_context/);
  assert.throws(() => resolvePower({ device_class: 'unknown' }), /device_class/);
  assert.throws(() => resolvePower('digital_logic', { unknown: 'hide' }), /unknown power setting/);
  assert.throws(() => resolvePower('digital_logic', { supply_pins: 'not-a-mode' }), /invalid/);
});
test('engineering supplies are checked even if visually hidden', () => {
  const ir = JSON.parse(
    readFileSync(
      new URL('../../spec/dsh-schematic-spec/src/schematic_ir.example.json', import.meta.url),
      'utf8',
    ),
  );
  assert.deepEqual(checkPowerIntegrity(ir, { diagram_context: 'engineering_schematic' }), []);
  delete ir.components[0].power_terminals;
  assert.ok(checkPowerIntegrity(ir, { diagram_context: 'engineering_schematic' }).length);
  assert.deepEqual(checkPowerIntegrity(ir, { diagram_context: 'digital_logic' }), []);
});
test('ideal SPICE models may explicitly have no supply requirements', () => {
  assert.deepEqual(
    checkPowerIntegrity(
      {
        components: [
          {
            id: 'AMP1',
            device_class: 'independently_powered_ic',
            spice_model_requires_supply: false,
          },
        ],
        nets: {},
      },
      { diagram_context: 'spice_simulation' },
    ),
    [],
  );
  assert.ok(
    checkPowerIntegrity(
      {
        components: [
          {
            id: 'U1',
            device_class: 'independently_powered_ic',
            power_unit_connections: { VCC: 'VCC' },
            required_supply_pins: ['VCC', 'VSS'],
          },
        ],
        nets: { VCC: {} },
      },
      { diagram_context: 'engineering_schematic' },
    ).some((s) => s.includes('VSS')),
  );
});
const suppliedIC = () => ({
  components: [
    {
      id: 'U1',
      device_class: 'independently_powered_ic',
      power_terminals: { VCC: 'POS', VSS: 'NEG' },
      power_unit_connections: {},
      required_supply_pins: ['VCC', 'VSS'],
    },
  ],
  nets: { POS: {}, NEG: {}, OTHER: {} },
});
for (const diagram_context of ['engineering_schematic', 'spice_simulation']) {
  for (const [inline, unit] of [
    ['POS', 'OTHER'],
    [null, 'POS'],
    ['POS', null],
  ]) {
    test(`${diagram_context} reports conflicting VCC across power maps ${inline}/${unit}`, () => {
      const ir = suppliedIC();
      ir.components[0].power_terminals.VCC = inline;
      ir.components[0].power_unit_connections.VCC = unit;
      const before = structuredClone(ir);
      const issues = checkPowerIntegrity(ir, { diagram_context });
      assert.ok(issues.some((issue) => issue.includes('conflicting supply terminal VCC')));
      assert.deepEqual(ir, before);
    });
  }
  test(`${diagram_context} accepts split supply maps and identical shared assignments`, () => {
    const ir = suppliedIC();
    delete ir.components[0].power_terminals.VSS;
    ir.components[0].power_unit_connections.VSS = 'NEG';
    const before = structuredClone(ir);
    assert.deepEqual(checkPowerIntegrity(ir, { diagram_context }), []);
    assert.deepEqual(ir, before);
    ir.components[0].power_unit_connections.VCC = 'POS';
    assert.deepEqual(checkPowerIntegrity(ir, { diagram_context }), []);
  });
  for (const table of ['power_terminals', 'power_unit_connections']) {
    for (const bad of [[], 'VCC', null]) {
      test(`${diagram_context} reports invalid ${table} container ${JSON.stringify(bad)} without throwing`, () => {
        const ir = suppliedIC();
        ir.components[0][table] = bad;
        const before = structuredClone(ir);
        const issues = checkPowerIntegrity(ir, { diagram_context });
        assert.ok(Array.isArray(issues));
        assert.ok(issues.some((issue) => issue.includes(`invalid ${table} mapping`)));
        assert.deepEqual(ir, before);
      });
    }
    for (const bad of ['', '   ', 'UNDECLARED', 42, false, {}, [], null]) {
      test(`${diagram_context} reports invalid ${table} network ${JSON.stringify(bad)} without throwing`, () => {
        const ir = suppliedIC();
        ir.components[0][table] = { VCC: bad };
        const before = structuredClone(ir);
        assert.ok(
          checkPowerIntegrity(ir, { diagram_context }).some((issue) =>
            issue.includes('unresolved supply terminal VCC'),
          ),
        );
        assert.deepEqual(ir, before);
      });
    }
  }
  for (const bad of [null, 'VCC', {}, 42, [''], ['  '], [null], [42], ['VCC', {}]]) {
    test(`${diagram_context} reports invalid required_supply_pins ${JSON.stringify(bad)} without throwing`, () => {
      const ir = suppliedIC();
      ir.components[0].required_supply_pins = bad;
      const before = structuredClone(ir);
      assert.ok(
        checkPowerIntegrity(ir, { diagram_context }).some((issue) =>
          issue.includes('invalid required_supply_pins list'),
        ),
      );
      assert.deepEqual(ir, before);
    });
  }
  test(`${diagram_context} permits empty or omitted required_supply_pins with valid supply mappings`, () => {
    const ir = suppliedIC();
    ir.components[0].required_supply_pins = [];
    assert.deepEqual(checkPowerIntegrity(ir, { diagram_context }), []);
    delete ir.components[0].required_supply_pins;
    assert.deepEqual(checkPowerIntegrity(ir, { diagram_context }), []);
  });
}
test('digital teaching and explicit ideal SPICE retain supply exemptions', () => {
  const ir = suppliedIC();
  delete ir.components[0].power_terminals;
  delete ir.components[0].power_unit_connections;
  assert.deepEqual(checkPowerIntegrity(ir, { diagram_context: 'digital_logic' }), []);
  assert.ok(checkPowerIntegrity(ir, { diagram_context: 'spice_simulation' }).length);
  ir.components[0].spice_model_requires_supply = false;
  const before = structuredClone(ir);
  assert.deepEqual(checkPowerIntegrity(ir, { diagram_context: 'spice_simulation' }), []);
  assert.deepEqual(ir, before);
  assert.ok(checkPowerIntegrity(ir, { diagram_context: 'engineering_schematic' }).length);
});

for (const preset of ['default', 'gbt-strict', 'iec-standard', 'ieee-classic'])
  test(`strict crossing profile ${preset} makes no certification claim`, () => {
    assert.equal(crossingGlyph(preset, true).glyph, 'junction_dot');
    assert.equal(crossingGlyph(preset, false).glyph, 'plain_cross');
    assert.equal(crossingGlyph(preset, true).claim_strict_compliance, false);
    assert.equal(crossingGlyph(preset, true).requires_standards_audit, true);
    assert.throws(() => crossingGlyph(preset, false, { historical_override: 'dot_bridge' }));
  });
test('legacy crossing styles are explicit and reject unsupported T disconnection', () => {
  assert.equal(
    crossingGlyph('legacy-textbook', false, { historical_override: 'dot_bridge' }).glyph,
    'jump_bridge',
  );
  assert.equal(
    crossingGlyph('custom', true, { historical_override: 'plain_bridge' }).glyph,
    'plain_cross',
  );
  assert.throws(() => crossingGlyph('default', false, { geometry: 'T' }), {
    code: 'RENDER_UNSUPPORTED',
  });
  assert.throws(() => crossingGlyph('custom', true, { historical_override: 'constructor' }));
  assert.throws(() => crossingGlyph('custom', 'false'));
});
