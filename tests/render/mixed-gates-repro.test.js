import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const repo = new URL('../../', import.meta.url);
const read = (path) => readFileSync(new URL(path, repo));
const readJson = (path) => JSON.parse(read(path).toString('utf8'));
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

test('the recorded mixed-gate build reproduces the three archived SVGs', () => {
  const repro = readJson('docs/evidence/mixed-gates-source/repro-2026-12-06.json');
  for (const item of repro.cases) {
    const svg = read(`docs/evidence/mixed-gates-source/${item.archived_svg}`);
    assert.equal(sha256(svg), item.archived_sha256, item.name);
    assert.equal(item.rebuilt_sha256, item.archived_sha256, item.name);
    assert.equal(item.match, true, item.name);
    const source = read(`docs/evidence/mixed-gates-source/${item.source}`);
    assert.equal(sha256(source), item.source_sha256, item.name);
  }
  for (const log of repro.logs) {
    assert.ok(read(`docs/evidence/mixed-gates-source/${log}`).length > 0, log);
  }
});
