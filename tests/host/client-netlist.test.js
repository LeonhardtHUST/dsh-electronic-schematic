import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { compareGroups, groupsFromEnet } from '../../scripts/verify-client-netlist.mjs';

const read = (path) => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8'));

test('the archived client netlist matches the expected four groups', () => {
  const actual = groupsFromEnet(read('docs/evidence/eda-client-netlist/enet-sanitized.json'));
  const expected = read('docs/evidence/eda-client-netlist/groups.expected.json');
  const report = compareGroups(actual, expected);
  assert.equal(report.matches, true, JSON.stringify(report.rows.filter((r) => !r.matches)));
  assert.deepEqual(
    report.rows.map(({ net }) => net),
    ['MID', 'REF', 'VIN', 'VOUT'],
  );
});

test('a shorted or missing pin is reported, not smoothed over', () => {
  const expected = read('docs/evidence/eda-client-netlist/groups.expected.json');
  const broken = read('docs/evidence/eda-client-netlist/enet-sanitized.json');
  broken.components.find(({ ref }) => ref === 'R1').pins['2'] = 'VIN';
  const report = compareGroups(groupsFromEnet(broken), expected);
  assert.equal(report.matches, false);
  assert.deepEqual(report.rows.find(({ net }) => net === 'MID').actual, ['L1.1']);
});

test('the client merges only explicitly bound cross-page groups', () => {
  const actual = groupsFromEnet(read('docs/evidence/eda-client-two-page/enet-sanitized.json'));
  const expected = read('docs/evidence/eda-client-two-page/groups.expected.json');
  assert.equal(compareGroups(actual, expected).matches, true);
  assert.deepEqual(actual.get('NET_1'), ['R1.1', 'R3.1']);
  assert.deepEqual(actual.get('NET_2'), ['R3.2', 'R4.1'], 'child GND stays separate');
  assert.deepEqual(actual.get('NET_4'), ['R1.2', 'R2.1'], 'root GND stays separate');
});
