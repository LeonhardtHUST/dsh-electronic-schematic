import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkClientArchive, verifyClientArchive } from '../../scripts/verify-client-archive.mjs';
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

test('the archived rebuilt single-page ENET still matches the four groups', () => {
  const file = fileURLToPath(
    new URL(
      '../../docs/evidence/eda-client-netlist-rebuild-2026-12-06/dsh-passive-fixture.enet',
      import.meta.url,
    ),
  );
  const bytes = readFileSync(file);
  assert.equal(bytes.length, 7658);
  assert.equal(
    createHash('sha256').update(bytes).digest('hex'),
    '9692dbd3d6f6efdf8cca9a466dc1c4728266d6cca31231f6a4596f95a4ae76be',
  );
  const expected = read('docs/evidence/eda-client-netlist/groups.expected.json');
  const report = compareGroups(groupsFromEnet(JSON.parse(bytes.toString('utf8'))), expected);
  assert.equal(report.matches, true, JSON.stringify(report.rows.filter((row) => !row.matches)));
  assert.deepEqual(
    report.rows.map(({ net }) => net),
    ['MID', 'REF', 'VIN', 'VOUT'],
  );
});

test('the archived rebuilt RC ENET matches its three groups', () => {
  const file = fileURLToPath(
    new URL(
      '../../docs/evidence/eda-client-netlist-rc-2026-12-06/dsh-rc-fixture.enet',
      import.meta.url,
    ),
  );
  const bytes = readFileSync(file);
  assert.equal(bytes.length, 6022);
  assert.equal(
    createHash('sha256').update(bytes).digest('hex'),
    'cf647512cce3dd06d735b1fc4793c34b51e27d53042acdc967c4646839e8eda3',
  );
  const expected = read('docs/evidence/eda-client-netlist-rc-2026-12-06/groups.expected.json');
  const report = compareGroups(groupsFromEnet(JSON.parse(bytes.toString('utf8'))), expected);
  assert.equal(report.matches, true, JSON.stringify(report.rows.filter((row) => !row.matches)));
  assert.deepEqual(
    report.rows.map(({ net }) => net),
    ['REF', 'VIN', 'VOUT'],
  );
});

test('the archived flat two-sheet ENET keeps BUS merged and the two return groups', () => {
  const file = fileURLToPath(
    new URL(
      '../../docs/evidence/eda-client-flat-two-sheet-2026-12-06/dsh-flat-two-sheet-fixture.enet',
      import.meta.url,
    ),
  );
  const bytes = readFileSync(file);
  assert.equal(bytes.length, 7530);
  assert.equal(
    createHash('sha256').update(bytes).digest('hex'),
    '122b842053816ff5da3629234bdf4721de455bd09a69a9453c5bdfb619b53e45',
  );
  const expected = read('docs/evidence/eda-client-flat-two-sheet-2026-12-06/groups.expected.json');
  const report = compareGroups(groupsFromEnet(JSON.parse(bytes.toString('utf8'))), expected);
  assert.equal(report.matches, true, JSON.stringify(report.rows.filter((row) => !row.matches)));
  assert.deepEqual(
    report.rows.map(({ net }) => net),
    ['BUS', 'REF_A', 'RETURN_B'],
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

test('an ENET evidence set cannot hide duplicate devices or anonymous multi-pin records', () => {
  const archived = read('docs/evidence/eda-client-netlist/enet-sanitized.json');
  const duplicate = structuredClone(archived.components[0]);
  const invalid = { code: 'CLIENT_ENET_INVALID' };
  assert.throws(
    () => groupsFromEnet({ ...archived, components: [...archived.components, duplicate] }),
    invalid,
  );
  const raw = {
    components: {
      idA: { props: { Designator: 'R1' }, pinInfoMap: { 1: { net: 'VIN' }, 2: { net: 'MID' } } },
      idB: { props: { Designator: '#FLAG' }, pinInfoMap: { 1: { net: 'REF' } } },
    },
  };
  assert.deepEqual(
    [...groupsFromEnet(raw)],
    [
      ['VIN', ['R1.1']],
      ['MID', ['R1.2']],
    ],
  );
  for (const rest of [
    { props: { Designator: '#FLAG' }, pinInfoMap: raw.components.idA.pinInfoMap },
    { pinInfoMap: raw.components.idA.pinInfoMap },
    { props: { Designator: 'R1' }, pinInfoMap: { 2: { net: 'MID' } } },
    { props: { Designator: 'R2' }, pinInfoMap: { 1: { net: 42 } } },
  ]) {
    assert.throws(() => groupsFromEnet({ components: { ...raw.components, idC: rest } }), invalid);
  }
});

test('group comparison requires a nonempty oracle with one net per qualified terminal', () => {
  for (const expected of [{}, { N: [] }, { N: ['R1.1'], M: ['R1.1'] }, { N: ['R1.1', 'R1.1'] }]) {
    assert.throws(() => compareGroups(new Map(), expected), { code: 'CLIENT_ENET_INVALID' });
  }
});

test('client verifier CLI rejects duplicate decoded keys without partial output', (t) => {
  const root = realpathSync(tmpdir());
  const dir = mkdtempSync(join(root, 'client-netlist-'));
  const enet = join(dir, 'enet.json');
  const expected = join(dir, 'expected.json');
  t.after(() => {
    assert.equal(realpathSync(dir), dir);
    assert.equal(dirname(dir), root);
    assert.match(basename(dir), /^client-netlist-[A-Za-z0-9]+$/u);
    for (const file of [enet, expected]) {
      assert.equal(realpathSync(file), file);
      unlinkSync(file);
    }
    rmdirSync(dir);
  });
  const cli = fileURLToPath(new URL('../../scripts/verify-client-netlist.mjs', import.meta.url));
  const run = (document, oracle) => {
    writeFileSync(enet, document);
    writeFileSync(expected, oracle);
    const result = spawnSync(process.execPath, [cli, enet, expected], {
      encoding: 'utf8',
      timeout: 5000,
    });
    assert.ifError(result.error);
    return result;
  };
  const good = '{"components":[{"ref":"R1","pins":{"1":"VIN"}}]}';
  assert.equal(run(good, '{"VIN":["R1.1"]}').status, 0);
  assert.equal(run(good, '{"VOUT":["R1.1"]}').status, 2);
  for (const [document, oracle] of [
    [good.replace('"1":"VIN"', '"1":"X","\\u0031":"VIN"'), '{"VIN":["R1.1"]}'],
    [good, '{"VIN":["R1.2"],"V\\u0049N":["R1.1"]}'],
  ]) {
    const result = run(document, oracle);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.equal(result.stderr.trim(), 'verify-client-netlist: CLIENT_ENET_INVALID');
  }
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

for (const [name, bound] of [
  ['single-page', true],
  ['bound-two-page', null],
]) {
  test(`${name} client archive matches component inventory and separately recorded evidence`, () => {
    const result = verifyClientArchive(name);
    assert.equal(result.scope, 'fixed-sanitized-client-archive-consistency-only');
    assert.equal(result.groups_match, true);
    assert.equal(result.manifest_groups_match, true);
    assert.equal(result.component_metadata_matches, true);
    assert.equal(result.recorded_raw_metadata_matches, true);
    assert.equal(result.recorded_projection_matches, true);
    assert.equal(result.recorded_export_inventory_matches, name === 'single-page' ? null : true);
    assert.equal(result.recorded_sanitized_digests_match, bound);
    assert.deepEqual(result.mismatched_parts, []);
    assert.equal(result.matches, true);
  });
}

test('matching groups do not excuse a wrong projection roster or contradictory export count', () => {
  const root = 'docs/evidence/eda-client-two-page';
  const archive = {
    document: read(`${root}/enet-sanitized.json`),
    expected: read(`${root}/groups.expected.json`),
    manifest: read(`${root}/manifest.json`),
  };
  for (const [mutate, field] of [
    [
      (m) => {
        m.project.pages.pop();
      },
      'recorded_projection_matches',
    ],
    [
      (m) => {
        m.export_file.name = 'different.enet';
      },
      'recorded_projection_matches',
    ],
    [
      (m) => {
        m.verification.matches = false;
      },
      'manifest_groups_match',
    ],
    [
      (m) => {
        m.export_file.components = 5;
      },
      'recorded_export_inventory_matches',
    ],
    [
      (m) => {
        m.export_file.without_designator = 1;
      },
      'recorded_export_inventory_matches',
    ],
    [
      (m) => {
        delete m.export_file.pinless_components;
      },
      'recorded_export_inventory_matches',
    ],
  ]) {
    const copy = structuredClone(archive);
    mutate(copy.manifest);
    const checked = checkClientArchive('bound-two-page', copy);
    assert.equal(checked.groups_match, true);
    assert.equal(checked.recorded_raw_metadata_matches, true);
    assert.equal(checked[field], false, field);
    assert.equal(checked.matches, false);
  }
});

test('unchanged pin groups cannot vouch for device, footprint or archive metadata', () => {
  const root = 'docs/evidence/eda-client-netlist';
  const archive = {
    document: read(`${root}/enet-sanitized.json`),
    expected: read(`${root}/groups.expected.json`),
    manifest: read(`${root}/manifest.json`),
  };
  const mutations = [
    [
      ({ document }) => {
        document.components.find(({ ref }) => ref === 'C1').device = 'IND';
      },
      'component_metadata_matches',
      ['C1'],
    ],
    [
      ({ document }) => {
        document.components.find(({ ref }) => ref === 'L1').footprint = 'R0603';
      },
      'component_metadata_matches',
      ['L1'],
    ],
    [
      ({ document }) => {
        document.components.push({ ref: 'R9', device: 'RES', footprint: 'R0603', pins: {} });
      },
      'component_metadata_matches',
      [],
    ],
    [
      ({ document }) => {
        document.components.find(({ ref }) => ref === 'R1').pins['3'] = '';
      },
      'component_metadata_matches',
      ['R1'],
    ],
    [
      ({ manifest }) => {
        manifest.export_file.bytes++;
      },
      'recorded_raw_metadata_matches',
      [],
    ],
    [
      ({ manifest }) => {
        manifest.verification.groups.VOUT = ['C1.1'];
      },
      'manifest_groups_match',
      [],
    ],
  ];
  for (const [mutate, field, parts] of mutations) {
    const copy = structuredClone(archive);
    mutate(copy);
    const result = checkClientArchive('single-page', copy);
    assert.equal(result.groups_match, true);
    assert.equal(result[field], false, field);
    assert.deepEqual(result.mismatched_parts, parts);
    assert.equal(result.matches, false);
  }
});
