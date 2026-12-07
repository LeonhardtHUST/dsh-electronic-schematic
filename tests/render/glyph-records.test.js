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
  assert.equal(doc.runtime_release, false);
  assert.equal(doc.reviewer_default, 'pending');
  assert.equal(doc.license_default, 'owner-confirmed-original-drawings-20261207');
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
    assert.equal(
      record.license,
      'owner-confirmed-original-drawings-20261207',
      `${record.id}: licence decision must be recorded`,
    );
  }
});

const measurementOwner = new Map([
  ['energy.dc-current-source.transverse-diameter', 'energy.dc-current-source.circle-arrow'],
  ['analog.opamp.supply-stub', 'analog.opamp.triangle'],
  ['switch.spst.open-blade', 'switch.spst.blade'],
  ['switch.spst.terminals', 'switch.spst.blade'],
]);

function assertGeometryLinks(records, measurements) {
  const owners = new Map();
  for (const record of records) {
    if (!Object.hasOwn(record, 'builtin_geometry_checks')) continue;
    assert.match(record.our_backend, /^builtin-svg(?:（[^）]+）)?$/u, record.id);
    assert.ok(
      Array.isArray(record.builtin_geometry_checks) && record.builtin_geometry_checks.length,
      `${record.id}: expected nonempty geometry links`,
    );
    for (const id of record.builtin_geometry_checks) {
      assert.equal(owners.has(id), false, `multiple records claim ${id}`);
      owners.set(id, record.id);
    }
  }
  const expected = new Map(measurements.map(({ id }) => [id, measurementOwner.get(id) ?? id]));
  assert.equal(expected.size, measurements.length, 'duplicate geometry measurement IDs');
  for (const [id, owner] of expected)
    assert.equal(owners.get(id), owner, `wrong or missing owner: ${id}`);
  for (const id of owners.keys())
    assert.ok(expected.has(id), `unknown geometry measurement: ${id}`);
}

const storedGeometry = () =>
  JSON.parse(
    readFileSync(
      new URL('../../docs/standards-audit/geometry-audit.json', import.meta.url),
      'utf8',
    ),
  );

test('every stored candidate geometry reading links to exactly one built-in glyph record', () => {
  const geometry = storedGeometry();
  assert.equal(geometry.scope, 'builtin-preview-candidate-geometry-only');
  assert.equal(geometry.runtime_release, false);
  assertGeometryLinks(load().records, geometry.measured);
});

test('geometry links cannot be stale, borrowed, duplicated or assigned to another backend', () => {
  const { measured } = storedGeometry();
  for (const [change, reason] of [
    [
      (record) => record.builtin_geometry_checks.push('stale.contract'),
      /unknown geometry measurement/u,
    ],
    [
      (record) => {
        record.builtin_geometry_checks = [];
      },
      /expected nonempty geometry links/u,
    ],
    [
      (record) => record.builtin_geometry_checks.push('passive.capacitor.plates'),
      /multiple records claim/u,
    ],
    [
      (record) => {
        record.our_backend = 'builtin-svg + circuitikz';
      },
      /passive\.resistor\.rect/u,
    ],
  ]) {
    const { records } = load();
    change(records.find(({ id }) => id === 'passive.resistor.rect'));
    assert.throws(() => assertGeometryLinks(records, measured), reason);
  }
  const { records } = load();
  const and = records.find(({ id }) => id === 'logic.and.rectangular');
  const or = records.find(({ id }) => id === 'logic.or.rectangular');
  [and.builtin_geometry_checks, or.builtin_geometry_checks] = [
    or.builtin_geometry_checks,
    and.builtin_geometry_checks,
  ];
  assert.throws(() => assertGeometryLinks(records, measured), /wrong or missing owner/u);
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
