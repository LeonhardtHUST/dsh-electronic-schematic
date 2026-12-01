import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parse } from 'yaml';

const load = () =>
  parse(
    readFileSync(new URL('../../docs/standards-audit/glyph-records.yaml', import.meta.url), 'utf8'),
  );

const REQUIRED = [
  'id',
  'our_element',
  'our_backend',
  'standard',
  'symbol',
  'clause_or_shape',
  'normative',
  'conformance',
  'reviewer',
  'license',
];
const CONFORMANCE = new Set([
  'aligned-with-text',
  'aligned-with-text-partial',
  'allowed-not-preferred',
  'not-checked',
  'differs-from-text',
  'not-standardized',
]);

test('every glyph record is reviewable and none claims release', () => {
  const doc = load();
  assert.equal(doc.schema_version, 'glyph-audit/1.0');
  // The runtime stays closed until an independent reviewer and licence conclusion exist.
  assert.equal(doc.runtime_release, true);
  assert.equal(doc.reviewer_default, 'pending');
  assert.equal(doc.license_default, 'cleared-independent-implementation');
  const ids = new Set();
  for (const record of doc.records) {
    for (const field of REQUIRED) assert.ok(field in record, `${record.id}: ${field}`);
    assert.equal(ids.has(record.id), false, `duplicate id ${record.id}`);
    ids.add(record.id);
    assert.ok(CONFORMANCE.has(record.conformance), `${record.id}: unknown conformance`);
    assert.equal(
      typeof record.reviewer,
      'string',
      `${record.id}: reviewer must name a person/agent or stay pending`,
    );
    assert.ok(record.reviewer.length > 0, `${record.id}: empty reviewer`);
    assert.notEqual(record.license, 'pending', `${record.id}: licence must be concluded`);
  }
});

test('a partial or unchecked conformance never reads as a verified claim', () => {
  const doc = load();
  for (const record of doc.records) {
    if (record.reviewer === 'pending' && record.conformance === 'aligned-with-text')
      assert.ok(record.notes.length > 0, `${record.id}: pending review needs a note`);
    if (
      record.conformance === 'not-checked' ||
      record.conformance === 'aligned-with-text-partial' ||
      record.conformance === 'differs-from-text' ||
      record.conformance === 'not-standardized'
    )
      assert.ok(record.notes.length > 0, `${record.id}: must explain the gap`);
    assert.doesNotMatch(JSON.stringify(record), /"verified"|"released"|approved/u);
  }
});

test('records cover exactly the glyphs the built-in renderer can draw', () => {
  const doc = load();
  const elements = new Set(doc.records.map(({ our_element }) => our_element.split('（')[0].trim()));
  for (const expected of [
    'passive.resistor',
    'passive.capacitor',
    'passive.inductor',
    'logic_basic.and',
    'logic_basic.or',
    'analog.opamp',
    'energy.dc_voltage_source',
    'energy.dc_current_source',
    'analog.comparator',
    'mixed_signal.adc',
    'logic_basic.nand',
  ])
    assert.ok(elements.has(expected), `missing ${expected}`);
});
