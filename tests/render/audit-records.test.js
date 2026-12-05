import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { auditRecordIds } from '../../src/render/audit-records.js';
import { renderSchematic } from '../../src/render/index.js';

const fixture = () =>
  JSON.parse(
    readFileSync(new URL('../fixtures/rlc-series-parallel.ir.json', import.meta.url), 'utf8'),
  );

test('report components reference the machine-readable audit notes without promoting candidates', () => {
  const report = renderSchematic(fixture(), { backend: 'svg', preset: 'default' }).report;
  const byId = new Map(report.components.map((row) => [row.id, row.audit_records]));
  assert.deepEqual(byId.get('R1'), ['passive.resistor.rect', 'passive.resistor.zigzag']);
  assert.deepEqual(byId.get('C1'), ['passive.capacitor.plates']);
  assert.deepEqual(byId.get('L1'), ['passive.inductor.semicircles']);
  assert.deepEqual(byId.get('V1'), ['power.dc-voltage-source.circle']);
  assert.ok(
    report.components.every(({ symbol_origin }) => symbol_origin.audit === 'pending-per-symbol'),
  );
});

test('the packaged file stays inside the repository and contains no standard extracts', () => {
  const text = readFileSync(
    new URL('../../docs/standards-audit/glyph-records.yaml', import.meta.url),
    'utf8',
  );
  assert.match(text, /schema_version: 'glyph-audit\/1\.0'/u);
  assert.doesNotMatch(text, /===== PAGE/u, 'no extracted standard pages');
});

test('notes are looked up by the IR type and its aliases, not prose or approval claims', () => {
  assert.equal(auditRecordIds('not-a-real-type'), null);
  assert.equal(auditRecordIds(undefined), null);
  assert.deepEqual(auditRecordIds('logic.and'), auditRecordIds('logic_basic.and'));
  assert.deepEqual(auditRecordIds('switch_control.spst'), ['switch.spst.blade']);
  assert.deepEqual(auditRecordIds('energy.dc_current_source'), [
    'energy.dc-current-source.circle-arrow',
  ]);
});

test('an ambiguous ID cannot point to two technical records, even across component types', () => {
  const resistor = { id: 'passive.resistor.rect', our_element: 'passive.resistor' };
  for (const records of [
    [resistor, { ...resistor }],
    [resistor, { ...resistor, our_element: 'passive.capacitor' }],
    [resistor, { id: ' ', our_element: 'passive.resistor' }],
    [resistor, { id: 'other' }],
    [resistor, null],
    { records: [resistor] },
  ])
    assert.equal(auditRecordIds('passive.resistor', records), null);
  const records = [resistor, { id: 'passive.resistor.zigzag', our_element: 'passive.resistor' }];
  assert.deepEqual(auditRecordIds('passive.resistor', records.reverse()), [
    'passive.resistor.rect',
    'passive.resistor.zigzag',
  ]);
});

test('altering a returned list cannot change subsequent audit links', () => {
  const type = 'passive.resistor';
  const ids = auditRecordIds(type);
  ids.push('not-a-record');
  assert.deepEqual(auditRecordIds(type), ['passive.resistor.rect', 'passive.resistor.zigzag']);
});
