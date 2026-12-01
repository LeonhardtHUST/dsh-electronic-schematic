import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { compareTerminalReadback } from '../src/core/connectivity-readback.js';
import { exportSpice } from '../src/core/spice.js';
import { renderSchematic } from '../src/render/index.js';
import { parsePassiveText } from '../src/core/passive-text.js';

const inputUrl = new URL('../tests/fixtures/rlc-series-parallel.txt', import.meta.url);
const fixed = () => readFileSync(inputUrl, 'utf8');
const expected = [
  {
    terminals: [
      ['V1', '1'],
      ['R1', '1'],
    ],
    referenceGround: false,
  },
  {
    terminals: [
      ['R1', '2'],
      ['L1', '1'],
      ['C1', '1'],
    ],
    referenceGround: false,
  },
  {
    terminals: [
      ['V1', '2'],
      ['L1', '2'],
      ['C1', '2'],
    ],
    referenceGround: true,
  },
];

test('explicit text preserves the fixed RLC terminal groups, polarity and SI values', () => {
  const ir = parsePassiveText(fixed());
  assert.deepEqual(parsePassiveText(fixed().replaceAll('\n', '\r\n')), ir);
  assert.equal(ir.read_status, 'born-digital');
  assert.equal(ir.source.kind, 'text');
  assert.equal(compareTerminalReadback(ir, expected).matches, true);
  const known = JSON.parse(
    readFileSync(new URL('../tests/fixtures/rlc-series-parallel.ir.json', import.meta.url)),
  );
  assert.equal(compareTerminalReadback(known, expected).matches, true);
  assert.deepEqual(exportSpice(ir).trimEnd().split('\n').slice(1), [
    'V1 VIN 0 10',
    'R1 VIN VOUT 100',
    'L1 VOUT 0 0.01',
    'C1 VOUT 0 1e-7',
    '.end',
  ]);
  assert.equal(parsePassiveText(fixed().replace('10 V', '-10 V')).components[0].spice_value, '-10');
});

test('same text-derived IR yields built-in SVG and both source candidates without execution', () => {
  const ir = parsePassiveText(fixed());
  const before = structuredClone(ir);
  const outputs = ['svg', 'circuitikz', 'schemdraw'].map((backend) =>
    renderSchematic(ir, { backend }),
  );
  assert.deepEqual(ir, before);
  const [svg, tex, py] = outputs;
  assert.match(svg.svg, /<svg\b/);
  assert.match(svg.svg, /data-component="V1" data-net-1="VIN" data-net-2="GND"/);
  for (const source of [tex.source, py.source])
    assert.match(source, /Reference ground \(SPICE node 0\): GND/);
  assert.match(tex.source, /\\begin\{circuitikz\}/);
  assert.match(py.source, /import schemdraw/);
  const rows = outputs.map(({ report }) =>
    report.components.map(({ id, terminals }) => [id, terminals]),
  );
  assert.deepEqual(rows[0], rows[1]);
  assert.deepEqual(rows[0], rows[2]);
  assert.equal(new Set(outputs.map(({ report }) => report.topology_fingerprint)).size, 1);
  assert.ok(
    outputs.every(
      ({ report }) => report.source_execution === 'not-executed' && !report.claim_strict_compliance,
    ),
  );
});

const malformed = [
  (s) => s.replace('schematic-passive/1', 'schematic-passive/2'),
  (s) => s.replace('ref GND', 'ref OTHER'),
  (s) => s.replace('ref GND', ''),
  (s) => s.replace('VIN VOUT 100', 'VIN VOUT 0'),
  (s) => s.replace('0.01 H', '-0.01 H'),
  (s) => s.replace('10 V', '10 Ohm'),
  (s) => s.replace('0.01 H', '10m H'),
  (s) => s.replace('0.01 H', '1e999 H'),
  (s) => s.replace('GND 0.01 H', 'GND 0.01 H EXTRA'),
  (s) => s.replace('C1 VOUT GND', 'C1 VOUT VOUT'),
  (s) => s.replace('C1 VOUT GND', 'C1 OTHER GND'),
  (s) => s.replace('C1 VOUT GND', 'C1 vout GND'),
  (s) => s + 'R1 VIN GND 68 Ohm\n',
  (s) => s + 'I42 VIN GND 2 A\n',
  (s) => s + '.control\n',
  (s) => s + ' '.repeat(16 * 1024),
  (s) => '\uFEFF' + s,
];
test('fails closed for malformed components, unknown paths, and incomplete declarations', () => {
  for (const make of malformed)
    assert.throws(() => parsePassiveText(make(fixed())), /PASSIVE_TEXT_UNSUPPORTED/);
});

test('offline CLI emits a delimited preview receipt and refuses unknown backends without echoing input', () => {
  const cli = fileURLToPath(new URL('./draw-passive-text.mjs', import.meta.url));
  const run = (backend) =>
    spawnSync(process.execPath, [cli, fileURLToPath(inputUrl), backend], {
      encoding: 'utf8',
      timeout: 60_000,
    });
  const accepted = run('circuitikz');
  assert.equal(accepted.status, 0, accepted.stderr);
  const decoded = JSON.parse(accepted.stdout);
  assert.equal(decoded.scope, 'offline-preview-and-source-only');
  assert.equal(decoded.render.format, 'tex');
  assert.equal(compareTerminalReadback(decoded.ir, expected).matches, true);
  const refused = run('DO_NOT_ECHO');
  assert.equal(refused.status, 1);
  assert.equal(refused.stderr, 'PASSIVE_TEXT_UNSUPPORTED\n');
  assert.equal(refused.stdout, '');
});
