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

const renderPreview = (
  ir,
  supply_pins,
  shared_power_unit,
  hidden_power_annotation = 'show',
  diagram_context = 'analog_analysis',
) =>
  renderSchematic(ir, {
    backend: 'svg',
    preset: 'default',
    powerPresentation: {
      diagram_context,
      user_settings: { supply_pins, shared_power_unit, hidden_power_annotation },
    },
  });
function assertVisiblePin(svg, pin, net) {
  const matches = [
    ...svg.matchAll(
      new RegExp(`<g data-pin="${pin}" data-net="([^"]+)"[^>]*>([\\s\\S]*?)</g>`, 'g'),
    ),
  ];
  assert.equal(matches.length, 1, `physical pin ${pin} appears once`);
  assert.equal(matches[0][1], net);
  assert.match(matches[0][2], /<line\b/);
  const texts = [...matches[0][2].matchAll(/<text\b[^>]*>([^<]*)<\/text>/g)].map(
    (match) => match[1],
  );
  assert.ok(texts.includes(net), `pin ${pin} actual net label`);
  assert.ok(
    texts.some((text) => text !== net && text.includes(pin)),
    `pin ${pin} physical label`,
  );
}
for (const shared_power_unit of ['inline', 'separate']) {
  for (const supply_pins of ['show', 'hide']) {
    test(`T08 SVG four units ${shared_power_unit}/${supply_pins} preserve one package and its real pins`, () => {
      const ir = fixture(),
        before = structuredClone(ir),
        fingerprint = topologyFingerprint(ir);
      const result = renderPreview(ir, supply_pins, shared_power_unit);
      assert.equal(result.format, 'svg');
      const unitTags = [...result.svg.matchAll(/<g data-component="U1" data-unit="([^"]+)"/g)].map(
        (match) => match[1],
      );
      assert.deepEqual(unitTags, ['A', 'B', 'C', 'D']);
      // Slice between top-level unit openings, not at the first nested </g>.
      for (const [index, unit] of Object.keys(units).entries()) {
        const start = result.svg.indexOf(`<g data-component="U1" data-unit="${unit}"`);
        const end =
          index < 3
            ? result.svg.indexOf(
                `<g data-component="U1" data-unit="${Object.keys(units)[index + 1]}"`,
              )
            : result.svg.indexOf('<g data-component="U1" data-package-power=');
        const body = result.svg.slice(start, end < start ? undefined : end);
        for (const pin of Object.values(units[unit])) {
          const net = Object.entries(expectedNets).find(([, pins]) => pins.includes(pin))[0];
          assertVisiblePin(body, pin, net);
        }
      }
      const powerGroups = [
        ...result.svg.matchAll(/<g data-component="U1" data-package-power="([^"]+)"/g),
      ].map((match) => match[1]);
      if (supply_pins === 'show') {
        assert.deepEqual(powerGroups, [shared_power_unit]);
        assertVisiblePin(result.svg, '7', 'GND');
        assertVisiblePin(result.svg, '14', 'VCC');
        assert.doesNotMatch(result.svg, />(?:U1: )?Supply pins hidden/);
      } else {
        assert.deepEqual(powerGroups, []);
        assert.doesNotMatch(result.svg, /data-pin="(?:7|14)"/);
        assert.match(result.svg, />(?:U1: )?Supply pins hidden[^<]*</);
      }
      assert.equal(result.report.components.length, 1);
      const [component] = result.report.components;
      assert.equal(component.id, 'U1');
      assert.deepEqual(component.terminals, before.components[0].terminals);
      assert.deepEqual(component.power_unit_connections, { 7: 'GND', 14: 'VCC' });
      assert.deepEqual(component.package_units, units);
      assert.equal(component.supply_pins_rendered, supply_pins === 'show');
      assert.equal(result.report.topology_fingerprint, fingerprint);
      assert.equal(result.report.claim_strict_compliance, false);
      assert.equal(result.report.requires_standards_audit, true);
      assert.equal(topologyFingerprint(ir), fingerprint);
      assert.deepEqual(ir, before);
    });
  }
  test(`T08 SVG ${shared_power_unit} hidden annotation can be omitted`, () => {
    const result = renderPreview(fixture(), 'hide', shared_power_unit, 'hide');
    assert.doesNotMatch(
      result.svg,
      />(?:U1: )?Supply pins hidden|data-pin="(?:7|14)"|data-package-power=/,
    );
  });
}
test('T08 negation circles attach to the four NAND outputs and are not extra pins', () => {
  const { svg, report } = renderPreview(fixture(), 'show', 'separate');
  const bodies = [
    ...svg.matchAll(
      /<g data-component="U1" data-unit="([A-D])"[^>]*>([\s\S]*?)(?=<g data-component=|<\/svg>)/gu,
    ),
  ];
  assert.deepEqual(
    bodies.map(([, unit]) => unit),
    ['A', 'B', 'C', 'D'],
  );
  for (const [, unit, body] of bodies) {
    const outline =
      /<path d="M[\d.]+ ([\d.]+) H([\d.]+) A([\d.]+) \3 0 0 1 \2 ([\d.]+) H[\d.]+ Z"/u.exec(body);
    const bubble = [
      ...body.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)" fill="white"\/>/gu),
    ].filter(([, , , radius]) => Number(radius) > 3);
    assert.ok(outline, `unit ${unit} has an arc-front candidate body`);
    assert.equal(
      bubble.length,
      1,
      `unit ${unit} has one negation circle separate from terminal rings`,
    );
    const [top, arcX, arcRadius, bottom] = outline.slice(1).map(Number);
    const [x, y, radius] = bubble[0].slice(1).map(Number);
    assert.equal(bottom - top, 2 * arcRadius);
    assert.equal(y, (top + bottom) / 2);
    assert.equal(x - radius, arcX + arcRadius);
    const lead = new RegExp(
      `<g data-pin="${units[unit].Y}"[^>]*><line x1="([\\d.]+)" y1="([\\d.]+)" x2="([\\d.]+)" y2="([\\d.]+)"`,
      'u',
    ).exec(body);
    assert.ok(lead, `unit ${unit} has a lead at the physical output pin`);
    const [inner, innerY, outer, outerY] = lead.slice(1).map(Number);
    assert.equal(inner, x + radius);
    assert.ok(outer > inner);
    assert.equal(innerY, y);
    assert.equal(outerY, y);
    assert.equal([...body.matchAll(/data-pin=/gu)].length, 3);
  }
  const { symbol_origin, audit_records } = report.components[0];
  assert.equal(symbol_origin.audit, 'not-registered');
  assert.equal(symbol_origin.standard, null);
  assert.equal(symbol_origin.symbol_identifier, undefined);
  assert.ok(audit_records.includes('device.sn74hc00n.quad-nand'));
});

test('T08 node-zero legend follows the visible shared power unit, not the request alone', () => {
  const ir = fixture();
  const shown = renderPreview(ir, 'show', 'separate');
  const hidden = renderPreview(ir, 'hide', 'separate');
  const engineering = renderPreview(ir, 'hide', 'separate', 'show', 'engineering_schematic');
  for (const result of [shown, engineering]) {
    assertVisiblePin(result.svg, '7', 'GND');
    assert.match(result.svg, /Reference ground \(SPICE node 0\): GND/u);
  }
  assert.doesNotMatch(hidden.svg, /Reference ground \(SPICE node 0\)/u);
  assert.equal(hidden.report.components[0].power_unit_connections['7'], 'GND');
  assert.equal(engineering.report.topology_fingerprint, hidden.report.topology_fingerprint);
});

test('T08 engineering hide requires an explicitly separate rendered power unit', () => {
  const result = renderPreview(fixture(), 'hide', 'separate', 'show', 'engineering_schematic');
  assert.match(result.svg, /data-component="U1" data-package-power="separate"/);
  assertVisiblePin(result.svg, '7', 'GND');
  assertVisiblePin(result.svg, '14', 'VCC');
  assert.equal(result.report.components[0].power_presentation.display.supply_pins, 'hide');
  assert.equal(result.report.components[0].supply_pins_rendered, true);
  assert.throws(() => renderPreview(fixture(), 'hide', 'inline', 'show', 'engineering_schematic'), {
    code: 'RENDER_UNSUPPORTED',
  });
});
for (const [name, mutate] of [
  [
    'missing units',
    (ic) => {
      delete ic.package_units;
    },
  ],
  [
    'swapped input mapping',
    (ic) => {
      ic.package_units.A.A = '2';
      ic.package_units.A.B = '1';
    },
  ],
  [
    'wrong output',
    (ic) => {
      ic.package_units.C.Y = '9';
    },
  ],
  [
    'extra unit',
    (ic) => {
      ic.package_units.E = { A: '1', B: '2', Y: '3' };
    },
  ],
  [
    'wrong package value',
    (ic) => {
      ic.value = 'SN74HC00D';
    },
  ],
  [
    'missing supply',
    (ic) => {
      delete ic.power_unit_connections['14'];
    },
  ],
  [
    'conflicting supply',
    (ic) => {
      ic.power_terminals = { 14: 'GND' };
    },
  ],
]) {
  test(`T08 SVG refuses ${name} instead of guessing physical package connectivity`, () => {
    const ir = fixture();
    mutate(ir.components[0]);
    assert.throws(() => renderPreview(ir, 'show', 'separate'));
  });
}

test('T08 fixture remains outside mechanical render and SPICE models', () => {
  const ir = fixture();
  for (const backend of ['svg', 'circuitikz', 'schemdraw']) {
    if (backend !== 'svg')
      assert.throws(() => renderSchematic(ir, { backend }), { code: 'RENDER_UNSUPPORTED' });
    assert.throws(() => renderSchematic(ir, { backend, preset: 'gbt-strict' }), {
      code: 'SYMBOL_UNVERIFIED',
    });
  }
  assert.throws(() => exportSpice(ir), /unsupported component\/model: U1 type=logic_basic\.nand/);
});
