import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { toFlatPassiveDesign } from './export-eprj3-flat-pages.mjs';

const folder = new URL('../docs/evidence/eprj3-passive/', import.meta.url);
const fixture = (kind) => new URL(`bound-pages.${kind}.json`, folder);
const read = (kind) => JSON.parse(readFileSync(fixture(kind), 'utf8'));
const sortedGroups = (map) => [...map.values()].map((g) => g.sort()).sort();

test('only explicit links unite nets and reused passive references become unique', () => {
  const wrapper = read('wrapper');
  const packages = read('footprints');
  const original = structuredClone({ wrapper, packages });
  const { design, part_map } = toFlatPassiveDesign(wrapper, packages);
  assert.equal(design.skipPcb, true);
  assert.deepEqual(
    design.blocks.map(({ sheet, parts }) => [sheet, parts]),
    [
      [1, ['R1', 'R2']],
      [2, ['R3', 'R4']],
    ],
  );
  assert.deepEqual(
    part_map.map(({ path, source_id, target_id }) => [path.join('/'), source_id, target_id]),
    [
      ['top', 'R1', 'R1'],
      ['top', 'R2', 'R2'],
      ['top/child', 'R1', 'R3'],
      ['top/child', 'R2', 'R4'],
    ],
  );
  const groups = new Map();
  for (const { id, pins } of design.parts) {
    for (const [pin, net] of Object.entries(pins)) {
      if (!groups.has(net)) groups.set(net, []);
      groups.get(net).push(`${id}.${pin}`);
    }
  }
  assert.deepEqual(sortedGroups(groups), [
    ['R1.1', 'R3.1'],
    ['R1.2', 'R2.1'],
    ['R2.2', 'R4.2'],
    ['R3.2', 'R4.1'],
  ]);
  assert.deepEqual(design.powers, { REF: 'down' });
  assert.deepEqual(groups.get('REF'), ['R2.2', 'R4.2']);
  assert.deepEqual({ wrapper, packages }, original);
});

test('project design is stable when declarations arrive in another order', () => {
  const d = read('wrapper');
  const f = read('footprints');
  const first = toFlatPassiveDesign(d, f);
  for (const { ir } of d.instances) {
    ir.components.reverse();
    ir.nets = Object.fromEntries(Object.entries(ir.nets).reverse());
  }
  d.instances.reverse();
  d.global_nets[0].endpoints.reverse();
  f.reverse();
  assert.deepEqual(toFlatPassiveDesign(d, f), first);
});

test('source page numbers are not target sheet identity or a cross-page binding', () => {
  const wrapper = read('wrapper');
  const packages = read('footprints');
  const expected = toFlatPassiveDesign(wrapper, packages);
  for (const [rootPage, branchPage] of [
    [8, 2],
    [7, 7],
  ]) {
    const input = structuredClone(wrapper);
    input.instances[0].ir.source.page = rootPage;
    input.instances[1].ir.source.page = branchPage;
    const snapshot = structuredClone(input);
    assert.deepEqual(toFlatPassiveDesign(input, packages), expected);
    assert.deepEqual(input, snapshot);
  }
  for (const page of [0, 2.5, '2']) {
    const input = structuredClone(wrapper);
    input.instances[1].ir.source.page = page;
    assert.throws(() => toFlatPassiveDesign(input, packages), {
      code: 'EPRJ3_FLAT_PAGES_UNSUPPORTED',
    });
  }
});

test('refuses disconnected singleton, same-page short, multiple references and unsupported mappings', () => {
  const mutations = [
    (d) => {
      d.port_links = [];
    },
    (d) => {
      d.global_nets[0].endpoints.push({ instance: ['top'], net: 'GND' });
    },
    (d) => {
      d.instances[1].ir.nets.GND.spice_ground = true;
    },
    (d) => {
      delete d.instances[0].ir.nets.REF_A.spice_ground;
    },
    (d) => {
      d.instances[1].ir.read_status = 'provisional';
    },
    (d) => {
      d.instances[1].ir.components[0].type = 'energy.dc_voltage_source';
    },
    (_d, f) => {
      f[1].footprints.R1 = 'SOT23';
    },
    (_d, f) => {
      f[1].path = ['top'];
    },
    (_d, f) => {
      f[1].path = ['other'];
    },
    (d) => {
      d.instances.push(d.instances[1]);
    },
  ];
  for (const mutate of mutations) {
    const d = read('wrapper');
    const f = read('footprints');
    mutate(d, f);
    assert.throws(() => toFlatPassiveDesign(d, f), { code: 'EPRJ3_FLAT_PAGES_UNSUPPORTED' });
  }
});

test('CLI emits a design receipt; failure does not print an input path', () => {
  const cli = fileURLToPath(new URL('./export-eprj3-flat-pages.mjs', import.meta.url));
  const run = (...args) =>
    spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', timeout: 60_000 });
  const ok = run(fileURLToPath(fixture('wrapper')), fileURLToPath(fixture('footprints')));
  assert.equal(ok.status, 0, ok.stderr);
  assert.deepEqual(JSON.parse(ok.stdout), toFlatPassiveDesign(read('wrapper'), read('footprints')));
  const invalid = run(fileURLToPath(fixture('wrapper')), 'ENSURE_NOT_ECHOED');
  assert.equal(invalid.status, 1);
  assert.equal(invalid.stdout, '');
  assert.equal(invalid.stderr, 'EPRJ3_FLAT_PAGES_UNSUPPORTED\n');
});
