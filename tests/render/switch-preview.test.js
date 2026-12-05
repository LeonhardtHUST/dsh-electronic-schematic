import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { exportSpice, topologyFingerprint, validateIRLifecycle } from '../../src/core/index.js';
import { renderSchematic } from '../../src/render/index.js';
import { measureGeometry } from '../../scripts/audit-glyph-geometry.mjs';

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
  assert.deepEqual(
    report.crossings.map(({ id, resolution }) => ({ id, resolution })),
    [
      { id: 'X1', resolution: 'ambiguous' },
      { id: 'X2', resolution: 'ambiguous' },
    ],
  );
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

test('SPST audit reads the visible net labels in each fixture terminal slot', () => {
  const closed = renderSchematic(syntheticSwitch('closed'), svgOptions).svg;
  const open = renderSchematic(syntheticSwitch('open'), svgOptions).svg;
  const label = /<text x="190" y="\d+"[^>]*>GND<\/text>/u.exec(closed)?.[0];
  assert.ok(label);
  for (const [name, changed] of [
    [
      'visible name differs from attributes',
      closed.replace(label, label.replace('>GND<', '>OUT<')),
    ],
    [
      'self-consistent swapped labels and attributes',
      closed
        .replace('data-net-1="GND" data-net-2="OUT"', 'data-net-1="OUT" data-net-2="GND"')
        .replace(label, label.replace('>GND<', '>OUT<'))
        .replace(/(<text x="510" [^>]*>)OUT(<\/text>)/u, '$1GND$2'),
    ],
    ['correct name on wrong side', closed.replace(label, label.replace('x="190"', 'x="510"'))],
    ['duplicate label', closed.replace(label, label + label)],
  ]) {
    assert.ok(changed !== closed, name);
    const readings = measureGeometry({ switchClosedSvg: changed, switchOpenSvg: open });
    assert.equal(readings.find(({ id }) => id === 'switch.spst.blade').matches, false, name);
    assert.equal(readings.find(({ id }) => id === 'switch.spst.terminals').matches, false, name);
    assert.equal(readings.find(({ id }) => id === 'switch.spst.open-blade').matches, true, name);
  }
});

test('SPST geometry cannot be supplied by an uninstantiated definition or non-element text', () => {
  const closed = renderSchematic(syntheticSwitch('closed'), svgOptions).svg;
  const open = renderSchematic(syntheticSwitch('open'), svgOptions).svg;
  const group = /<g\b[^>]*data-component="SW1"[^>]*>[\s\S]*?<\/g>/u.exec(closed)?.[0];
  assert.ok(group);
  for (const hidden of [
    `<defs><defs />${group}</defs>`,
    `<symbol id="decoy">${group}</symbol>`,
    `<!--${group}-->`,
    `<![CDATA[${group}]]>`,
    `<defs><symbol>${group}</defs></symbol>`,
  ]) {
    const readings = measureGeometry({
      switchClosedSvg: closed.replace(group, hidden),
      switchOpenSvg: open,
    });
    assert.equal(readings.find(({ id }) => id === 'switch.spst.blade').matches, false);
    assert.equal(readings.find(({ id }) => id === 'switch.spst.terminals').matches, false);
    assert.equal(readings.find(({ id }) => id === 'switch.spst.open-blade').matches, true);
  }
  const decoy = `<symbol id="unused" transform="scale(2)">${group}</symbol>`;
  const readings = measureGeometry({
    switchClosedSvg: closed.replace('</svg>', `${decoy}</svg>`),
    switchOpenSvg: open,
  });
  assert.ok(
    readings.filter(({ id }) => id.startsWith('switch.spst.')).every(({ matches }) => matches),
  );
});

test('SPST audit binds the blade, contact rings and outer leads to SW1 and its stated position', () => {
  const closed = renderSchematic(syntheticSwitch('closed'), svgOptions).svg;
  const open = renderSchematic(syntheticSwitch('open'), svgOptions).svg;
  const read = (switchClosedSvg, switchOpenSvg) =>
    measureGeometry({ switchClosedSvg, switchOpenSvg }).filter(({ id }) =>
      id.startsWith('switch.'),
    );
  assert.deepEqual(
    read(closed, open).map(({ actual }) => actual),
    [0, 25, 2],
  );
  for (const [name, invalid] of [
    ['different designator', closed.replace('data-component="SW1"', 'data-component="SW2"')],
    [
      'ring displaced from blade axis',
      closed.replace(/(cx="410" cy=")(\d+)/u, (_, prefix, y) => `${prefix}${Number(y) + 25}`),
    ],
    ['detached external lead', closed.replace('x2="290"', 'x2="288"')],
    [
      'redrawn with different contact span',
      closed
        .replace('cx="290"', 'cx="300"')
        .replace('x2="290"', 'x2="300"')
        .replace('x1="294"', 'x1="304"'),
    ],
    [
      'wrong stated position',
      closed.replace('data-switch-state="closed"', 'data-switch-state="open"'),
    ],
  ]) {
    assert.notEqual(invalid, closed, name);
    const [blade, openBlade, rings] = read(invalid, open);
    assert.equal(blade.matches, false, name);
    assert.equal(rings.matches, false, name);
    assert.equal(openBlade.matches, true, name);
  }
  const [blade, openBlade] = read(closed, open.replace('x2="406"', 'x2="388"'));
  assert.equal(blade.matches, true);
  assert.equal(openBlade.matches, false);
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
