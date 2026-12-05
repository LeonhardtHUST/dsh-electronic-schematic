import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { exportPack, reviewEntry } from './export-glyph-review-pack.mjs';
import { verifyGlyphReviewPack } from './verify-glyph-review-pack.mjs';

function setup(t) {
  const root = realpathSync(tmpdir());
  const dir = mkdtempSync(join(root, 'dsh-glyph-pack-verify-'));
  t.after(() => {
    const target = realpathSync(dir);
    assert.equal(target, dir);
    assert.equal(dirname(target), root);
    assert.match(basename(target), /^dsh-glyph-pack-verify-[A-Za-z0-9]+$/u);
    rmSync(target, { recursive: true });
  });
  const output = join(dir, 'pack');
  const { manifest, manifest_sha256 } = exportPack(output);
  return { dir, output, manifest, manifestSha256: manifest_sha256 };
}

const cli = fileURLToPath(new URL('./verify-glyph-review-pack.mjs', import.meta.url));
const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });

test('a review reference needs the exact reference edition, not only a matching symbol identifier', () => {
  const symbol = 'S01567';
  const reference = 'IEC 60617:2025-06-03 snapshot';
  const selected = 'IEC 60617:2026 DB';
  const record = 'logic.and.rectangular';
  const report = {
    components: [
      {
        id: 'U1',
        audit_records: [record],
        logic_shape: 'rectangular',
        symbol_origin: {
          symbol_identifier: symbol,
          standard: reference,
          selected_standard: selected,
        },
      },
    ],
  };
  const getRelationship = (id, standard) =>
    reviewEntry([id, standard, '1260', 'mock review', [['U1', record, 'rectangular']]], report)
      .candidates[0].relationship;
  assert.equal(getRelationship(symbol, reference), 'candidate-reference');
  assert.equal(getRelationship(symbol, 'IEC 60617:2025-06-03 快照'), 'candidate-reference');
  assert.equal(getRelationship(symbol, 'IEC 60617:2025-06-04 快照'), 'comparison-only');
  assert.equal(getRelationship(symbol, selected), 'comparison-only');
  assert.equal(getRelationship(symbol, 'GB/T 4728.12-2022'), 'comparison-only');
  assert.equal(getRelationship('S01566', reference), 'comparison-only');
});

test('review pack verification is read-only and detects a same-length SVG change', (t) => {
  const { output, manifest } = setup(t);
  const result = run(output);
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.matches, true);
  assert.equal(report.runtime_release, false);
  assert.equal(report.scope, 'supplied-manifest-and-svg-bytes-only');
  assert.deepEqual(
    report.files,
    manifest.cases.map(({ file, bytes, sha256 }) => ({ file, bytes, sha256, matches: true })),
  );
  const svg = join(output, 'gates-rectangular.svg');
  const changed = readFileSync(svg);
  changed[0] ^= 1;
  writeFileSync(svg, changed);
  const mismatch = run(output);
  assert.equal(mismatch.status, 2, mismatch.stderr);
  assert.deepEqual(
    JSON.parse(mismatch.stdout)
      .files.filter(({ matches }) => !matches)
      .map(({ file }) => file),
    ['gates-rectangular.svg'],
  );
  assert.deepEqual(readFileSync(svg), changed, 'verification must not repair or rewrite files');
});

test('an out-of-band manifest digest covers reference metadata and coordinated SVG updates', (t) => {
  const { output, manifest, manifestSha256 } = setup(t);
  const manifestFile = join(output, 'manifest.json');
  const original = readFileSync(manifestFile);
  const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
  assert.equal(manifestSha256, sha256(original));
  const pinned = () => run(output, '--manifest-sha256', manifestSha256);
  const positive = pinned();
  assert.equal(positive.status, 0, positive.stderr);
  assert.deepEqual(JSON.parse(positive.stdout).manifest, { sha256: manifestSha256, matches: true });
  assert.equal(JSON.parse(positive.stdout).scope, 'pinned-manifest-and-svg-bytes-only');

  const assertPinnedMismatch = () => {
    assert.equal(run(output).status, 0, 'the unpinned pack is still internally consistent');
    const result = pinned();
    assert.equal(result.status, 2, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.matches, false);
    assert.equal(report.manifest.matches, false);
    assert.equal(report.runtime_release, false);
    assert.ok(report.files.every(({ matches }) => matches));
  };
  writeFileSync(manifestFile, original.toString('utf8').replaceAll('\n', '\r\n'));
  assertPinnedMismatch();

  const [first] = manifest.cases;
  first.entries[0].reference_document.sha256 = '0'.repeat(64);
  writeFileSync(manifestFile, JSON.stringify(manifest));
  assertPinnedMismatch();

  const svg = join(output, first.file);
  const modified = Buffer.concat([readFileSync(svg), Buffer.from('\n')]);
  writeFileSync(svg, modified);
  first.sha256 = sha256(modified);
  first.bytes = modified.length;
  writeFileSync(manifestFile, JSON.stringify(manifest));
  assertPinnedMismatch();

  for (const suffix of [
    ['--manifest-sha256'],
    ['--manifest-sha256', `${manifestSha256}\n`],
    ['--other', manifestSha256],
  ]) {
    const invalid = run(output, ...suffix);
    assert.equal(invalid.status, 1);
    assert.equal(invalid.stdout, '');
    assert.match(invalid.stderr, /PACK_USAGE/u);
  }
});

test('local replay uses the checkout recipe, not input paths, options or digests from the pack', (t) => {
  const { output, manifest, manifestSha256 } = setup(t);
  const names = ['manifest.json', ...manifest.cases.map(({ file }) => file)];
  const snapshot = () => names.map((name) => readFileSync(join(output, name)));
  const replay = (exit) => {
    const before = snapshot();
    const result = run(output, '--replay-local');
    assert.equal(result.status, exit, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.scope, 'local-fixed-recipe-and-svg-bytes-only');
    assert.equal(report.runtime_release, false);
    assert.equal(report.local_replay.manifest_sha256, manifestSha256);
    assert.equal(report.matches, exit === 0);
    assert.deepEqual(snapshot(), before);
    return report;
  };
  assert.ok(replay(0).local_replay.files.every(({ matches }) => matches));

  const [first] = manifest.cases;
  first.input.fixture = '../does-not-exist.ir.json';
  first.input.render_options = { backend: 'circuitikz', preset: 'gbt-strict' };
  const manifestFile = join(output, 'manifest.json');
  writeFileSync(manifestFile, JSON.stringify(manifest));
  assert.equal(run(output).status, 0);
  const wrongRecipe = replay(2);
  assert.equal(wrongRecipe.manifest.matches, false);
  assert.ok(wrongRecipe.local_replay.files.every(({ matches }) => matches));

  const legacy = structuredClone(manifest);
  for (const item of legacy.cases) delete item.input;
  writeFileSync(manifestFile, JSON.stringify(legacy));
  assert.equal(run(output).status, 0);
  assert.equal(replay(2).manifest.matches, false);

  const svgFile = join(output, first.file);
  const changed = Buffer.concat([readFileSync(svgFile), Buffer.from('\n')]);
  writeFileSync(svgFile, changed);
  first.bytes = changed.length;
  first.sha256 = createHash('sha256').update(changed).digest('hex');
  writeFileSync(manifestFile, JSON.stringify(manifest));
  assert.equal(run(output).status, 0);
  const changedSvg = replay(2);
  assert.ok(changedSvg.files.every(({ matches }) => matches));
  assert.deepEqual(
    changedSvg.local_replay.files.filter(({ matches }) => !matches),
    [{ file: first.file, matches: false }],
  );
});

test('a duplicate key, false release claim or changed SVG roster invalidates the manifest', (t) => {
  const { output, manifest } = setup(t);
  const file = join(output, 'manifest.json');
  const json = JSON.stringify(manifest);
  for (const value of [
    json.replace('{', '{"runtime_release":true,'),
    JSON.stringify({ ...manifest, runtime_release: true }),
    JSON.stringify({ ...manifest, cases: manifest.cases.slice(1) }),
    JSON.stringify({ ...manifest, cases: [manifest.cases[1], ...manifest.cases.slice(1)] }),
    JSON.stringify({
      ...manifest,
      cases: [{ ...manifest.cases[0], file: '../rlc-default.svg' }, ...manifest.cases.slice(1)],
    }),
  ]) {
    writeFileSync(file, value);
    assert.throws(() => verifyGlyphReviewPack(output), { code: 'PACK_MANIFEST_INVALID' });
  }
  const invalid = run(output);
  assert.equal(invalid.status, 1);
  assert.equal(invalid.stdout, '');
  assert.match(invalid.stderr, /PACK_MANIFEST_INVALID/u);
  assert.equal(run().status, 1);
});

test('valid SVG and manifest hashes do not excuse an unexpected pack member', (t) => {
  const { output, manifestSha256 } = setup(t);
  // Synthetic stand-in, never a copy of a standard original.
  const extra = join(output, 'unexpected-reference.pdf');
  writeFileSync(extra, 'not a real PDF');
  for (const args of [[], ['--manifest-sha256', manifestSha256], ['--replay-local']]) {
    const result = run(output, ...args);
    assert.equal(result.status, 1, result.stderr || result.stdout);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /PACK_MEMBERS_INVALID/u);
    assert.doesNotMatch(result.stderr, /unexpected-reference/u);
  }
  assert.equal(readFileSync(extra, 'utf8'), 'not a real PDF');
});

test('an incomplete copy without the checklist cannot verify', (t) => {
  const { dir, output, manifest } = setup(t);
  const incomplete = join(dir, 'incomplete');
  mkdirSync(incomplete);
  for (const file of ['manifest.json', ...manifest.cases.map((item) => item.file)])
    writeFileSync(join(incomplete, file), readFileSync(join(output, file)));
  assert.throws(() => verifyGlyphReviewPack(incomplete), { code: 'PACK_IO' });
  writeFileSync(join(incomplete, 'CHECKLIST.md'), 'Reviewer may annotate the checklist.');
  assert.equal(
    verifyGlyphReviewPack(incomplete).matches,
    true,
    'checklist content is not authenticated',
  );
});
