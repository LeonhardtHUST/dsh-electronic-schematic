import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  compareTerminalReadback,
  exportSpice,
  topologyFingerprint,
  validateIRLifecycle,
} from '../../src/core/index.js';
import { renderSchematic } from '../../src/render/index.js';

const fixture = () =>
  JSON.parse(readFileSync(new URL('../fixtures/mixed-gates.ir.json', import.meta.url), 'utf8'));
const sourceBackends = [
  ['circuitikz', 'tex'],
  ['schemdraw', 'py'],
];
const families = [['IEEE'], ['IEC', 'GB/T'], ['GB/T']];
const overrides = (system, standard) => ({
  preset: 'custom',
  category_overrides: { logic_basic: { system, standard, style: 'rectangular' } },
});
const previews = [
  ['Default', {}, 'IEEE', 'distinctive-shape'],
  ['IEEE Classic', { preset: 'ieee-classic' }, 'IEEE', 'distinctive-shape'],
  ['Custom IEC', overrides('IEC', 'IEC 60617:2026 DB'), 'IEC', 'rectangular'],
  ['Custom GB/T', overrides('GB/T', 'GB/T 4728.12-2022'), 'GB/T', 'rectangular'],
];
const pinGroups = [
  { terminals: [['U1', 'A']], referenceGround: false },
  { terminals: [['U1', 'B']], referenceGround: false },
  {
    terminals: [
      ['U1', 'Y'],
      ['U2', 'A'],
    ],
    referenceGround: false,
  },
  { terminals: [['U2', 'B']], referenceGround: false },
  {
    terminals: [
      ['U2', 'Y'],
      ['R1', '1'],
    ],
    referenceGround: false,
  },
  { terminals: [['R1', '2']], referenceGround: true },
];

test('T03 synthetic mixed source fixture preserves distinct candidate families and six terminal groups', () => {
  const ir = fixture();
  assert.equal(validateIRLifecycle(ir).valid, true);
  assert.deepEqual(
    ir.components.map((component) => component.symbol_origin.candidate_families),
    families,
  );
  assert.equal(compareTerminalReadback(ir, pinGroups).matches, true);
});

function gateBody(svg, id, shape) {
  const match = new RegExp(
    `<g data-component="${id}"[^>]*data-logic-shape="${shape}"[^>]*>([\\s\\S]*?)(?=<g data-component=|</svg>)`,
  ).exec(svg);
  assert.ok(match, `expected ${shape} for ${id}`);
  return match[1];
}

for (const [name, options, system, shape] of previews) {
  test(`T03 ${name} applies the output preset without changing source observations or topology`, () => {
    const ir = fixture();
    const before = structuredClone(ir);
    const result = renderSchematic(ir, { ...options, backend: 'svg' });
    assert.equal(result.format, 'svg');
    assert.equal(result.report.topology_fingerprint, topologyFingerprint(ir));
    assert.equal(result.report.claim_strict_compliance, false);
    assert.equal(result.report.source_execution, 'not-executed');
    for (const component of ir.components.slice(0, 2)) {
      const row = result.report.components.find(({ id }) => id === component.id);
      assert.deepEqual(row.terminals, component.terminals);
      assert.equal(row.symbol_origin.system, system);
      assert.equal(row.logic_shape, shape);
      if (shape === 'rectangular') {
        assert.equal(
          row.symbol_origin.symbol_identifier,
          component.id === 'U1' ? 'S01567' : 'S01566',
        );
        assert.equal(row.symbol_origin.audit, 'pending-per-symbol');
        if (system === 'IEC') {
          assert.equal(row.symbol_origin.standard, 'IEC 60617:2025-06-03 snapshot');
          assert.equal(row.symbol_origin.selected_standard, 'IEC 60617:2026 DB');
        } else {
          assert.equal(row.symbol_origin.standard, 'GB/T 4728.12-2022');
        }
      } else {
        assert.equal(row.symbol_origin.symbol_identifier, undefined);
      }
      const body = gateBody(result.svg, component.id, shape);
      for (const [pin, net] of Object.entries(component.terminals)) {
        const group = new RegExp(
          `<g data-pin="${pin}" data-net="${net}"[^>]*>([\\s\\S]*?)</g>`,
        ).exec(body);
        assert.ok(group, `${component.id}.${pin} visible on ${net}`);
        assert.match(group[1], /<line\b/);
        assert.match(group[1], new RegExp(`>[\\s\\S]*${net}[^<]*</text>`));
      }
      assert.match(body, shape === 'rectangular' ? /<rect\b/ : /<path\b/);
    }
    if (shape === 'rectangular') {
      assert.match(gateBody(result.svg, 'U1', shape), />&amp;<\/text>/);
      assert.match(gateBody(result.svg, 'U2', shape), />≥1<\/text>/);
    }
    assert.deepEqual(ir, before);
    const reinterpreted = structuredClone(ir);
    reinterpreted.components[0].symbol_origin = { candidate_families: ['unknown'] };
    assert.equal(renderSchematic(reinterpreted, { ...options, backend: 'svg' }).svg, result.svg);
  });
}

for (const preset of ['gbt-strict', 'iec-standard']) {
  test(`T03 ${preset} refuses unverified candidate glyphs`, () => {
    const ir = fixture();
    for (const backend of ['svg', 'circuitikz', 'schemdraw']) {
      assert.throws(() => renderSchematic(ir, { backend, preset }), { code: 'SYMBOL_UNVERIFIED' });
    }
  });
}

for (const [label, mutate] of [
  [
    'missing pin',
    (component) => {
      delete component.terminals.B;
    },
  ],
  [
    'unknown pin',
    (component) => {
      component.terminals.B = null;
    },
  ],
  [
    'extra signal pin',
    (component) => {
      component.terminals.C = 'INPUT_C';
    },
  ],
  [
    'physical supply',
    (component) => {
      component.power_terminals = { VCC: 'INPUT_C' };
    },
  ],
  [
    'package identity',
    (component) => {
      component.package_id = 'U1';
    },
  ],
  [
    'named package model',
    (component) => {
      component.value = '74HC08';
    },
  ],
  [
    'SPICE value',
    (component) => {
      component.spice_value = 'gate';
    },
  ],
  [
    'model metadata',
    (component) => {
      component.model = { id: 'unsupported' };
    },
  ],
  [
    'independent supply device class',
    (component) => {
      component.device_class = 'independently_powered_ic';
    },
  ],
]) {
  test(`T03 conceptual gate mapping rejects ${label}`, () => {
    const ir = fixture();
    mutate(ir.components[0]);
    assert.equal(validateIRLifecycle(ir).valid, true);
    for (const backend of ['svg', ...sourceBackends.map(([name]) => name)]) {
      assert.throws(() => renderSchematic(ir, { backend }), { code: 'RENDER_UNSUPPORTED' });
    }
  });
}

test('T03 generic logic device class remains a conceptual preview; powered classes still reject', () => {
  const ir = fixture();
  ir.components[0].device_class = 'logic';
  assert.equal(validateIRLifecycle(ir).valid, true);
  const result = renderSchematic(ir, { backend: 'svg' });
  assert.match(result.svg, /data-component="U1"[^>]*data-logic-shape=/);
  assert.equal(result.report.claim_strict_compliance, false);
  ir.components[0].device_class = 'independently_powered_ic';
  assert.throws(() => renderSchematic(ir), { code: 'RENDER_UNSUPPORTED' });
});

test('T03 Reader logic aliases and generic gate class remain redrawable', () => {
  const ir = fixture();
  ir.components[0].type = 'logic.and';
  ir.components[0].device_class = 'logic_gate';
  ir.components[1].type = 'logic.or';
  ir.components[1].device_class = 'logic_gate';
  assert.equal(validateIRLifecycle(ir).valid, true);
  const result = renderSchematic(ir, {
    backend: 'svg',
    preset: 'default',
    component_overrides: {
      'logic_basic.or': {
        system: 'IEC',
        standard: 'IEC 60617:2026 DB',
        style: 'rectangular',
      },
    },
  });
  assert.match(result.svg, /data-component="U1"[^>]*data-logic-shape="distinctive-shape"/);
  assert.match(result.svg, /data-component="U2"[^>]*data-logic-shape="rectangular"/);
  assert.deepEqual(
    result.report.components.map(({ id, type }) => ({ id, type })),
    [
      { id: 'U1', type: 'logic_basic.and' },
      { id: 'U2', type: 'logic_basic.or' },
      { id: 'R1', type: 'passive.resistor' },
    ],
  );
  for (const [backend] of sourceBackends) {
    const canonical = renderSchematic(fixture(), { backend });
    const aliased = renderSchematic(ir, { backend });
    assert.equal(aliased.source, canonical.source);
  }
});

const gateLabels = [
  ['A: INPUT_A', 'B: INPUT_B', 'Y: GATE_OUT'],
  ['A: GATE_OUT', 'B: INPUT_C', 'Y: OUT'],
];
const expectedGateLabels = (backend) =>
  backend === 'circuitikz'
    ? gateLabels.map((labels) => labels.map((label) => label.replaceAll('_', String.raw`\_`)))
    : gateLabels;

function renameFirstInput(ir, net) {
  ir.nets[net] = ir.nets.INPUT_A;
  delete ir.nets.INPUT_A;
  ir.components[0].terminals.A = net;
}

function assertTexGates(source, family) {
  const lines = source.split('\n');
  for (const [index, kind] of ['and', 'or'].entries()) {
    const declaration = lines.find((line) => line.includes(`(gate_${index})`));
    assert.ok(declaration?.includes(`shape=${family} ${kind} port`), declaration);
    assert.match(declaration, /number inputs=2/);
  }
}

function assertSourceLabels(source, backend, labels) {
  const lines = source.split('\n');
  for (const [index, expectedLabels] of labels.entries()) {
    let previous = -1;
    for (const [pin, label] of expectedLabels.entries()) {
      const anchor =
        backend === 'circuitikz'
          ? `(gate_${index}.${['in 1', 'in 2', 'out'][pin]})`
          : `elm.Dot().at(gate_${index}.${['in1', 'in2', 'out'][pin]})`;
      const side = pin === 2 ? 'right' : 'left';
      const literal = backend === 'circuitikz' ? `{${label}}` : `.label("${label}"`;
      const position = backend === 'circuitikz' ? `node[${side}]` : `loc='${side}'`;
      const current = lines.findIndex(
        (line) => line.includes(anchor) && line.includes(literal) && line.includes(position),
      );
      assert.ok(current > previous, `expected ${anchor} to display ${literal} in A/B/Y order`);
      previous = current;
    }
  }
}

for (const [backend, format] of sourceBackends) {
  for (const preset of ['default', 'ieee-classic']) {
    test(`T03 ${backend} ${preset} generates distinctive AND/OR source in canonical terminal order`, () => {
      const ir = fixture();
      for (const component of ir.components.slice(0, 2)) {
        const { A, B, Y } = component.terminals;
        component.terminals = { Y, B, A };
      }
      const before = structuredClone(ir);
      const result = renderSchematic(ir, { backend, preset });
      assert.equal(result.format, format);
      assert.equal(result.report.backend, backend);
      assert.equal(result.report.source_execution, 'not-executed');
      assert.equal(result.report.topology_fingerprint, topologyFingerprint(ir));
      assert.equal(result.report.claim_strict_compliance, false);
      assert.deepEqual(ir, before);
      for (const [index, row] of result.report.components.slice(0, 2).entries()) {
        assert.equal(row.logic_shape, 'distinctive-shape');
        assert.deepEqual(row.terminals, ir.components[index].terminals);
      }
      if (backend === 'circuitikz') {
        assertTexGates(result.source, 'ieeestd');
      } else {
        assert.match(result.source, /^import schemdraw\.logic as logic$/m);
        assert.match(result.source, /^svg_backend\.config\.text = 'text'$/m);
        assert.match(result.source, /^ +gate_0 = logic\.And\(inputs=2\)/m);
        assert.match(result.source, /^ +gate_1 = logic\.Or\(inputs=2\)/m);
      }
      assertSourceLabels(result.source, backend, expectedGateLabels(backend));
    });
  }

  test(`T03 ${backend} escapes quotes, backslashes and TeX punctuation in gate labels`, () => {
    const ir = fixture();
    const net = String.raw`IN"'\_%{x}&OUT`;
    renameFirstInput(ir, net);
    const { source } = renderSchematic(ir, { backend });
    const escaped =
      backend === 'circuitikz'
        ? String.raw`A: IN"'\textbackslash{}\_\%\{x\}\&OUT`
        : String.raw`A: IN\"'\\_%{x}&amp;OUT`;
    const labels = expectedGateLabels(backend);
    assertSourceLabels(source, backend, [[escaped, ...labels[0].slice(1)], labels[1]]);
    assert.ok(!source.includes(`A: ${net}`));
  });
}

test('T03 Schemdraw logic drawings reject math delimiters in text labels', () => {
  const ir = fixture();
  renameFirstInput(ir, 'IN$OUT$');
  assert.throws(() => renderSchematic(ir, { backend: 'schemdraw' }), {
    code: 'RENDER_UNSUPPORTED',
    message: /labels containing \$/,
  });
});

test('T03 Schemdraw text-mode gate source rejects labels the backend would split', () => {
  for (const separator of ['\n', '\r', '\r\n', '\u0085', '\u2028', '\u2029']) {
    const ir = fixture();
    renameFirstInput(ir, `INPUT${separator}A`);
    const before = structuredClone(ir);
    assert.equal(validateIRLifecycle(ir).valid, true);
    assert.throws(() => renderSchematic(ir, { backend: 'schemdraw' }), {
      code: 'RENDER_UNSUPPORTED',
      message: /single-line labels/u,
    });
    assert.deepEqual(ir, before);
  }
  const ir = fixture();
  const literal = 'A&amp;B<C>';
  renameFirstInput(ir, literal);
  assert.match(renderSchematic(ir, { backend: 'schemdraw' }).source, /A: A&amp;amp;B<C>/u);
});

for (const [name, options] of previews.filter(([, , , shape]) => shape === 'rectangular')) {
  test(`T03 ${name} keeps rectangular gates in CircuiTikZ and fails closed in Schemdraw`, () => {
    const ir = fixture();
    const result = renderSchematic(ir, { ...options, backend: 'circuitikz' });
    assert.equal(result.format, 'tex');
    assert.equal(result.report.source_execution, 'not-executed');
    assert.equal(result.report.claim_strict_compliance, false);
    assertTexGates(result.source, 'european');
    assertSourceLabels(result.source, 'circuitikz', expectedGateLabels('circuitikz'));
    for (const row of result.report.components.filter((row) => row.logic_shape === 'rectangular')) {
      assert.equal(row.symbol_origin.symbol_identifier, undefined);
      assert.equal(row.symbol_origin.selected_standard, undefined);
      assert.equal(row.symbol_origin.standard, options.category_overrides.logic_basic.standard);
    }
    // Schemdraw has no approved rectangular mapping yet; never substitute a distinctive gate.
    assert.throws(() => renderSchematic(ir, { ...options, backend: 'schemdraw' }), {
      code: 'RENDER_UNSUPPORTED',
      message: /rectangular/i,
    });
  });
}

test('T03 unresolved mixed Reader archive and uncertainty-free provisional gates cannot export source', () => {
  const {
    data: { ir: archived },
  } = JSON.parse(
    readFileSync(new URL('../../docs/evidence/reader-mixed/result.json', import.meta.url), 'utf8'),
  );
  assert.equal(archived.read_status, 'provisional');
  assert.ok(archived.uncertainties.length > 0);
  // Dropping the uncertainty list does not promote a Reader result to trusted connectivity.
  const provisional = { ...archived, uncertainties: [] };
  assert.equal(validateIRLifecycle(provisional).valid, true);
  for (const [backend] of sourceBackends) {
    assert.throws(() => renderSchematic(archived, { backend }), {
      code: 'RENDER_UNSUPPORTED',
      message: /unresolved/i,
    });
    assert.throws(() => renderSchematic(provisional, { backend }), { code: 'RENDER_UNSUPPORTED' });
  }
});

test('T03 does not silently replace a requested gate shape or support SPICE', () => {
  const ir = fixture();
  for (const backend of ['svg', ...sourceBackends.map(([backend]) => backend)]) {
    assert.throws(
      () =>
        renderSchematic(ir, { backend, category_overrides: { logic_basic: { style: 'unknown' } } }),
      { code: 'RENDER_UNSUPPORTED' },
    );
  }
  assert.throws(
    () => renderSchematic(ir, overrides('IEC', 'GB/T 4728.12-2022')),
    /not declared as a logic_basic source for IEC/,
  );
  assert.throws(() => exportSpice(ir), /unsupported component\/model/);
});
