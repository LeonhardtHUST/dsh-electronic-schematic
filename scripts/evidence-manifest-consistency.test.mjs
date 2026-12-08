import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = fileURLToPath(new URL('..', import.meta.url));
const evidence = join(root, 'docs/evidence');
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

function manifests(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...manifests(path));
    else if (entry.name === 'manifest.json') files.push(path);
  }
  return files;
}

// Only manifests that declare a receipt table are byte-bound; other evidence
// manifests use different schemas and their digests are covered by their own
// readers.
const receiptManifests = manifests(evidence)
  .map((path) => ({ path, data: JSON.parse(readFileSync(path, 'utf8')) }))
  .filter(({ data }) => data?.receipts && typeof data.receipts === 'object');

test('evidence receipt manifests match the archived bytes and SHA-256', () => {
  assert.ok(receiptManifests.length >= 2, 'expected the two runner receipt manifests');
  for (const { path, data } of receiptManifests) {
    const dir = dirname(path);
    const label = relative(root, path);
    for (const [name, record] of Object.entries(data.receipts)) {
      const bytes = readFileSync(join(dir, name));
      assert.equal(record.bytes, bytes.length, `${label}: ${name} byte count`);
      assert.match(record.sha256, /^[a-f0-9]{64}$/u, `${label}: ${name} digest format`);
      assert.equal(sha256(bytes), record.sha256, `${label}: ${name} SHA-256`);
    }
  }
});

test('every archived file next to a receipt manifest is listed in it', () => {
  for (const { path, data } of receiptManifests) {
    const dir = dirname(path);
    const actual = readdirSync(dir)
      .filter((name) => name !== 'README.md' && name !== 'manifest.json')
      .sort();
    assert.deepEqual(actual, Object.keys(data.receipts).sort(), relative(root, dir));
  }
});
