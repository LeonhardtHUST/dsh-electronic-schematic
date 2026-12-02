import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { compareGroups, groupsFromEnet } from '../../scripts/verify-client-netlist.mjs';
import { toFlatPassiveDesign } from '../../scripts/export-eprj3-flat-pages.mjs';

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

test('this flat two-page client readback retains projected cross-page groups and separate local nets', () => {
  const actual = groupsFromEnet(read('docs/evidence/eda-client-two-page/enet-sanitized.json'));
  const expected = read('docs/evidence/eda-client-two-page/groups.expected.json');
  assert.equal(compareGroups(actual, expected).matches, true);
  assert.deepEqual(actual.get('NET_1'), ['R1.1', 'R3.1']);
  assert.deepEqual(actual.get('NET_2'), ['R3.2', 'R4.1'], 'child GND stays separate');
  assert.deepEqual(actual.get('NET_4'), ['R1.2', 'R2.1'], 'root GND stays separate');
});

test('declared bindings project to the same pins and names as the archived client readback', () => {
  const wrapper = read('docs/evidence/eprj3-passive/bound-pages.wrapper.json');
  const footprints = read('docs/evidence/eprj3-passive/bound-pages.footprints.json');
  const { design, part_map } = toFlatPassiveDesign(wrapper, footprints);
  const { components } = read('docs/evidence/eda-client-two-page/enet-sanitized.json');
  assert.deepEqual(design.sheetNames, ['RootSheet', 'BranchSheet']);
  assert.deepEqual(
    part_map.map(({ source_id, target_id, sheet }) => [source_id, target_id, sheet]),
    [
      ['R1', 'R1', 'RootSheet'],
      ['R2', 'R2', 'RootSheet'],
      ['R1', 'R3', 'BranchSheet'],
      ['R2', 'R4', 'BranchSheet'],
    ],
  );
  const ordered = (parts) => parts.toSorted((a, b) => a.ref.localeCompare(b.ref));
  assert.deepEqual(
    ordered(design.parts.map(({ id, pins }) => ({ ref: id, pins }))),
    ordered(components.map(({ ref, pins }) => ({ ref, pins }))),
  );
});

for (const sample of ['eda-client-netlist', 'eda-client-two-page']) {
  test(`${sample} recorded export digest and size agree with API evidence metadata`, () => {
    const root = `docs/evidence/${sample}`;
    const manifest = read(`${root}/manifest.json`);
    const { raw } = read(`${root}/enet-sanitized.json`);
    assert.match(raw.sha256, /^[a-f0-9]{64}$/);
    for (const { bytes, sha256 } of [manifest.read, manifest.export_file]) {
      assert.equal(bytes, raw.bytes);
      assert.equal(sha256, raw.sha256);
    }
  });
}
