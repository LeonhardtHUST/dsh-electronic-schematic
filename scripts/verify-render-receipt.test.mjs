import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('./verify-render-receipt.mjs', import.meta.url));
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const prefix = 'dsh-render-receipt-fixture-';

function fixture(t, backend = 'circuitikz') {
  const root = realpathSync(tmpdir());
  const directory = realpathSync(mkdtempSync(join(root, prefix)));
  t.after(() => {
    assert.equal(realpathSync(directory), directory);
    assert.equal(dirname(directory), root);
    assert.ok(basename(directory).startsWith(prefix));
    rmSync(directory, { recursive: true });
  });
  const paths = ['execution data.json', 'source file.txt', 'artifact file.bin'].map((name) =>
    join(directory, name),
  );
  const source = Buffer.from('\uFEFFplain Ω fixture\r\n');
  const artifact = Buffer.from([0, 17, 255, 128]); // Not a real SVG or PNG.
  const receipt = {
    backend,
    format: backend === 'circuitikz' ? 'svg' : 'png',
    source_format: backend === 'circuitikz' ? 'tex' : 'py',
    version: 'mock renderer',
    source_execution: 'executed',
    source_bytes: source.length,
    bytes: artifact.length,
    source: source.toString('utf8'),
    artifact_base64: artifact.toString('base64'),
    source_sha256: hash(source),
    sha256: hash(artifact),
    job: { private_marker: 'never-echo-job-value' },
  };
  writeFileSync(paths[1], source, { flag: 'wx' });
  writeFileSync(paths[2], artifact, { flag: 'wx' });
  return { paths, directory, receipt, source, artifact };
}

function run(f, value = f.receipt, args = f.paths) {
  writeFileSync(f.paths[0], Buffer.isBuffer(value) ? value : JSON.stringify(value));
  const result = spawnSync(process.execPath, [SCRIPT, ...args], {
    encoding: 'utf8',
    cwd: f.directory,
    timeout: 15000,
  });
  assert.ifError(result.error);
  for (const sensitive of [f.directory, 'never-echo-job-value', 'plain Ω fixture']) {
    assert.ok(!result.stdout.includes(sensitive) && !result.stderr.includes(sensitive));
  }
  return result;
}

for (const backend of ['circuitikz', 'schemdraw']) {
  test(`${backend} checks exact saved bytes without proving artifact format`, (t) => {
    const f = fixture(t, backend);
    const result = run(f);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, '');
    assert.deepEqual(JSON.parse(result.stdout), {
      schema_version: 'render-receipt-check/1.0',
      scope: 'supplied-receipt-bytes-only',
      backend,
      format: f.receipt.format,
      source_sha256: hash(f.source),
      artifact_sha256: hash(f.artifact),
      source_bytes: f.source.length,
      artifact_bytes: f.artifact.length,
      matches: true,
    });
    assert.equal(readdirSync(f.directory).length, 3);
    assert.deepEqual(readFileSync(f.paths[1]), f.source);
    assert.deepEqual(readFileSync(f.paths[2]), f.artifact);
    assert.equal(readFileSync(f.paths[0], 'utf8'), JSON.stringify(f.receipt));
  });
}

for (const [name, change] of [
  [
    'source hash',
    (f) => {
      f.receipt.source_sha256 = '0'.repeat(64);
    },
  ],
  [
    'artifact hash',
    (f) => {
      f.receipt.sha256 = '0'.repeat(64);
    },
  ],
  [
    'new source line endings',
    (f) => writeFileSync(f.paths[1], f.receipt.source.replace('\r\n', '\n')),
  ],
  ['different saved artifact', (f) => writeFileSync(f.paths[2], Buffer.from([0, 17, 255, 127]))],
  [
    'different embedded source',
    (f) => {
      f.receipt.source = f.receipt.source.replace('plain', 'other');
    },
  ],
  [
    'different embedded artifact',
    (f) => {
      f.receipt.artifact_base64 = Buffer.from([1, 17, 255, 128]).toString('base64');
    },
  ],
]) {
  test(`byte or digest mismatch for ${name} is distinguished from invalid input`, (t) => {
    const f = fixture(t);
    change(f);
    const result = run(f);
    assert.equal(result.status, 2, result.stderr);
    assert.equal(JSON.parse(result.stdout).matches, false);
  });
}

for (const [field, value] of [
  ['source_execution', 'not-executed'],
  ['backend', 'svg'],
  ['format', 'txt'],
  ['source_format', 'py'],
  ['version', ' '],
  ['version', ' x '],
  ['version', 'x'.repeat(201)],
  ['bytes', 8 * 1024 * 1024 + 1],
  ['source_bytes', 1_000_001],
  ['source_sha256', 'A'.repeat(64)],
  ['sha256', ''],
  ['sha256', `${'0'.repeat(64)}\n`],
  ['artifact_base64', 'ABH/gB=='],
  ['artifact_base64', 'ABH/gA'],
  ['source', '\ud800'],
]) {
  test(`invalid ${field} is rejected with exit 1`, (t) => {
    const f = fixture(t);
    f.receipt[field] = value;
    const result = run(f);
    assert.equal(result.status, 1, result.stderr);
    assert.equal(result.stdout, '');
    assert.ok(result.stderr.trim());
  });
}

for (const [name, input] of [
  ['malformed JSON', () => Buffer.from('{"private":"never-echo-job-value"')],
  ['JSON BOM', (f) => Buffer.from(`\uFEFF${JSON.stringify(f.receipt)}`)],
  ['bad receipt UTF-8', () => Buffer.from([0xff, 0xfe])],
  [
    'repeated byte count even when the final value is correct',
    (f) => Buffer.from(`{"bytes":99,${JSON.stringify(f.receipt).slice(1)}`),
  ],
  [
    'escaped alias of the digest field',
    (f) => Buffer.from(`{"\\u0073ha256":"${'0'.repeat(64)}",${JSON.stringify(f.receipt).slice(1)}`),
  ],
  [
    'nested duplicate in Host metadata',
    (f) =>
      Buffer.from(JSON.stringify(f.receipt).replace('"job":{', '"job":{"private_marker":"first",')),
  ],
  ['Host protocol wrapper', (f) => ({ ok: true, data: f.receipt })],
]) {
  test(`non-data receipt: ${name}`, (t) => {
    const f = fixture(t);
    const result = run(f, input(f));
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
  });
}

test('bad saved source UTF-8, missing file and directory are invalid inputs', (t) => {
  const f = fixture(t);
  writeFileSync(f.paths[1], Buffer.from([0xff, 0xfe]));
  assert.equal(run(f).status, 1);
  assert.equal(run(f, f.receipt, [f.paths[0], f.paths[1], join(f.directory, 'missing')]).status, 1);
  assert.equal(run(f, f.receipt, [f.paths[0], f.paths[1], f.directory]).status, 1);
  assert.equal(run(f, f.receipt, []).status, 1);
});
