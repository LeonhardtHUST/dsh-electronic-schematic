import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { join, posix, sep } from 'node:path';
import test from 'node:test';
import { parseUniqueJson } from '../src/core/json-text.js';
import { readBounded } from './bounded-read.mjs';

const root = realpathSync(new URL('../spec/delivery-v1.0/', import.meta.url));
const manifestHash = '8692d70f191476a302f2066cefcacaa3aec586ae7b715676dc14ecd131db97f8';
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

// Read exact original bytes. Generated cache entries in the original delivery
// manifest are deliberately not required by a clean Git checkout.
test('immutable v1 delivery contract and its source payload match the original byte manifest', () => {
  const manifest = readBounded(join(root, 'MANIFEST.json'), 64 * 1024, 'delivery manifest');
  assert.equal(sha256(manifest), manifestHash, 'immutable manifest changed; do not regenerate it');
  const { files } = parseUniqueJson(manifest.toString('utf8'));
  assert.equal(files.length, 58);
  const paths = new Set();
  let caches = 0;
  for (const { path, bytes, sha256: expected } of files) {
    assert.ok(
      !posix.isAbsolute(path) &&
        posix.normalize(path) === path &&
        !path.startsWith('../') &&
        !path.includes('\\'),
    );
    assert.ok(!paths.has(path), `duplicate archive path: ${path}`);
    paths.add(path);
    if (path.split('/').includes('__pycache__') && path.endsWith('.pyc')) {
      caches++;
      continue;
    }
    const real = realpathSync(join(root, path));
    assert.equal(real, join(root, path), `${path}: archive paths must not be aliases`);
    assert.ok(real.startsWith(`${root}${sep}`));
    const payload = readBounded(real, 8 * 1024 * 1024, 'delivery payload');
    assert.equal(payload.length, bytes, `${path}: byte count changed`);
    assert.equal(sha256(payload), expected, `${path}: byte hash changed`);
  }
  assert.equal(caches, 12);
});
