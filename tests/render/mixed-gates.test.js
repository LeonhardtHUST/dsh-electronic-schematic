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
  test(`T03 conceptual preview rejects ${label}`, () => {
    const ir = fixture();
    mutate(ir.components[0]);
    assert.equal(validateIRLifecycle(ir).valid, true);
    assert.throws(() => renderSchematic(ir), { code: 'RENDER_UNSUPPORTED' });
  });
}

test('T03 does not silently replace a requested gate shape or support external backends or SPICE', () => {
  const ir = fixture();
  assert.throws(
    () => renderSchematic(ir, { category_overrides: { logic_basic: { style: 'unknown' } } }),
    { code: 'RENDER_UNSUPPORTED' },
  );
  assert.throws(
    () => renderSchematic(ir, overrides('IEC', 'GB/T 4728.12-2022')),
    /not declared as a logic_basic source for IEC/,
  );
  for (const backend of ['circuitikz', 'schemdraw']) {
    assert.throws(() => renderSchematic(ir, { backend }), { code: 'RENDER_UNSUPPORTED' });
  }
  assert.throws(() => exportSpice(ir), /unsupported component\/model/);
});
