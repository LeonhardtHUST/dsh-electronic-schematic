import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import test from 'node:test';
import { exportPack } from '../../scripts/export-glyph-review-pack.mjs';
import { renderSchematic } from '../../src/render/index.js';

const root = realpathSync(tmpdir());

test('the review pack exports our own renders with a sign-off checklist', (t) => {
  const dir = mkdtempSync(join(root, 'glyph-pack-test-'));
  t.after(() => {
    const target = realpathSync(dir);
    assert.equal(target, dir);
    assert.equal(dirname(target), root);
    assert.match(basename(target), /^glyph-pack-test-[A-Za-z0-9]+$/u);
    rmSync(target, { recursive: true });
  });
  const output = join(dir, 'new', 'pack');
  const result = exportPack(output);
  assert.equal(result.dir, realpathSync(output));
  assert.equal(result.files.length, 4);
  assert.deepEqual(
    readdirSync(output).sort(),
    [...result.files, 'CHECKLIST.md', 'manifest.json'].sort(),
  );
  const manifest = JSON.parse(readFileSync(join(output, 'manifest.json'), 'utf8'));
  assert.equal(manifest.runtime_release, false);
  assert.equal(manifest.scope, 'review-material-only-not-verification');
  const ledger = readFileSync(
    new URL('../../docs/standards-audit/reference-files.sha256', import.meta.url),
  );
  assert.equal(manifest.reference_ledger_sha256, createHash('sha256').update(ledger).digest('hex'));
  const expectedFixtures = new Map([
    ['rlc-default.svg', 'rlc-series-parallel.ir.json'],
    ['opamp-default.svg', 'opamp-inverting.ir.json'],
    ['gates-distinctive.svg', 'mixed-gates.ir.json'],
    ['gates-rectangular.svg', 'mixed-gates.ir.json'],
  ]);
  for (const item of manifest.cases) {
    const input = item.input;
    const name = expectedFixtures.get(item.file);
    assert.ok(name);
    assert.equal(input?.fixture, `tests/fixtures/${name}`);
    const fixture = readFileSync(new URL(`../fixtures/${name}`, import.meta.url));
    assert.equal(input.bytes, fixture.length);
    assert.equal(input.sha256, createHash('sha256').update(fixture).digest('hex'));
    assert.equal(input.render_options.backend, 'svg');
    assert.equal(
      input.render_options.preset,
      item.file === 'gates-rectangular.svg' ? 'custom' : 'default',
    );
    const bytes = readFileSync(join(output, item.file));
    assert.equal(item.bytes, bytes.length);
    assert.equal(item.sha256, createHash('sha256').update(bytes).digest('hex'));
    const replayed = renderSchematic(JSON.parse(fixture), input.render_options);
    assert.deepEqual(Buffer.from(replayed.svg, 'utf8'), bytes);
    assert.ok(item.entries.length > 0);
    for (const entry of item.entries) assert.ok(entry.symbol && entry.standard && entry.page);
  }
  const checklist = readFileSync(join(output, 'CHECKLIST.md'), 'utf8');
  assert.match(checklist, /复核者：/u);
  assert.match(checklist, /签名：/u);
  assert.match(checklist, /\[ \] GB\/T 4728\.4—2018 S00555/u);
  assert.ok(
    manifest.cases.every(
      (item) => checklist.includes(item.sha256) && checklist.includes(item.input.sha256),
    ),
  );
  const distinctive = manifest.cases.find(({ file }) => file === 'gates-distinctive.svg');
  const rectangular = manifest.cases.find(({ file }) => file === 'gates-rectangular.svg');
  assert.equal(distinctive.input.sha256, rectangular.input.sha256);
  assert.notEqual(distinctive.sha256, rectangular.sha256);
  assert.doesNotMatch(checklist, /git rev-parse HEAD|全部条目与图形一致/u);
  const entries = (file) => manifest.cases.find((item) => item.file === file).entries;
  const rlc = entries('rlc-default.svg');
  assert.deepEqual(
    rlc.map(({ symbol }) => symbol),
    ['S00555', 'S00567', 'S00583', 'S00206'],
  );
  assert.equal(rlc.find(({ symbol }) => symbol === 'S00567').page, '8–9');
  const coil = rlc.find(({ symbol }) => symbol === 'S00583');
  assert.equal(coil.page, '12');
  assert.match(coil.focus, /原图未画外引线.*候选引线另核.*不借用.*S00585/u);
  const voltage = rlc.find(({ symbol }) => symbol === 'S00206');
  assert.equal(voltage.page, '61');
  assert.match(voltage.focus, /印刷 57 页中部.*同轴直径.*S00205.*横向直径.*不据此认定极性/u);
  assert.ok(checklist.includes(coil.focus) && checklist.includes(voltage.focus));
  assert.match(entries('opamp-default.svg')[0].focus, /原图为矩形.*内置为三角/u);
  const gates = entries('gates-rectangular.svg');
  assert.deepEqual(
    gates.map(({ symbol, page }) => [symbol, page]),
    [
      ['S01566', '1259'],
      ['S01567', '1260'],
    ],
  );
  assert.ok(gates.every(({ standard }) => standard === 'IEC 60617:2025-06-03 快照'));
  for (const entry of manifest.cases.flatMap(({ entries: rows }) => rows)) {
    const { path, sha256 } = entry.reference_document;
    assert.ok(ledger.toString('utf8').split(/\r?\n/u).includes(`${sha256}  ${path}`));
    assert.ok(checklist.includes(sha256));
  }
  assert.match(rlc.find(({ symbol }) => symbol === 'S00206').reference_document.path, /第2部分/u);
  assert.match(gates[0].reference_document.path, /Snapshot_2025-06-03/u);
  assert.deepEqual(gates[0].reference_document, gates[1].reference_document);
  const links = (file) =>
    entries(file).flatMap(({ candidates }) =>
      candidates.map(({ designator, audit_record_id, relationship }) => [
        designator,
        audit_record_id,
        relationship,
      ]),
    );
  assert.deepEqual(links('rlc-default.svg'), [
    ['R1', 'passive.resistor.rect', 'candidate-reference'],
    ['C1', 'passive.capacitor.plates', 'candidate-reference'],
    ['L1', 'passive.inductor.semicircles', 'candidate-reference'],
    ['V1', 'power.dc-voltage-source.circle', 'candidate-reference'],
  ]);
  assert.deepEqual(links('opamp-default.svg'), [
    ['U1', 'analog.opamp.triangle', 'comparison-only'],
  ]);
  assert.deepEqual(links('gates-distinctive.svg'), [
    ['U1', 'logic.and.distinctive', 'comparison-only'],
    ['U2', 'logic.or.distinctive', 'comparison-only'],
  ]);
  assert.deepEqual(links('gates-rectangular.svg'), [
    ['U2', 'logic.or.rectangular', 'candidate-reference'],
    ['U1', 'logic.and.rectangular', 'candidate-reference'],
  ]);
  for (const { entries } of manifest.cases)
    for (const { candidates } of entries)
      for (const { audit_record_id } of candidates) assert.ok(checklist.includes(audit_record_id));
});

test('the export guard uses the real directory, including for new subdirectories', (t) => {
  const repo = realpathSync(new URL('../..', import.meta.url));
  const inside = mkdtempSync(join(repo, '..glyph-pack-test-'));
  const outside = mkdtempSync(join(root, 'glyph-pack-link-'));
  t.after(() => {
    for (const [dir, parent, prefix] of [
      [inside, repo, /^\.\.glyph-pack-test-/u],
      [outside, root, /^glyph-pack-link-/u],
    ]) {
      assert.equal(realpathSync(dir), dir);
      assert.equal(dirname(dir), parent);
      assert.match(basename(dir), prefix);
      rmSync(dir, { recursive: true });
    }
  });
  const alias = join(outside, 'alias');
  symlinkSync(inside, alias, 'junction');
  for (const target of [inside, alias, join(alias, 'new', 'pack')]) {
    assert.throws(() => exportPack(target), { code: 'OUTSIDE_REPO_ONLY' });
  }
  assert.equal(existsSync(join(inside, 'manifest.json')), false);
  assert.equal(existsSync(join(inside, 'new')), false);
});

test('an occupied directory leaves all previous material unchanged', (t) => {
  for (const existing of [
    'gates-rectangular.svg',
    'CHECKLIST.md',
    'manifest.json',
    'private-reference.pdf',
  ]) {
    const dir = mkdtempSync(join(root, 'glyph-pack-collision-'));
    t.after(() => {
      const target = realpathSync(dir);
      assert.equal(target, dir);
      assert.equal(dirname(target), root);
      assert.match(basename(target), /^glyph-pack-collision-[A-Za-z0-9]+$/u);
      rmSync(target, { recursive: true });
    });
    const sentinel = join(dir, existing);
    writeFileSync(sentinel, 'prior review material', { flag: 'wx' });
    assert.throws(() => exportPack(dir), { code: 'EEXIST' });
    assert.deepEqual(readdirSync(dir), [existing]);
    assert.equal(readFileSync(sentinel, 'utf8'), 'prior review material');
  }
});

test('the pack refuses to write inside the repository or without a directory', (t) => {
  assert.throws(() => exportPack(), { code: 'USAGE' });
  const repoPath = join(realpathSync(new URL('.', import.meta.url)), 'pack-should-not-exist');
  assert.throws(() => exportPack(repoPath), { code: 'OUTSIDE_REPO_ONLY' });
  assert.equal(existsSync(repoPath), false);
  void t;
});
