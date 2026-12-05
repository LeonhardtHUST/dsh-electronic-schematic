import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderSchematic } from '../../src/render/index.js';
import { exportSpice, topologyFingerprint } from '../../src/core/index.js';
const load = (name) =>
  JSON.parse(
    readFileSync(
      new URL(`../../spec/dsh-schematic-spec/examples/${name}.ir.json`, import.meta.url),
      'utf8',
    ),
  );

test('SVG rendering is self-contained and reports candidate status', () => {
  const result = renderSchematic(load('rc-verified'), {
    backend: 'svg',
    preset: 'default',
    powerPresentation: { diagram_context: 'textbook_concept' },
  });
  assert.equal(result.format, 'svg');
  assert.match(result.svg, /^<svg xmlns=/);
  assert.match(result.svg, /R1/);
  assert.match(result.svg, /VIN/);
  assert.equal(result.report.claim_strict_compliance, false);
  assert.ok(result.warnings.some((warning) => warning.includes('Limited candidate')));
  assert.equal(result.report.electrical_netlist_unchanged, true);
});
test('the real RLC Reader result can be previewed without renaming terminals or permitting export', () => {
  const {
    data: { ir },
  } = JSON.parse(
    readFileSync(new URL('../../docs/evidence/reader-rlc/result.json', import.meta.url), 'utf8'),
  );
  const original = structuredClone(ir);
  const expectedFingerprint = topologyFingerprint(ir);
  const result = renderSchematic(ir, { backend: 'svg', preset: 'default' });
  assert.match(
    result.svg,
    /data-component="V1" data-net-1="VIN" data-net-2="GND" data-pin-1="\+" data-pin-2="-"/,
  );
  assert.match(result.svg, /UNRESOLVED CONNECTIVITY/);
  assert.equal(result.report.read_status, 'provisional');
  assert.equal(result.report.topology_fingerprint, expectedFingerprint);
  assert.deepEqual(result.report.components.find(({ id }) => id === 'V1').terminals, {
    '+': 'VIN',
    '-': 'GND',
  });
  assert.deepEqual(ir, original);
  for (const backend of ['schemdraw', 'circuitikz']) {
    assert.throws(() => renderSchematic(ir, { backend }), {
      code: 'RENDER_UNSUPPORTED',
      message: /unresolved/,
    });
  }
  assert.throws(() => renderSchematic(ir, { preset: 'gbt-strict' }), {
    code: 'SYMBOL_UNVERIFIED',
  });
  assert.throws(() => exportSpice(ir), /verified\/author-confirmed connectivity/);
  ir.components.find(({ id }) => id === 'C1').device_class = 'resistor';
  assert.throws(() => renderSchematic(ir), /unknown device_class: resistor/);
});

test('polarity keys are SVG-only and mixed terminal keys fail closed', () => {
  const ir = load('rc-verified');
  const source = ir.components.find(({ type }) => type === 'energy.dc_voltage_source');
  const { 1: positive, 2: negative } = source.terminals;
  source.terminals = { '-': negative, '+': positive };
  const preview = renderSchematic(ir, { backend: 'svg' });
  assert.match(preview.svg, /data-pin-1="\+" data-pin-2="-"/);
  for (const backend of ['schemdraw', 'circuitikz']) {
    assert.throws(() => renderSchematic(ir, { backend }), { code: 'RENDER_UNSUPPORTED' });
  }
  source.terminals = { '+': positive, 2: negative };
  assert.throws(() => renderSchematic(ir, { backend: 'svg' }), { code: 'RENDER_UNSUPPORTED' });
});

test('auto resolves to SVG and preset changes resistor geometry', () => {
  const ir = load('rc-verified');
  const ieee = renderSchematic(ir, { backend: 'auto', preset: 'ieee-classic' });
  const iec = renderSchematic(ir, { backend: 'svg', preset: 'default' });
  assert.equal(ieee.format, 'svg');
  assert.notEqual(ieee.svg, iec.svg);
  assert.match(ieee.svg, /<path/);
  assert.match(iec.svg, /<rect/);
});
test('TeX and Python output are source only and preserve labels safely', () => {
  const ir = load('rc-verified');
  const tex = renderSchematic(ir, { backend: 'circuitikz', preset: 'default' });
  const py = renderSchematic(ir, { backend: 'schemdraw', preset: 'default' });
  assert.equal(tex.format, 'tex');
  assert.match(tex.source, /\\begin\{circuitikz\}/);
  assert.match(tex.source, /VIN/);
  assert.equal(py.format, 'py');
  assert.match(py.source, /import schemdraw/);
  assert.match(py.source, /R1/);
  assert.match(
    py.source,
    /^with schemdraw\.Drawing\(canvas='svg', file='diagram\.svg', show=False, margin=1\) as drawing:$/m,
  );
  assert.match(py.source, /independent authorized runner/i);
  assert.match(py.source, /never runs Python or a renderer/);
});
test('Schemdraw template pins one fixed SVG Drawing header and stays source-only', () => {
  const py = renderSchematic(load('rc-verified'), {
    backend: 'schemdraw',
    preset: 'default',
  });
  assert.equal(py.format, 'py');
  assert.equal(py.report.source_execution, 'not-executed');
  assert.equal(py.report.backend, 'schemdraw');

  const headerLines = py.source
    .split('\n')
    .filter((line) => line.startsWith('with schemdraw.Drawing('));
  assert.deepEqual(headerLines, [
    "with schemdraw.Drawing(canvas='svg', file='diagram.svg', show=False, margin=1) as drawing:",
  ]);
  assert.match(
    py.source,
    /^# Generated source only\. The plugin never runs Python or a renderer\.$/m,
  );
  assert.match(py.source, /^# Execution requires an independent authorized runner/m);
  assert.doesNotMatch(
    py.source,
    /show\s*=\s*True|subprocess|os\.system|\.save\(|\bdraw\(|\bexec\(/,
  );
});
test('unresolved crossings remain visible in SVG but block source export', () => {
  const ir = load('ambiguous-crossing');
  const result = renderSchematic(ir, { backend: 'svg' });
  assert.match(result.svg, /UNRESOLVED/);
  assert.ok(result.report.unresolved_crossings.includes('x1'));
  assert.ok(result.warnings.some((warning) => warning.includes('UNRESOLVED')));
  assert.throws(
    () => renderSchematic(ir, { backend: 'circuitikz' }),
    (error) => error.code === 'RENDER_UNSUPPORTED' && /unresolved/.test(error.message),
  );
  assert.throws(
    () => renderSchematic(ir, { backend: 'schemdraw' }),
    (error) => error.code === 'RENDER_UNSUPPORTED',
  );
});
test('unsupported components and backends fail closed with stable codes', () => {
  const ir = load('rc-verified');
  ir.components.push({ id: 'U1', type: 'analog.comparator', terminals: { 1: 'VIN', 2: 'VOUT' } });
  assert.throws(
    () => renderSchematic(ir),
    (error) =>
      error.code === 'RENDER_UNSUPPORTED' && /unsupported render component/.test(error.message),
  );
  assert.throws(
    () => renderSchematic(load('rc-verified'), { backend: 'unknown' }),
    (error) => error.code === 'RENDER_UNSUPPORTED',
  );
  assert.throws(
    () => renderSchematic(load('rc-verified'), { backend: 'svg', powerPresentation: null }),
    (error) => error.code === 'RENDER_FAILED' || /power presentation/.test(error.message),
  );
});
test('SVG escapes IR labels and rejects unsafe controls', () => {
  const ir = load('rc-verified');
  ir.document_id = '<img onerror="bad">';
  ir.components[0].terminals['1'] = 'A&B<net>';
  ir.nets['A&B<net>'] = {};
  ir.components[0].terminals['2'] = 'A&B<net>';
  const result = renderSchematic(ir);
  assert.doesNotMatch(result.svg, /<img onerror/);
  assert.match(result.svg, /&lt;img/);
  ir.document_id = 'bad\u0001';
  assert.throws(() => renderSchematic(ir), /control character/);
});
test('power presentation warnings flow into report without changing nets', () => {
  const ir = load('rc-verified');
  const result = renderSchematic(ir, { powerPresentation: { diagram_context: 'ac_small_signal' } });
  assert.ok(result.warnings.some((warning) => warning.includes('derived small-signal')));
  assert.ok(
    result.report.components.every(
      (component) => component.power_presentation.electrical_netlist_unchanged,
    ),
  );
});
test('generic-only components reject an explicit type override instead of ignoring it', () => {
  const cases = [
    ['current-source-preview', 'energy.dc_current_source', ['svg', 'circuitikz', 'schemdraw']],
    ['opamp-inverting', 'analog.opamp', ['svg', 'circuitikz', 'schemdraw']],
    ['sn74hc00n-quad', 'logic_basic.nand', ['svg']],
    ['lm393p-pullups', 'analog.comparator', ['svg']],
    ['ads8681w-domains', 'mixed_signal.adc', ['svg']],
  ];
  for (const [fixture, type, backends] of cases) {
    const ir = JSON.parse(
      readFileSync(new URL(`../fixtures/${fixture}.ir.json`, import.meta.url), 'utf8'),
    );
    const before = structuredClone(ir);
    const id = ir.components.find((row) => row.type === type).id;
    for (const backend of backends) {
      const options = { backend, preset: 'custom' };
      const base = renderSchematic(ir, options);
      assert.equal(
        base.report.components.find((row) => row.id === id).symbol_origin.style,
        'generic-unregistered',
      );
      const component_overrides = { [type]: { style: 'alternate' } };
      assert.throws(() => renderSchematic(ir, { ...options, component_overrides }), {
        code: 'RENDER_UNSUPPORTED',
        message: `${id}: generic symbol does not support a type override`,
      });
      assert.throws(
        () => renderSchematic(ir, { ...options, preset: 'gbt-strict', component_overrides }),
        {
          code: 'SYMBOL_UNVERIFIED',
        },
      );
    }
    assert.deepEqual(ir, before);
  }
});

test('current source is visibly generic-unregistered and never claims a standard', () => {
  const ir = load('rc-verified');
  ir.components.push({
    id: 'I1',
    type: 'energy.dc_current_source',
    terminals: { 1: 'VIN', 2: 'GND' },
    spice_value: 'DC 1m',
  });
  const before = structuredClone(ir);
  const fingerprint = topologyFingerprint(ir);
  const spice = exportSpice(ir);
  assert.match(spice, /^I1 VIN 0 DC 1m$/m);
  const mixed = renderSchematic(ir, {
    backend: 'svg',
    preset: 'custom',
    category_overrides: { energy: { system: 'IEC', standard: 'IEC 60617:2026 DB' } },
  });
  assert.equal(mixed.report.components.find((row) => row.id === 'V1').symbol_origin.system, 'IEC');
  assert.equal(mixed.report.components.at(-1).symbol_origin.style, 'generic-unregistered');
  assert.equal(mixed.report.components.at(-1).symbol_origin.system, null);
  assert.equal(mixed.report.topology_fingerprint, fingerprint);
  for (const preset of ['default', 'custom', 'ieee-classic']) {
    const result = renderSchematic(ir, { preset });
    const row = result.report.components.at(-1);
    assert.equal(row.symbol_origin.system, null);
    assert.equal(row.symbol_origin.standard, null);
    assert.equal(row.symbol_origin.symbol_identifier, undefined);
    assert.equal(row.symbol_origin.audit, 'not-registered');
    assert.equal(row.symbol_origin.claim_strict_compliance, false);
    assert.deepEqual(row.terminals, { 1: 'VIN', 2: 'GND' });
    assert.equal(result.report.topology_fingerprint, fingerprint);
    assert.ok(result.warnings.some((warning) => warning.includes('not a direction indicator')));
    const [, body] =
      /<g data-component="I1" data-net-1="VIN" data-net-2="GND"[^>]*>(.*?)<\/g>/u.exec(result.svg);
    const [, center] = /<circle cx="350" cy="(\d+)" r="32"/u.exec(body);
    const y = Number(center);
    const lines = [...body.matchAll(/<line x1="(\d+)" y1="(\d+)" x2="(\d+)" y2="(\d+)"/gu)].map(
      (match) => match.slice(1).map(Number),
    );
    assert.deepEqual(lines, [
      [200, y, 318, y],
      [382, y, 500, y],
      [350, y - 32, 350, y + 32],
    ]);
    assert.doesNotMatch(body, /<path/);
  }
  for (const [backend, primitive] of [
    ['circuitikz', /node\[left\]\{VIN\} to\[I,l=\{I1: DC 1m\},\*-\*\].*node\[right\]\{GND\}/u],
    [
      'schemdraw',
      /label\("VIN", loc='left'\)\n.*elm\.SourceI\(\).*label\("I1: DC 1m"\)\n.*label\("GND", loc='right'\)/u,
    ],
  ]) {
    const result = renderSchematic(ir, { backend, preset: 'default' });
    const row = result.report.components.at(-1);
    assert.equal(row.symbol_origin.system, null);
    assert.equal(row.symbol_origin.standard, null);
    assert.equal(row.symbol_origin.symbol_identifier, undefined);
    assert.equal(row.symbol_origin.audit, 'not-registered');
    assert.deepEqual(row.terminals, { 1: 'VIN', 2: 'GND' });
    assert.equal(result.report.source_execution, 'not-executed');
    assert.match(result.source, primitive);
  }
  for (const preset of ['gbt-strict', 'iec-standard'])
    assert.throws(() => renderSchematic(ir, { preset }), { code: 'SYMBOL_UNVERIFIED' });
  assert.deepEqual(ir, before);
  assert.equal(exportSpice(ir), spice);
});
