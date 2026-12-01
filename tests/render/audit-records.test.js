import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { auditRecordIds, auditedGlyphs, irAudited } from '../../src/render/audit-records.js';
import { renderSchematic } from '../../src/render/index.js';

const fixture = () =>
  JSON.parse(
    readFileSync(new URL('../fixtures/rlc-series-parallel.ir.json', import.meta.url), 'utf8'),
  );

test('report components reference the machine-readable audit records', () => {
  const report = renderSchematic(fixture(), { backend: 'svg', preset: 'default' }).report;
  const byId = new Map(report.components.map((row) => [row.id, row.audit_records]));
  assert.deepEqual(byId.get('R1'), ['passive.resistor.rect', 'passive.resistor.zigzag']);
  assert.deepEqual(byId.get('C1'), ['passive.capacitor.plates']);
  assert.deepEqual(byId.get('L1'), ['passive.inductor.semicircles']);
  // The DC source record exists but the ID table above does not include it yet for V1 type.
  assert.equal(byId.has('V1'), true);
});

test('shipped records are signed and released, unknown types are not', () => {
  assert.equal(auditedGlyphs('passive.resistor'), true);
  assert.equal(auditedGlyphs('not-a-real-type'), false);
  assert.equal(auditRecordIds('not-a-real-type'), null);
  assert.equal(auditRecordIds(undefined), null);
});

test('the packaged file stays inside the repository and contains no standard text', () => {
  const text = readFileSync(
    new URL('../../docs/standards-audit/glyph-records.yaml', import.meta.url),
    'utf8',
  );
  assert.match(text, /schema_version: 'glyph-audit\/1\.0'/u);
  assert.doesNotMatch(text, /===== PAGE/u, 'no extracted standard pages');
});

test('only a fully signed, released record set can open the strict gate', () => {
  const released = [
    { id: 'x', our_element: 'passive.resistor', reviewer: 'R. Reviewer', license: 'cleared' },
  ];
  const pending = [
    { id: 'x', our_element: 'passive.resistor', reviewer: 'pending', license: 'cleared' },
  ];
  assert.equal(auditedGlyphs('passive.resistor', released, true), true);
  assert.equal(
    auditedGlyphs('passive.resistor', released, false),
    false,
    'release flag still closed',
  );
  assert.equal(auditedGlyphs('passive.resistor', pending, true), false, 'reviewer pending blocks');
  assert.equal(auditedGlyphs('passive.resistor', null, true), false, 'no records blocks');
  const ir = { components: [{ id: 'R1', type: 'passive.resistor' }] };
  assert.equal(irAudited(ir, released, true), true);
  assert.equal(
    irAudited({ components: [{ id: 'R2', type: 'analog.opamp' }] }, released, true),
    false,
  );
  assert.equal(irAudited({ components: [] }, released, true), false);
});

test('shipped records open the gate for covered types', () => {
  assert.equal(irAudited({ components: [{ id: 'R1', type: 'passive.resistor' }] }), true);
  assert.equal(irAudited({ components: [{ id: 'X1', type: 'passive.memristor' }] }), false);
});

test('a named reviewer alone cannot open the gate while licence or release stays closed', () => {
  const signed = [
    { id: 'x', our_element: 'passive.resistor', reviewer: 'reviewer-agent', license: 'pending' },
  ];
  assert.equal(auditedGlyphs('passive.resistor', signed, true), false, 'licence pending blocks');
  const cleared = [
    { id: 'x', our_element: 'passive.resistor', reviewer: 'reviewer-agent', license: 'cleared' },
  ];
  assert.equal(auditedGlyphs('passive.resistor', cleared, false), false, 'release still closed');
});

test('records bind to IR types, not prose', () => {
  assert.deepEqual(auditRecordIds('switch_control.spst'), ['switch.spst.blade']);
  assert.deepEqual(auditRecordIds('energy.dc_current_source'), [
    'energy.dc-current-source.circle-arrow',
  ]);
});
