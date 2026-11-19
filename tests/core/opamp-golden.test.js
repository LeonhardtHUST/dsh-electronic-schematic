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

function visiblePins(svg) {
  const pins = new Map();
  for (const match of svg.matchAll(
    /<g data-pin="([^"]+)" data-net="([^"]+)"[^>]*>([\s\S]*?)<\/g>/g,
  )) {
    assert.ok(!pins.has(match[1]), `duplicate visible pin ${match[1]}`);
    pins.set(match[1], { net: match[2], body: match[3] });
  }
  return pins;
}
function assertPin(pins, pin, net) {
  assert.ok(pins.has(pin), `visible ${pin} group missing`);
  assert.equal(pins.get(pin).net, net);
  assert.match(pins.get(pin).body, /<line\b/);
  assert.match(pins.get(pin).body, new RegExp(`<text\\b[^>]*>${net}</text>`));
}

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
      diagram_context: 'analog_analysis',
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
    assert.match(
      checkPowerIntegrity(ir, { diagram_context: 'engineering_schematic' }).join('\n'),
      /unresolved supply terminal V_MINUS/,
    );
  });

  test(`T02 ${name} SVG draws actual signal polarity and supply terminals without altering connectivity`, () => {
    const ir = load(name),
      original = structuredClone(ir);
    const fingerprint = topologyFingerprint(ir);
    for (const supply_pins of ['show', 'hide']) {
      const result = renderSchematic(ir, {
        preset: 'default',
        backend: 'svg',
        powerPresentation: {
          diagram_context: 'analog_analysis',
          user_settings: { supply_pins, hidden_power_annotation: 'show' },
        },
      });
      assert.equal(result.format, 'svg');
      const pins = visiblePins(result.svg);
      assertPin(pins, 'IN_PLUS', name === 'inverting' ? 'GND' : 'VIN');
      assertPin(pins, 'IN_MINUS', 'FB');
      assertPin(pins, 'OUT', 'VOUT');
      if (supply_pins === 'show') {
        assertPin(pins, 'V_PLUS', 'VCC');
        assertPin(pins, 'V_MINUS', 'VEE');
        assert.doesNotMatch(result.svg, />Supply pins hidden/);
      } else {
        assert.equal(pins.has('V_PLUS'), false);
        assert.equal(pins.has('V_MINUS'), false);
        assert.match(result.svg, />Supply pins hidden[^<]*</);
      }
      const component = result.report.components.find(({ id }) => id === 'U1');
      assert.deepEqual(component.terminals, original.components[0].terminals);
      assert.deepEqual(component.power_terminals, { V_PLUS: 'VCC', V_MINUS: 'VEE' });
      assert.equal(result.report.claim_strict_compliance, false);
      assert.equal(result.report.requires_standards_audit, true);
      assert.ok(
        result.warnings.some((warning) => /unverified|candidate|audit|未核验/i.test(warning)),
      );
      assert.equal(topologyFingerprint(ir), fingerprint);
      assert.deepEqual(ir, original);
    }
  });

  test(`T02 ${name} other non-strict presets still disclose generic unverified SVG`, () => {
    for (const preset of ['custom', 'ieee-classic', 'legacy-textbook']) {
      const result = renderSchematic(load(name), { backend: 'svg', preset });
      assertPin(visiblePins(result.svg), 'IN_PLUS', name === 'inverting' ? 'GND' : 'VIN');
      assert.equal(result.report.claim_strict_compliance, false);
      assert.equal(result.report.requires_standards_audit, true);
      assert.ok(
        result.warnings.some((warning) => /unverified|candidate|audit|未核验/i.test(warning)),
      );
    }
  });

  test(`T02 ${name} hidden annotation follows explicit display policy`, () => {
    const result = renderSchematic(load(name), {
      backend: 'svg',
      preset: 'default',
      powerPresentation: {
        diagram_context: 'analog_analysis',
        user_settings: { supply_pins: 'hide', hidden_power_annotation: 'hide' },
      },
    });
    assert.doesNotMatch(result.svg, />Supply pins hidden/);
    assert.equal(visiblePins(result.svg).has('V_PLUS'), false);
    assert.equal(visiblePins(result.svg).has('V_MINUS'), false);
  });

  test(`T02 ${name} engineering drawing cannot hide supplies without a documented power unit`, () => {
    assert.throws(
      () =>
        renderSchematic(load(name), {
          backend: 'svg',
          preset: 'default',
          powerPresentation: {
            diagram_context: 'engineering_schematic',
            user_settings: { supply_pins: 'hide' },
          },
        }),
      { code: 'RENDER_UNSUPPORTED' },
    );
  });

  for (const pin of ['IN_PLUS', 'IN_MINUS', 'OUT', 'V_PLUS', 'V_MINUS']) {
    for (const failure of ['missing', 'disconnected']) {
      test(`T02 ${name} refuses ${failure} ${pin} instead of inventing a connection`, () => {
        const ir = load(name);
        const table = pin.startsWith('V_')
          ? ir.components[0].power_terminals
          : ir.components[0].terminals;
        if (failure === 'missing') delete table[pin];
        else table[pin] = null;
        // Remove the corresponding observation so the fixture tests required
        // terminal handling rather than merely an unknown observed reference.
        for (const wire of ir.observations.wires)
          wire.pins = wire.pins.filter((ref) => ref !== `U1.${pin}`);
        assert.throws(() => renderSchematic(ir, { backend: 'svg', preset: 'default' }));
      });
    }
  }

  for (const table of ['terminals', 'power_terminals']) {
    test(`T02 ${name} refuses an extra logical pin in ${table}`, () => {
      const ir = load(name);
      ir.components[0][table].EXTRA = 'VCC';
      assert.throws(() => renderSchematic(ir, { backend: 'svg', preset: 'default' }), {
        code: 'RENDER_UNSUPPORTED',
      });
    });
  }

  test(`T02 ${name} Schemdraw source maps real Opamp anchors and separate supply leads`, () => {
    const ir = load(name),
      original = structuredClone(ir);
    const fingerprint = topologyFingerprint(ir);
    for (const supply_pins of ['show', 'hide']) {
      const result = renderSchematic(ir, {
        backend: 'schemdraw',
        preset: 'default',
        powerPresentation: {
          diagram_context: 'analog_analysis',
          user_settings: { supply_pins, hidden_power_annotation: 'show' },
        },
      });
      assert.equal(result.format, 'py');
      const source = result.source;
      assert.match(
        source,
        /opamp_0 = elm\.Opamp\(sign=True, leads=True\)\.at\([^\n]+\)\.right\(\)\.label\(/,
      );
      assert.match(source, /drawing \+= opamp_0\b/);
      // Schemdraw 0.23 in2 is positive and in1 is negative. These literal
      // expectations are independent of input metadata and renderer reports.
      const positive = name === 'inverting' ? 'GND' : 'VIN';
      assert.ok(source.includes(`elm.Dot().at(opamp_0.in2).label("${positive}", loc='left')`));
      assert.ok(source.includes(`elm.Dot().at(opamp_0.in1).label("FB", loc='left')`));
      assert.ok(source.includes(`elm.Dot().at(opamp_0.out).label("VOUT", loc='right')`));
      if (supply_pins === 'show') {
        assert.match(
          source,
          /supply_plus_0 = elm\.Line\(\)\.at\(opamp_0\.vd\)\.up\(\)\.length\(0\.55\)/,
        );
        assert.match(
          source,
          /supply_minus_0 = elm\.Line\(\)\.at\(opamp_0\.vs\)\.down\(\)\.length\(0\.55\)/,
        );
        assert.match(source, /drawing \+= supply_plus_0\b/);
        assert.match(source, /drawing \+= supply_minus_0\b/);
        assert.ok(source.includes(`elm.Dot().at(supply_plus_0.end).label("VCC", loc='top')`));
        assert.ok(source.includes(`elm.Dot().at(supply_minus_0.end).label("VEE", loc='bottom')`));
        assert.doesNotMatch(source, /elm\.Label\(\)[^\n]*Supply pins hidden/);
      } else {
        assert.doesNotMatch(source, /supply_plus_0|supply_minus_0|opamp_0\.vd|opamp_0\.vs/);
        assert.match(source, /elm\.Label\(\)[^\n]*\.label\(['"]Supply pins hidden/);
      }
      const component = result.report.components.find(({ id }) => id === 'U1');
      assert.deepEqual(component.terminals, original.components[0].terminals);
      assert.deepEqual(component.power_terminals, { V_PLUS: 'VCC', V_MINUS: 'VEE' });
      assert.equal(result.report.claim_strict_compliance, false);
      assert.equal(result.report.requires_standards_audit, true);
      assert.equal(topologyFingerprint(ir), fingerprint);
      assert.deepEqual(ir, original);
    }
  });

  test(`T02 ${name} Schemdraw hidden-supply annotation is optional`, () => {
    const result = renderSchematic(load(name), {
      backend: 'schemdraw',
      preset: 'default',
      powerPresentation: {
        diagram_context: 'analog_analysis',
        user_settings: { supply_pins: 'hide', hidden_power_annotation: 'hide' },
      },
    });
    assert.doesNotMatch(result.source, /supply_plus_0|supply_minus_0|opamp_0\.vd|opamp_0\.vs/);
    assert.doesNotMatch(result.source, /elm\.Label\(\)[^\n]*Supply pins hidden/);
  });

  test(`T02 ${name} CircuiTikZ source maps polarity and supply anchors without execution`, () => {
    const ir = load(name),
      original = structuredClone(ir);
    const fingerprint = topologyFingerprint(ir);
    for (const supply_pins of ['show', 'hide']) {
      const result = renderSchematic(ir, {
        backend: 'circuitikz',
        preset: 'default',
        powerPresentation: {
          diagram_context: 'analog_analysis',
          user_settings: { supply_pins, hidden_power_annotation: 'show' },
        },
      });
      assert.equal(result.format, 'tex');
      assert.equal(result.report.source_execution, 'not-executed');
      const source = result.source;
      assert.ok(source.includes('\\draw (2,0) node[op amp, noinv input up](oa0) {};'));
      const positive = name === 'inverting' ? 'GND' : 'VIN';
      assert.ok(source.includes(`\\draw (oa0.+) -- ++(-0.6,0) node[left]{${positive}};`));
      assert.ok(source.includes('\\draw (oa0.-) -- ++(-0.6,0) node[left]{FB};'));
      assert.ok(source.includes('\\draw (oa0.out) -- ++(0.6,0) node[right]{VOUT};'));
      if (supply_pins === 'show') {
        assert.ok(source.includes('\\draw (oa0.up) -- ++(0,0.55) node[above]{VCC};'));
        assert.ok(source.includes('\\draw (oa0.down) -- ++(0,-0.55) node[below]{VEE};'));
        assert.doesNotMatch(source, /\\node\[below\][^\n]*Supply pins hidden/);
      } else {
        assert.doesNotMatch(source, /oa0\.up|oa0\.down/);
        assert.match(
          source,
          /\\node\[below\] at \(2,-?[\d.]+\) \{Supply pins hidden \(connections retained in IR\)\};/,
        );
      }
      assert.doesNotMatch(source, /Ω|\\write18|pdflatex|dvisvgm/);
      assert.ok(
        source.includes(`${name === 'inverting' ? 'RIN' : 'RG'}: 10 k\\ensuremath{\\Omega}`),
      );
      assert.ok(source.includes('RF: 20 k\\ensuremath{\\Omega}'));
      const component = result.report.components.find(({ id }) => id === 'U1');
      assert.deepEqual(component.terminals, original.components[0].terminals);
      assert.deepEqual(component.power_terminals, { V_PLUS: 'VCC', V_MINUS: 'VEE' });
      assert.equal(result.report.claim_strict_compliance, false);
      assert.equal(result.report.requires_standards_audit, true);
      assert.equal(topologyFingerprint(ir), fingerprint);
      assert.deepEqual(ir, original);
    }
  });

  test(`T02 ${name} CircuiTikZ hidden-supply annotation can be omitted`, () => {
    const result = renderSchematic(load(name), {
      backend: 'circuitikz',
      preset: 'default',
      powerPresentation: {
        diagram_context: 'analog_analysis',
        user_settings: { supply_pins: 'hide', hidden_power_annotation: 'hide' },
      },
    });
    assert.doesNotMatch(result.source, /oa0\.up|oa0\.down/);
    assert.doesNotMatch(result.source, /\\node\[below\][^\n]*Supply pins hidden/);
  });

  test(`T02 ${name} does not substitute an unsupported glyph or SPICE model`, () => {
    const ir = load(name);
    for (const backend of ['svg', 'circuitikz', 'schemdraw']) {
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
