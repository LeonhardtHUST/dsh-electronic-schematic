import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { validateIR } from '../../src/core/data.js';
import { topologyFingerprint, validateIRLifecycle } from '../../src/core/index.js';
import { exportSpice } from '../../src/core/spice.js';
import { renderSchematic } from '../../src/render/index.js';

const FIXTURE = new URL('../fixtures/rlc-series-parallel.ir.json', import.meta.url);
const IR = JSON.parse(readFileSync(FIXTURE, 'utf8'));
const clone = () => JSON.parse(JSON.stringify(IR));

// Independent hand-written gold values. None of these is derived from the IR,
// a renderer report, or a generated netlist.
const COMPONENTS = [
  {
    id: 'V1',
    type: 'energy.dc_voltage_source',
    pin1: 'VIN',
    pin2: 'GND',
    spice_value: 'DC 10',
    label: 'DC 10',
  },
  {
    id: 'R1',
    type: 'passive.resistor',
    pin1: 'VIN',
    pin2: 'VOUT',
    spice_value: '100',
    label: '100 Ω',
  },
  {
    id: 'L1',
    type: 'passive.inductor',
    pin1: 'VOUT',
    pin2: 'GND',
    spice_value: '10m',
    label: '10 mH',
  },
  {
    id: 'C1',
    type: 'passive.capacitor',
    pin1: 'VOUT',
    pin2: 'GND',
    spice_value: '100n',
    label: '100 nF',
  },
];
const NET_COUNT = 3;
const GROUND_NET = 'GND';
const SPICE_GROUND_NODE = '0';
const GROUND_LEGEND = 'Reference ground (SPICE node 0): ';
function legends(result) {
  const pattern =
    result.format === 'tex'
      ? /^\\node\[anchor=west\] at \(0,(-?[\d.]+)\) \{Reference ground \(SPICE node 0\): ([^{}]*)\};$/gm
      : /^ {4}drawing \+= elm\.Label\(\)\.at\(\(0, (-?[\d.]+)\)\)\.label\("Reference ground \(SPICE node 0\): ([^"]*)", loc='right'\)$/gm;
  return [...result.source.matchAll(pattern)].map((match) => ({
    y: Number(match[1]),
    net: match[2],
  }));
}
const TEX_PRIMITIVES = { V1: 'V', R1: 'R', L1: 'L', C1: 'C' };
const PY_PRIMITIVES = {
  V1: 'SourceV',
  R1: 'ResistorIEC',
  L1: 'Inductor',
  C1: 'Capacitor',
};
const EXPECTED_SPICE = [
  '* dsh-schematic generated from verified IR; models limited to R/C/L/V/I',
  'V1 VIN 0 DC 10',
  'R1 VIN VOUT 100',
  'L1 VOUT 0 10m',
  'C1 VOUT 0 100n',
  '.end',
  '',
].join('\n');

/** Parse a generated netlist into semantic entries without reusing exporter data. */
function parseSpice(netlist) {
  const lines = netlist.split('\n');
  assert.match(lines[0], /^\* /, 'first line is a comment');
  assert.equal(lines.at(-1), '', 'netlist ends with a newline');
  assert.equal(lines.at(-2), '.end', 'netlist ends with .end');
  const elements = [];
  for (const line of lines.slice(1, -2)) {
    const match = /^([A-Za-z][A-Za-z0-9_]*)\s+(\S+)\s+(\S+)\s+(.+)$/.exec(line);
    assert.ok(match, `unexpected SPICE line: ${line}`);
    elements.push({ ref: match[1], node1: match[2], node2: match[3], value: match[4] });
  }
  return elements;
}

/** Extract the per-component SVG groups emitted by the built-in renderer. */
function componentGroups(svg) {
  const pattern =
    /<g data-component="([^"]+)" data-net-1="([^"]+)" data-net-2="([^"]+)"[^>]*>([\s\S]*?)<\/g>/g;
  const groups = new Map();
  for (const match of svg.matchAll(pattern)) {
    groups.set(match[1], { net1: match[2], net2: match[3], content: match[4] });
  }
  return groups;
}

test('golden fixture is a born-digital series-R parallel-L/C circuit with one source', () => {
  assert.equal(IR.ir_version, 'schematic-ir/1.0');
  assert.equal(IR.read_status, 'born-digital');
  assert.deepEqual(validateIR(IR), { valid: true, errors: [] });

  assert.equal(IR.components.length, COMPONENTS.length);
  for (const [index, expected] of COMPONENTS.entries()) {
    const component = IR.components[index];
    assert.equal(component.id, expected.id);
    assert.equal(component.type, expected.type);
    assert.deepEqual(component.terminals, { 1: expected.pin1, 2: expected.pin2 });
    assert.equal(component.spice_value, expected.spice_value);
  }
  assert.equal(IR.components[1].value, '100 Ω');
  assert.equal(IR.components[2].value, '10 mH');
  assert.equal(IR.components[3].value, '100 nF');

  // The source feeds a series resistor; L and C are parallel from VOUT to ground.
  const [v1, r1, l1, c1] = IR.components;
  assert.equal(v1.terminals['1'], r1.terminals['1']);
  assert.equal(r1.terminals['2'], l1.terminals['1']);
  assert.equal(r1.terminals['2'], c1.terminals['1']);
  assert.deepEqual(
    { 1: l1.terminals['1'], 2: l1.terminals['2'] },
    { 1: c1.terminals['1'], 2: c1.terminals['2'] },
  );

  assert.deepEqual(Object.keys(IR.nets).sort(), ['GND', 'VIN', 'VOUT']);
  assert.equal(Object.keys(IR.nets).length, NET_COUNT);
  const grounds = Object.entries(IR.nets).filter(([, meta]) => meta.spice_ground === true);
  assert.deepEqual(
    grounds.map(([name]) => name),
    [GROUND_NET],
  );
});

test('generated SPICE matches the independent RLC netlist and terminal map', () => {
  const netlist = exportSpice(clone());
  assert.equal(netlist, EXPECTED_SPICE);

  const elements = parseSpice(netlist);
  assert.deepEqual(
    elements.map(({ ref, node1, node2, value }) => ({ ref, node1, node2, value })),
    COMPONENTS.map((component) => ({
      ref: component.id,
      node1: component.pin1 === GROUND_NET ? SPICE_GROUND_NODE : component.pin1,
      node2: component.pin2 === GROUND_NET ? SPICE_GROUND_NODE : component.pin2,
      value: component.spice_value,
    })),
  );

  // Net count and a single SPICE ground are read back from the parsed netlist.
  const nets = new Set(elements.flatMap(({ node1, node2 }) => [node1, node2]));
  assert.equal(nets.size, NET_COUNT);
  assert.deepEqual([...nets].sort(), ['0', 'VIN', 'VOUT']);
  const groundNodes = [...nets].filter((node) => node === SPICE_GROUND_NODE);
  assert.deepEqual(groundNodes, [SPICE_GROUND_NODE]);
  assert.equal(
    elements.filter(({ node1, node2 }) => node1 === GROUND_NET || node2 === GROUND_NET).length,
    0,
  );
  assert.equal(
    elements.filter(
      ({ node1, node2 }) => node1 === SPICE_GROUND_NODE || node2 === SPICE_GROUND_NODE,
    ).length,
    3,
  );
});

test('built-in SVG is self-contained and carries the golden terminals and labels', () => {
  const result = renderSchematic(clone(), { backend: 'svg', preset: 'default' });
  assert.equal(result.format, 'svg');
  assert.equal(result.report.source_execution, 'not-executed');
  assert.equal(result.report.electrical_netlist_unchanged, true);
  assert.equal(result.report.claim_strict_compliance, false);
  assert.equal(result.report.requires_standards_audit, true);
  assert.ok(result.warnings.some((warning) => warning.includes('candidate')));
  assert.deepEqual(result.report.unresolved_crossings, []);

  const svg = result.svg;
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.ok(svg.endsWith('</svg>'));
  assert.equal(svg.match(/<svg\b/g).length, 1, 'exactly one root SVG document');
  assert.doesNotMatch(svg, /<script\b/i);
  assert.doesNotMatch(svg, /<image\b/i);
  assert.doesNotMatch(svg, /\bhref=/i);
  assert.doesNotMatch(svg, /\bxlink:/i);
  assert.doesNotMatch(svg, /url\(/i);

  const groups = componentGroups(svg);
  assert.deepEqual(
    [...groups.keys()],
    COMPONENTS.map((component) => component.id),
  );
  for (const expected of COMPONENTS) {
    const group = groups.get(expected.id);
    assert.equal(group.net1, expected.pin1);
    assert.equal(group.net2, expected.pin2);
    assert.match(group.content, new RegExp(`>${expected.id}</text>`));
    assert.match(group.content, new RegExp(`>${expected.label}</text>`));
    // Left/right terminal labels are anchored at their own x positions, so a
    // swapped label on another row cannot satisfy these assertions.
    const leftLabels = [...group.content.matchAll(/<text x="190"[^>]*>([^<]*)<\/text>/g)].map(
      (match) => match[1],
    );
    const rightLabels = [...group.content.matchAll(/<text x="510"[^>]*>([^<]*)<\/text>/g)].map(
      (match) => match[1],
    );
    assert.deepEqual(leftLabels, [expected.pin1], `${expected.id}: left label at x=190`);
    assert.deepEqual(rightLabels, [expected.pin2], `${expected.id}: right label at x=510`);
  }

  // Only assert the primitives the built-in renderer actually draws.
  assert.match(groups.get('V1').content, /<circle\b[^>]*r="32"/);
  assert.match(groups.get('R1').content, /<rect\b/);
  // S00583's reference body is a sequence of half-circles, not a core line.
  // Read all four arcs and both stubs, not merely the presence of one arc.
  const coil = groups.get('L1').content;
  const paths = [...coil.matchAll(/<path d="([^"]+)"/gu)].map((match) => match[1]);
  assert.equal(paths.length, 1);
  const [start, ...arcs] = paths[0].split(' a');
  const [, x, y] = /^M(\d+) (\d+)$/u.exec(start).map(Number);
  assert.equal(x, 290);
  const arcParameters = arcs.map((arc) => arc.split(' ').map(Number));
  assert.deepEqual(
    arcParameters,
    Array.from({ length: 4 }, () => [15, 15, 0, 0, 1, 30, 0]),
  );
  const coilEnd = x + arcParameters.reduce((sum, [, , , , , dx]) => sum + dx, 0);
  const leads = [...coil.matchAll(/<line x1="(\d+)" y1="(\d+)" x2="(\d+)" y2="(\d+)"/gu)].map(
    (match) => match.slice(1).map(Number),
  );
  assert.deepEqual(leads, [
    [200, y, x, y],
    [coilEnd, y, 500, y],
  ]);
  const lineTags = groups.get('C1').content.matchAll(/<line x1="([\d.]+)"[^>]*x2="([\d.]+)"/g);
  const capacitorLines = [...lineTags].map((match) => ({
    x1: Number(match[1]),
    x2: Number(match[2]),
  }));
  const plates = capacitorLines.filter(({ x1, x2 }) => x1 === x2);
  assert.equal(capacitorLines.length, 4, 'capacitor has two leads and two plates');
  assert.equal(plates.length, 2, 'capacitor plates are vertical lines');
  assert.notEqual(plates[0].x1, plates[1].x1);
});

test('candidate resistor audit binds SVG body, leads and terminal axes without strict approval', () => {
  const { svg, report } = renderSchematic(clone(), { backend: 'svg', preset: 'default' });
  const { net1, net2, content } = componentGroups(svg).get('R1');
  assert.deepEqual([net1, net2], ['VIN', 'VOUT']);
  assert.match(content, /<rect x="290" y="272" width="120" height="24" fill="white"\/>/);
  assert.deepEqual(
    [...content.matchAll(/<line x1="(\d+)" y1="(\d+)" x2="(\d+)" y2="(\d+)"[^>]*>/g)].map((match) =>
      match.slice(1).map(Number),
    ),
    [
      [200, 284, 290, 284],
      [410, 284, 500, 284],
    ],
  );
  assert.deepEqual(
    [...content.matchAll(/<circle\b[^>]*>/gu)].map(([tag]) => tag),
    [
      '<circle cx="200" cy="284" r="4" fill="white"/>',
      '<circle cx="500" cy="284" r="4" fill="white"/>',
    ],
  );
  assert.doesNotMatch(content, /<path\b|marker-(start|mid|end)=/);
  assert.equal(
    report.components.find(({ id }) => id === 'R1').symbol_origin.audit,
    'pending-per-symbol',
  );
  assert.equal(report.claim_strict_compliance, false);
  for (const preset of ['gbt-strict', 'iec-standard']) {
    assert.throws(() => renderSchematic(clone(), { backend: 'svg', preset }), {
      code: 'SYMBOL_UNVERIFIED',
    });
  }
});

test('GB/T voltage source preview draws an axial diameter without changing terminal polarity', () => {
  const ir = clone();
  const before = structuredClone(ir);
  const fingerprint = topologyFingerprint(ir);
  const gbt = renderSchematic(ir, { backend: 'svg', preset: 'default' });
  const ieee = renderSchematic(ir, { backend: 'svg', preset: 'ieee-classic' });
  const readSource = (result) => {
    const { net1, net2, content } = componentGroups(result.svg).get('V1');
    assert.deepEqual([net1, net2], ['VIN', 'GND']);
    const [, cx, cy, r] = /<circle cx="(\d+)" cy="(\d+)" r="(\d+)"/u.exec(content);
    const lines = [...content.matchAll(/<line x1="(\d+)" y1="(\d+)" x2="(\d+)" y2="(\d+)"/gu)].map(
      (match) => match.slice(1).map(Number),
    );
    return { x: Number(cx), y: Number(cy), radius: Number(r), lines };
  };
  const { x, y, radius, lines } = readSource(gbt);
  assert.equal(radius, 32);
  assert.deepEqual(lines, [
    [200, y, 500, y], // Coaxial lead–diameter–lead, continuous through the circle.
    [x - 18, y - 21, x - 18, y - 7],
    [x - 25, y - 14, x - 11, y - 14], // Positive sign above the axis on the pin 1 side.
    [x + 12, y - 14, x + 26, y - 14], // Negative sign above the axis on the pin 2 side.
  ]);
  assert.ok(
    lines
      .slice(1)
      .every(
        ([x1, y1, x2, y2]) =>
          Math.hypot(x1 - x, y1 - y) < radius && Math.hypot(x2 - x, y2 - y) < radius,
      ),
  );
  const classic = readSource(ieee);
  assert.deepEqual(classic.lines.slice(0, 2), [
    [200, classic.y, classic.x - classic.radius, classic.y],
    [classic.x + classic.radius, classic.y, 500, classic.y],
  ]);
  const source = gbt.report.components.find(({ id }) => id === 'V1');
  assert.equal(source.symbol_origin.standard, 'GB/T 4728.2-2018');
  assert.equal(source.symbol_origin.selected_standard, 'GB/T 4728.6-2022');
  assert.equal(source.symbol_origin.symbol_identifier, 'S00206');
  assert.equal(source.symbol_origin.audit, 'pending-per-symbol');
  assert.equal(gbt.report.claim_strict_compliance, false);
  assert.equal(
    ieee.report.components.find(({ id }) => id === 'V1').symbol_origin.symbol_identifier,
    undefined,
  );
  assert.deepEqual(source.terminals, { 1: 'VIN', 2: 'GND' });
  assert.equal(gbt.report.topology_fingerprint, fingerprint);
  assert.equal(ieee.report.topology_fingerprint, fingerprint);
  assert.deepEqual(ir, before);
  assert.equal(exportSpice(ir), EXPECTED_SPICE);
});

test('non-strict IEC voltage preview discloses its older snapshot without claiming a mechanical glyph', () => {
  const ir = clone();
  const before = structuredClone(ir);
  const options = {
    preset: 'custom',
    category_overrides: { energy: { system: 'IEC', standard: 'IEC 60617:2026 DB' } },
  };
  const preview = renderSchematic(ir, { ...options, backend: 'svg' });
  const gbt = renderSchematic(ir, { backend: 'svg', preset: 'default' });
  const candidate = (result) => componentGroups(result.svg).get('V1');
  const source = (result) => result.report.components.find(({ id }) => id === 'V1');
  assert.deepEqual(candidate(preview), candidate(gbt));
  assert.deepEqual(source(preview).terminals, { 1: 'VIN', 2: 'GND' });
  assert.equal(source(preview).symbol_origin.system, 'IEC');
  assert.equal(source(preview).symbol_origin.selected_standard, 'IEC 60617:2026 DB');
  assert.equal(source(preview).symbol_origin.standard, 'IEC 60617:2025-06-03 snapshot');
  assert.equal(source(preview).symbol_origin.symbol_identifier, 'S00206');
  assert.equal(source(preview).symbol_origin.audit, 'pending-per-symbol');
  assert.equal(preview.report.claim_strict_compliance, false);
  assert.match(
    preview.warnings.join('\n'),
    /S00206 from the IEC 60617:2025-06-03 snapshot; the selected IEC 60617:2026 DB and polarity annotation have not been verified/,
  );
  assert.equal(preview.report.topology_fingerprint, topologyFingerprint(ir));
  for (const backend of ['circuitikz', 'schemdraw']) {
    const mechanical = renderSchematic(ir, { ...options, backend });
    assert.equal(mechanical.report.source_execution, 'not-executed');
    assert.equal(source(mechanical).symbol_origin.symbol_identifier, undefined);
    assert.equal(source(mechanical).symbol_origin.selected_standard, undefined);
    assert.deepEqual(source(mechanical).terminals, source(preview).terminals);
  }
  for (const preset of ['iec-standard', 'gbt-strict']) {
    assert.throws(() => renderSchematic(ir, { preset }), { code: 'SYMBOL_UNVERIFIED' });
  }
  assert.deepEqual(ir, before);
  assert.equal(exportSpice(ir), EXPECTED_SPICE);
});

test('a voltage-source style must not be reported unless it is implemented', () => {
  const ir = clone();
  const before = structuredClone(ir);
  for (const backend of ['svg', 'circuitikz', 'schemdraw']) {
    const options = { backend, preset: 'custom' };
    const base = renderSchematic(ir, options);
    const valid = renderSchematic(ir, {
      ...options,
      component_overrides: { 'energy.dc_voltage_source': { style: 'default' } },
    });
    assert.deepEqual(valid, base);
    for (const overrides of [
      { component_overrides: { 'energy.dc_voltage_source': { style: 'cell' } } },
      { category_overrides: { energy: { style: 'battery' } } },
    ]) {
      assert.throws(() => renderSchematic(ir, { ...options, ...overrides }), {
        code: 'RENDER_UNSUPPORTED',
        message: /V1: unsupported voltage-source symbol style/u,
      });
    }
    assert.throws(
      () =>
        renderSchematic(ir, {
          ...options,
          preset: 'gbt-strict',
          category_overrides: { energy: { style: 'cell' } },
        }),
      {
        code: 'SYMBOL_UNVERIFIED',
      },
    );
  }
  assert.deepEqual(ir, before);
  assert.equal(exportSpice(ir), EXPECTED_SPICE);
});

test('passive reports disclose only the applicable built-in references', () => {
  const ir = clone();
  const before = structuredClone(ir);
  const options = {
    preset: 'custom',
    category_overrides: { passive: { system: 'IEC', standard: 'IEC 60617:2026 DB' } },
  };
  const gbt = renderSchematic(ir, { backend: 'svg', preset: 'default' });
  const iec = renderSchematic(ir, { ...options, backend: 'svg' });
  const ieee = renderSchematic(ir, { backend: 'svg', preset: 'ieee-classic' });
  const byId = (result, id) => result.report.components.find((row) => row.id === id);
  for (const [id, symbol_identifier] of [
    ['R1', 'S00555'],
    ['C1', 'S00567'],
    ['L1', 'S00583'],
  ]) {
    const candidate = byId(iec, id);
    assert.equal(candidate.symbol_origin.standard, 'IEC 60617:2025-06-03 snapshot');
    assert.equal(candidate.symbol_origin.selected_standard, 'IEC 60617:2026 DB');
    assert.equal(candidate.symbol_origin.symbol_identifier, symbol_identifier);
    assert.equal(candidate.symbol_origin.audit, 'pending-per-symbol');
    assert.equal(byId(gbt, id).symbol_origin.standard, 'GB/T 4728.4-2018');
    assert.equal(byId(gbt, id).symbol_origin.selected_standard, undefined);
    assert.equal(byId(gbt, id).symbol_origin.symbol_identifier, symbol_identifier);
    assert.equal(byId(ieee, id).symbol_origin.symbol_identifier, undefined);
    assert.deepEqual(componentGroups(iec.svg).get(id), componentGroups(gbt.svg).get(id));
    for (const backend of ['circuitikz', 'schemdraw']) {
      const source = renderSchematic(ir, { ...options, backend });
      const row = byId(source, id);
      assert.equal(row.symbol_origin.symbol_identifier, undefined);
      assert.equal(row.symbol_origin.standard, 'IEC 60617:2026 DB');
      assert.equal(source.report.source_execution, 'not-executed');
      assert.deepEqual(row.terminals, candidate.terminals);
    }
  }
  assert.equal(iec.report.claim_strict_compliance, false);
  assert.equal(iec.report.topology_fingerprint, topologyFingerprint(ir));
  assert.deepEqual(ir, before);
  assert.equal(exportSpice(ir), EXPECTED_SPICE);
});

test('passive style overrides cannot mislabel the family-selected geometry', () => {
  const ir = clone();
  const before = structuredClone(ir);
  const id = 'passive.resistor';
  const byId = (result) => result.report.components.find((row) => row.id === 'R1');
  for (const backend of ['svg', 'circuitikz', 'schemdraw']) {
    for (const [selection, style, opposite] of [
      [{ preset: 'custom' }, 'rectangular', 'zigzag'],
      [
        {
          preset: 'custom',
          category_overrides: { passive: { system: 'IEC', standard: 'IEC 60617:2026 DB' } },
        },
        'rectangular',
        'zigzag',
      ],
      [{ preset: 'ieee-classic' }, 'zigzag', 'rectangular'],
    ]) {
      const options = { backend, ...selection };
      const base = renderSchematic(ir, options);
      const same = renderSchematic(ir, { ...options, component_overrides: { [id]: { style } } });
      assert.equal(same.svg, base.svg);
      assert.equal(same.source, base.source);
      assert.equal(byId(same).symbol_origin.style, style);
      assert.equal(same.report.topology_fingerprint, base.report.topology_fingerprint);
      assert.throws(
        () =>
          renderSchematic(ir, { ...options, component_overrides: { [id]: { style: opposite } } }),
        {
          code: 'RENDER_UNSUPPORTED',
          message: /R1: unsupported passive symbol style/u,
        },
      );
    }
    for (const [part, style] of [
      ['passive.capacitor', 'polarized'],
      ['passive.inductor', 'magnetic-core'],
    ]) {
      assert.throws(
        () =>
          renderSchematic(ir, {
            backend,
            preset: 'custom',
            component_overrides: { [part]: { style } },
          }),
        {
          code: 'RENDER_UNSUPPORTED',
          message: /unsupported passive symbol style/u,
        },
      );
    }
    assert.throws(
      () =>
        renderSchematic(ir, {
          backend,
          preset: 'custom',
          category_overrides: { passive: { style: 'unknown' } },
        }),
      {
        code: 'RENDER_UNSUPPORTED',
        message: /unsupported passive symbol style/u,
      },
    );
    assert.throws(
      () =>
        renderSchematic(ir, {
          backend,
          preset: 'gbt-strict',
          component_overrides: { [id]: { style: 'rectangular' } },
        }),
      {
        code: 'SYMBOL_UNVERIFIED',
      },
    );
  }
  assert.deepEqual(ir, before);
  assert.equal(exportSpice(ir), EXPECTED_SPICE);
});

test('CircuiTikZ voltage polarity uses coordinates on the same row, not bipole path positions', () => {
  for (const moved of [false, true]) {
    const ir = clone();
    if (moved) ir.components.push(ir.components.shift());
    const before = structuredClone(ir);
    const expectedSpice = exportSpice(ir);
    const result = renderSchematic(ir, { backend: 'circuitikz' });
    const y = moved ? -3 * 2.4 : 0;
    assert.deepEqual(
      result.source.split('\n').filter((line) => /\{\$[+-]\$\}/u.test(line)),
      [
        `\\node[below,font=\\small] at (1,${y}) {$+$};`,
        `\\node[below,font=\\small] at (3,${y}) {$-$};`,
      ],
    );
    assert.doesNotMatch(result.source, /node\[pos=/u);
    assert.deepEqual(result.report.components.find(({ id }) => id === 'V1').terminals, {
      1: 'VIN',
      2: 'GND',
    });
    assert.equal(result.report.topology_fingerprint, topologyFingerprint(ir));
    assert.equal(result.report.source_execution, 'not-executed');
    assert.deepEqual(ir, before);
    assert.equal(exportSpice(ir), expectedSpice);
  }
});

test('both mechanical sources keep the golden terminal labels and are not executed', () => {
  const tex = renderSchematic(clone(), { backend: 'circuitikz', preset: 'default' });
  assert.equal(tex.format, 'tex');
  assert.equal(tex.report.source_execution, 'not-executed');
  assert.equal(tex.report.claim_strict_compliance, false);
  assert.doesNotMatch(tex.source, /<svg|Ω/);
  assert.ok(tex.source.includes('R1: 100 \\ensuremath{\\Omega}'));
  assert.match(tex.source, /\\begin\{circuitikz\}/);
  assert.doesNotMatch(tex.source, /\\write18|pdflatex|dvisvgm|child_process/);
  const texRows = tex.source
    .split('\n')
    .filter((line) => line.startsWith('\\draw['))
    .map((line) => {
      const match =
        /^\\draw\[([^\]]+)\] \(0,(-?[\d.]+)\) node\[left\]\{([^}]*)\} to\[([A-Z]),l=\{((?:\\ensuremath\{\\Omega\}|[^{}])*)\},\*-\*\] \(4,\2\) node\[right\]\{([^}]*)\};$/.exec(
          line,
        );
      assert.ok(match, `unexpected TeX draw line: ${line}`);
      return {
        style: match[1],
        y: Number(match[2]),
        left: match[3],
        primitive: match[4],
        caption: match[5],
        right: match[6],
      };
    });
  assert.equal(texRows.length, COMPONENTS.length);
  for (const [index, expected] of COMPONENTS.entries()) {
    assert.deepEqual(
      {
        left: texRows[index].left,
        primitive: texRows[index].primitive,
        caption: texRows[index].caption,
        right: texRows[index].right,
      },
      {
        left: expected.pin1,
        primitive: TEX_PRIMITIVES[expected.id],
        caption: `${expected.id}: ${expected.label.replaceAll('Ω', '\\ensuremath{\\Omega}')}`,
        right: expected.pin2,
      },
      `TeX row ${index} for ${expected.id}`,
    );
  }

  const py = renderSchematic(clone(), { backend: 'schemdraw', preset: 'default' });
  assert.equal(py.format, 'py');
  assert.equal(py.report.source_execution, 'not-executed');
  assert.equal(py.report.claim_strict_compliance, false);
  for (const result of [tex, py]) {
    const voltageSource = result.report.components.find(({ id }) => id === 'V1');
    assert.equal(voltageSource.symbol_origin.symbol_identifier, undefined);
    assert.equal(voltageSource.symbol_origin.standard, 'GB/T 4728.6-2022');
    assert.equal(voltageSource.symbol_origin.selected_standard, undefined);
  }
  assert.doesNotMatch(py.source, /<svg/);
  assert.match(py.source, /^# /m);
  assert.match(py.source, /import schemdraw/);
  assert.doesNotMatch(py.source, /subprocess|os\.system|\.save\(|\bdraw\(|\bexec\(/);
  assert.match(
    py.source,
    /^with schemdraw\.Drawing\(canvas='svg', file='diagram\.svg', show=False, margin=1\) as drawing:$/m,
  );
  assert.match(py.source, /^# Execution requires an independent authorized runner/m);

  const pyRows = py.source
    .split('\n')
    .filter(
      (line) =>
        line.startsWith('    drawing += ') &&
        !/^ {4}drawing \+= elm\.Label\(\)\.at\(\(0, -?[\d.]+\)\)\.label\("Reference ground \(SPICE node 0\): GND", loc='right'\)$/.test(
          line,
        ),
    );
  assert.equal(pyRows.length, COMPONENTS.length * 3, 'schemdraw left/element/right triples');
  for (const [index, expected] of COMPONENTS.entries()) {
    const left =
      /^ {4}drawing \+= elm\.Dot\(\)\.at\(\(0, -?[\d.]+\)\)\.label\("([^"]*)", loc='left'\)$/.exec(
        pyRows[index * 3],
      );
    const middle =
      /^ {4}drawing \+= elm\.([A-Za-z]+)\(\)\.at\(\(0, -?[\d.]+\)\)\.right\(\)\.length\(4\)(\.reverse\(\))?\.label\("([^"]*)"\)$/.exec(
        pyRows[index * 3 + 1],
      );
    const right = /^ {4}drawing \+= elm\.Dot\(\)\.label\("([^"]*)", loc='right'\)$/.exec(
      pyRows[index * 3 + 2],
    );
    assert.ok(left, `unexpected schemdraw left line: ${pyRows[index * 3]}`);
    assert.ok(middle, `unexpected schemdraw element line: ${pyRows[index * 3 + 1]}`);
    assert.ok(right, `unexpected schemdraw right line: ${pyRows[index * 3 + 2]}`);
    assert.deepEqual(
      {
        left: left[1],
        primitive: middle[1],
        reversed: middle[2] === '.reverse()',
        caption: middle[3],
        right: right[1],
      },
      {
        left: expected.pin1,
        primitive: PY_PRIMITIVES[expected.id],
        reversed: expected.id === 'V1',
        caption: `${expected.id}: ${expected.label}`,
        right: expected.pin2,
      },
      `schemdraw row ${index} for ${expected.id}`,
    );
  }
});

for (const backend of ['circuitikz', 'schemdraw']) {
  for (const mode of ['explicit', 'unmarked', 'renamed', 'hidden', 'multiple']) {
    test(`${backend} reference-ground legend respects ${mode} declarations without changing topology`, () => {
      const ir = clone();
      if (mode === 'unmarked') delete ir.nets.GND.spice_ground;
      if (mode === 'multiple') ir.nets.VIN.spice_ground = true;
      if (mode === 'renamed') {
        ir.nets.RETURN = ir.nets.GND;
        ir.nets.GND = ir.nets.VIN;
        delete ir.nets.VIN;
        for (const component of ir.components) {
          for (const [pin, net] of Object.entries(component.terminals)) {
            component.terminals[pin] = net === 'GND' ? 'RETURN' : net === 'VIN' ? 'GND' : net;
          }
        }
        for (const wire of ir.observations.wires) {
          wire.net_labels = wire.net_labels.map((net) =>
            net === 'GND' ? 'RETURN' : net === 'VIN' ? 'GND' : net,
          );
        }
      }
      assert.equal(validateIRLifecycle(ir).valid, true);
      const before = structuredClone(ir),
        fingerprint = topologyFingerprint(ir);
      const result = renderSchematic(ir, {
        backend,
        preset: 'default',
        powerPresentation: {
          diagram_context: 'analog_analysis',
          user_settings: { ground_references: mode === 'hidden' ? 'hide' : 'show' },
        },
      });
      const expected = mode === 'explicit' ? ['GND'] : mode === 'renamed' ? ['RETURN'] : [];
      assert.deepEqual(
        legends(result).map(({ net }) => net),
        expected,
      );
      assert.equal(
        result.source.split(GROUND_LEGEND).length - 1,
        expected.length,
        'no duplicate or malformed ground legend',
      );
      for (const { y } of legends(result)) assert.ok(Number.isFinite(y));
      if (mode === 'multiple')
        assert.ok(
          result.warnings.some(
            (warning) => /multiple|ambiguous/i.test(warning) && /ground|reference/i.test(warning),
          ),
        );
      assert.equal(result.report.source_execution, 'not-executed');
      assert.equal(result.report.electrical_netlist_unchanged, true);
      assert.equal(result.report.topology_fingerprint, fingerprint);
      assert.equal(topologyFingerprint(ir), fingerprint);
      assert.deepEqual(ir, before);
      assert.equal(
        result.source
          .split('\n')
          .filter((line) =>
            backend === 'circuitikz'
              ? line.startsWith('\\draw[')
              : line.startsWith('    drawing += elm.Dot'),
          ).length,
        backend === 'circuitikz' ? 4 : 8,
        'all original terminal rows retained',
      );
    });
  }
}
