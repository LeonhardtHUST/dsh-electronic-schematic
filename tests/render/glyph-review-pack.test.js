import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import test from 'node:test';
import { exportPack } from '../../scripts/export-glyph-review-pack.mjs';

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
  const result = exportPack(dir);
  assert.equal(result.files.length, 4);
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  assert.equal(manifest.runtime_release, false);
  assert.equal(manifest.scope, 'review-material-only-not-verification');
  for (const item of manifest.cases) {
    assert.ok(existsSync(join(dir, item.file)), item.file);
    assert.ok(item.entries.length > 0);
    for (const entry of item.entries) assert.ok(entry.symbol && entry.standard && entry.page);
  }
  const checklist = readFileSync(join(dir, 'CHECKLIST.md'), 'utf8');
  assert.match(checklist, /复核者：/u);
  assert.match(checklist, /签名：/u);
  assert.match(checklist, /\[ \] GB\/T 4728\.4—2018 S00555/u);
});

test('the pack refuses to write inside the repository or without a directory', (t) => {
  assert.throws(() => exportPack(), { code: 'USAGE' });
  const repoPath = join(realpathSync(new URL('.', import.meta.url)), 'pack-should-not-exist');
  assert.throws(() => exportPack(repoPath), { code: 'OUTSIDE_REPO_ONLY' });
  assert.equal(existsSync(repoPath), false);
  void t;
});
