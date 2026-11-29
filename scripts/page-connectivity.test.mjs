import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  makePageFixture,
  verifyBoundaryCases,
  verifyPageFixture,
} from './benchmark-page-connectivity.mjs';

const input = fileURLToPath(
  new URL('../docs/evidence/page-connectivity/wrapper.json', import.meta.url),
);
const expected = JSON.parse(
  readFileSync(
    new URL('../docs/evidence/page-connectivity/groups.expected.json', import.meta.url),
    'utf8',
  ),
);
const script = fileURLToPath(new URL('./page-connectivity.mjs', import.meta.url));
const run = (...args) =>
  spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', timeout: 15_000 });

function invalid(result, expectedCode = 'PAGE_CONNECTIVITY_INVALID') {
  assert.ifError(result.error);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr, `${expectedCode}\n`);
}

test('offline CLI projects ten terminals in the fixed three-instance circuit', () => {
  const before = readFileSync(input);
  const result = run(input);
  assert.ifError(result.error);
  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  assert.deepEqual(JSON.parse(result.stdout), expected);
  assert.deepEqual(readFileSync(input), before);
});

test('offline CLI accepts 16 instances at the local net cap and preserves every terminal class', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'page-connectivity-benchmark-test-'));
  const file = join(dir, 'fixture.json');
  t.after(() => {
    unlinkSync(file);
    rmdirSync(dir);
  });
  const fixture = makePageFixture(16, 127);
  const before = JSON.stringify(fixture);
  writeFileSync(file, before);
  const result = run(file);
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  verifyPageFixture(JSON.parse(result.stdout), 16, 127);
  assert.equal(readFileSync(file, 'utf8'), before);
  verifyBoundaryCases(fixture);
});

test('wrapper CLI rejects duplicate decoded JSON keys and excessive nesting without echo', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'page-connectivity-test-'));
  const file = join(dir, 'private-name.json');
  const original = readFileSync(input, 'utf8');
  writeFileSync(file, original);
  t.after(() => {
    unlinkSync(file);
    rmdirSync(dir);
  });
  // Punctuation within quoted metadata is not mistaken for structural tokens.
  const quoted = JSON.parse(original);
  quoted.instances[0].ir.source.reference = '{ "duplicate-looking": ["]", ":"] }';
  writeFileSync(file, JSON.stringify(quoted));
  const ok = run(file);
  assert.ifError(ok.error);
  assert.equal(ok.status, 0);
  assert.deepEqual(JSON.parse(ok.stdout), expected);
  writeFileSync(
    file,
    original.replace(
      '"read_status": "born-digital",',
      '"read_stat\\u0075s": "private-status", "read_status": "born-digital",',
    ),
  );
  invalid(run(file));
  writeFileSync(
    file,
    original.replace(
      '"kind": "generated"',
      `"kind":"generated","nested":${'['.repeat(60)}0${']'.repeat(60)}`,
    ),
  );
  invalid(run(file));
  writeFileSync(
    file,
    original.replace('"read_status": "born-digital"', '"read_status": "provisional"'),
  );
  invalid(run(file), 'PAGE_CONNECTIVITY_UNRESOLVED');
  invalid(run(file, 'private-extra-arg'));
});
