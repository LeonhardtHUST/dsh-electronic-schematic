import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { exportSpice, topologyFingerprint, validateIRLifecycle } from '../../src/core/index.js';
import { renderSchematic } from '../../src/render/index.js';

const archive = new URL('../../docs/evidence/reader-photo/reader.ir.json', import.meta.url);
const svgOptions = { backend: 'svg', preset: 'default' };

// Synthetic and otherwise export-ready, so negative tests reach the model/renderer
// gates rather than being rejected early for the archival photo's uncertainties.
function syntheticSwitch(state) {
  return {
    ir_version: 'schematic-ir/1.0',
    document_id: 'synthetic-spst',
    read_status: 'born-digital',
    source: { kind: 'generated' },
    interpretation: { detected_families: [], crossing_convention: 'unknown' },
    components: [
      {
        id: 'SW1',
        type: 'switch_control.spst',
        device_class: 'switch',
        terminals: { 1: 'GND', 2: 'OUT' },
        state,
      },
    ],
    nets: { GND: { spice_ground: true }, OUT: {} },
    observations: { wires: [], crossings: [] },
  };
}

function switchRow(report, id, state, terminals) {
  const row = report.components.find((component) => component.id === id);
  assert.equal(row?.type, 'switch_control.spst');
  assert.equal(row.switch_state, state);
  assert.deepEqual(row.terminals, terminals);
  assert.equal(row.symbol_origin.audit, 'not-registered');
  assert.equal(row.symbol_origin.system, null);
  assert.equal(row.symbol_origin.standard, null);
}

test('archived reader-photo redraw keeps four terminal nets, both unresolved crossings and all source IR', () => {
  const ir = JSON.parse(readFileSync(archive, 'utf8'));
  const before = structuredClone(ir);
  const fingerprint = topologyFingerprint(ir);
  const { format, report, svg, warnings } = renderSchematic(ir, svgOptions);
  const expected = {
    SW1: { 1: 'N-SW1-JAW', 2: 'N-SW1-PIVOT' },
    SW2: { 1: 'N-SW2-JAW', 2: 'N-SW2-PIVOT' },
  };
  assert.equal(format, 'svg');
  assert.deepEqual(
    Object.keys(ir.nets).sort(),
    Object.values(expected).flatMap(Object.values).sort(),
  );
  assert.deepEqual(report.components.map(({ id }) => id).sort(), Object.keys(expected));
  for (const [id, terminals] of Object.entries(expected)) {
    switchRow(report, id, 'open', terminals);
    assert.match(svg, new RegExp(`data-component="${id}"`));
    for (const net of Object.values(terminals)) assert.match(svg, new RegExp(`>${net}</text>`));
  }
  assert.deepEqual(report.unresolved_crossings, ['X1', 'X2']);
  assert.deepEqual(report.crossings, [
    { id: 'X1', resolution: 'ambiguous' },
    { id: 'X2', resolution: 'ambiguous' },
  ]);
  for (const id of report.unresolved_crossings) assert.ok(svg.includes(`${id}: ambiguous`));
  assert.match(svg, /UNRESOLVED CONNECTIVITY/);
  assert.ok(warnings.some((warning) => /candidate symbols/i.test(warning)));
  assert.ok(warnings.some((warning) => /SPST candidate.*mechanical linkage/i.test(warning)));
  assert.ok(warnings.some((warning) => /unresolved connectivity/i.test(warning)));
  assert.equal(report.source_execution, 'not-executed');
  assert.equal(report.claim_strict_compliance, false);
  assert.equal(report.requires_standards_audit, true);
  assert.equal(report.electrical_netlist_unchanged, true);
  assert.equal(report.topology_fingerprint, fingerprint);
  assert.deepEqual(ir, before);
  assert.throws(() => exportSpice(ir), /unresolved crossings: X1, X2/);
});

test('an explicit open or closed switch draws the blade clear of or touching the contact without merging nets', () => {
  for (const state of ['open', 'closed']) {
    const ir = syntheticSwitch(state);
    const before = structuredClone(ir);
    const { svg, report } = renderSchematic(ir, svgOptions);
    switchRow(report, 'SW1', state, { 1: 'GND', 2: 'OUT' });
    assert.equal(report.topology_fingerprint, topologyFingerprint(before));
    assert.deepEqual(ir, before);
    const group = /(<g\b[^>]*data-component="SW1"[^>]*>)([\s\S]*?)<\/g>/.exec(svg);
    assert.ok(group);
    assert.ok(group[1].includes(`data-switch-state="${state}"`));
    assert.match(group[1], /data-net-1="GND" data-net-2="OUT"/);
    // The two interior rings are generic preview geometry, not S00227 strokes.
    // Read back the actual blade endpoints relative to those contact rings.
    const rings = [...group[2].matchAll(/<circle cx="(\d+)" cy="(\d+)" r="(\d+)"/g)]
      .map((match) => match.slice(1).map(Number))
      .sort(([left], [right]) => left - right);
    assert.equal(rings.length, 4, 'two external terminals and two interior contact rings');
    const [, [left, axis, leftRadius], [right, rightY, rightRadius]] = rings;
    assert.equal(rightY, axis);
    const segments = [
      ...group[2].matchAll(/<line x1="(\d+)" y1="(\d+)" x2="(\d+)" y2="(\d+)"/g),
    ].map((match) => match.slice(1).map(Number));
    const blades = segments.filter(([x1, , x2]) => x1 > left && x2 < right);
    assert.equal(blades.length, 1);
    assert.deepEqual(blades[0].slice(0, 3), [left + leftRadius, axis, right - rightRadius]);
    const tipY = blades[0][3];
    if (state === 'open') assert.ok(tipY < axis - rightRadius);
    else assert.equal(tipY, axis);
  }
});

for (const [label, mutate] of [
  ['missing state', (component) => delete component.state],
  ['unknown state', (component) => (component.state = 'unknown')],
  ['noncanonical state', (component) => (component.state = 'OPEN')],
  ['missing terminal', (component) => delete component.terminals['2']],
  ['unknown terminal net', (component) => (component.terminals['2'] = null)],
  ['extra terminal', (component) => (component.terminals['3'] = 'OUT')],
  ['wrong terminal names', (component) => (component.terminals = { A: 'GND', B: 'OUT' })],
  ['unobserved terminal', (component) => (component.pins_unobserved = ['3'])],
  ['model metadata', (component) => (component.model = { id: 'switch-model' })],
  ['package identity', (component) => (component.package_id = 'SWPKG')],
  ['SPICE value', (component) => (component.spice_value = 'switch-model')],
  ['power terminal', (component) => (component.power_terminals = { VCC: 'OUT' })],
  ['power unit connection', (component) => (component.power_unit_connections = { VCC: 'OUT' })],
]) {
  test(`SPST generic SVG candidate rejects ${label}`, () => {
    const ir = syntheticSwitch('open');
    mutate(ir.components[0]);
    assert.equal(validateIRLifecycle(ir).valid, true);
    assert.throws(() => renderSchematic(ir, svgOptions), { code: 'RENDER_UNSUPPORTED' });
  });
}

for (const state of ['open', 'closed']) {
  test(`${state} SPST remains unavailable to strict SVG, mechanical source and SPICE`, () => {
    const ir = syntheticSwitch(state);
    ir.components[0].symbol_origin = { candidate_families: ['GB/T'], audit: 'verified' };
    assert.equal(validateIRLifecycle(ir).valid, true);
    for (const preset of ['gbt-strict', 'iec-standard']) {
      assert.throws(() => renderSchematic(ir, { backend: 'svg', preset }), {
        code: 'SYMBOL_UNVERIFIED',
      });
    }
    for (const backend of ['circuitikz', 'schemdraw']) {
      // Call source generation only; no backend executor is involved.
      assert.throws(() => renderSchematic(ir, { backend }), { code: 'RENDER_UNSUPPORTED' });
    }
    assert.throws(
      () => exportSpice(ir),
      /unsupported component\/model: SW1 type=switch_control\.spst/,
    );
  });
}
