import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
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
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('./verify-rlc-readback.mjs', import.meta.url));
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
// Hand-entered T01 groups, not generated from the comparison target or artifact.
const groups = () => [
  {
    terminals: [
      ['V1', '1'],
      ['R1', '1'],
    ],
    referenceGround: false,
  },
  {
    terminals: [
      ['R1', '2'],
      ['L1', '1'],
      ['C1', '1'],
    ],
    referenceGround: false,
  },
  {
    terminals: [
      ['V1', '2'],
      ['L1', '2'],
      ['C1', '2'],
    ],
    referenceGround: true,
  },
];
function fixture(
  t,
  backend = 'circuitikz',
  source = Buffer.from('% supplied Ω source\r\n'),
  artifact = Buffer.from([0, 255, 17, 128]),
) {
  const directory = realpathSync(mkdtempSync(join(tmpdir(), 'dsh-rlc-check-test-')));
  t.after(() => {
    assert.equal(dirname(directory), realpathSync(tmpdir()));
    assert.ok(directory.split(/[\\/]/).at(-1).startsWith('dsh-rlc-check-test-'));
    rmSync(directory, { recursive: true });
  });
  const paths = ['supplied source.txt', 'artifact.bin', 'evidence.json'].map((file) =>
    join(directory, file),
  );
  const evidence = {
    schema_version: 'schematic-readback/1.0',
    backend,
    source_sha256: hash(source),
    artifact_sha256: hash(artifact),
    groups: groups(),
  };
  writeFileSync(paths[0], source, { flag: 'wx' });
  writeFileSync(paths[1], artifact, { flag: 'wx' });
  writeFileSync(paths[2], JSON.stringify(evidence), { flag: 'wx' });
  return { directory, paths, backend, source, artifact, evidence };
}
function run(f, args = [f.backend, ...f.paths]) {
  try {
    return {
      status: 0,
      stdout: execFileSync(process.execPath, [SCRIPT, ...args], {
        cwd: f.directory,
        encoding: 'utf8',
        timeout: 15000,
        stdio: ['ignore', 'pipe', 'pipe'],
      }),
      stderr: '',
    };
  } catch (error) {
    if (!Number.isInteger(error.status)) throw error;
    return { status: error.status, stdout: String(error.stdout), stderr: String(error.stderr) };
  }
}
function invalid(result, f) {
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.ok(result.stderr.trim());
  assert.ok(!result.stderr.includes(f.directory), 'error must not disclose input paths');
}
function saveEvidence(f) {
  writeFileSync(f.paths[2], JSON.stringify(f.evidence));
}
for (const backend of ['circuitikz', 'schemdraw']) {
  test(`${backend} compares supplied groups and hashes exact arbitrary local bytes without modifying input`, (t) => {
    const f = fixture(t, backend);
    const before = f.paths.map((path) => readFileSync(path));
    const result = run(f);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, '');
    assert.equal(result.stdout.trim().split('\n').length, 1);
    const report = JSON.parse(result.stdout);
    assert.equal(report.schema_version, 'rlc-readback-check/1.0');
    assert.equal(report.scope, 'supplied-groups-only');
    assert.equal(report.backend, backend);
    assert.equal(report.source_sha256, hash(f.source));
    assert.equal(report.artifact_sha256, hash(f.artifact));
    assert.equal(report.matches, true);
    for (const key of ['missingTerminals', 'extraTerminals', 'missingGroups', 'extraGroups'])
      assert.deepEqual(report[key], []);
    assert.deepEqual(
      f.paths.map((path) => readFileSync(path)),
      before,
    );
    assert.equal(readdirSync(f.directory).length, 3);
  });
}
test('valid byte-bound evidence with an open conductor exits 2 with JSON comparison', (t) => {
  const f = fixture(t);
  f.evidence.groups[1].terminals.pop();
  f.evidence.groups.push({ terminals: [['C1', '1']], referenceGround: false });
  saveEvidence(f);
  const result = run(f);
  assert.equal(result.status, 2);
  assert.equal(result.stderr, '');
  const report = JSON.parse(result.stdout);
  assert.equal(report.matches, false);
  assert.equal(report.scope, 'supplied-groups-only');
  assert.deepEqual(report.missingTerminals, []);
  assert.ok(report.missingGroups.length);
  assert.ok(report.extraGroups.length);
});
for (const field of ['source_sha256', 'artifact_sha256']) {
  test(`wrong ${field} exits 1 without a success report`, (t) => {
    const f = fixture(t);
    f.evidence[field] = '0'.repeat(64);
    saveEvidence(f);
    invalid(run(f), f);
  });
}
for (const mode of ['backend', 'extra-field', 'malformed-groups']) {
  test(`invalid evidence ${mode} exits 1`, (t) => {
    const f = fixture(t);
    if (mode === 'backend') f.evidence.backend = 'schemdraw';
    if (mode === 'extra-field') f.evidence.trusted = true;
    if (mode === 'malformed-groups') f.evidence.groups = {};
    saveEvidence(f);
    invalid(run(f), f);
  });
}
for (const bytes of [Buffer.from('{"secret-marker": NOT_JSON}'), Buffer.from([0xc3, 0x28])]) {
  test(`bad JSON or UTF-8 receipt ${bytes.toString('hex')} exits 1 without echoing content`, (t) => {
    const f = fixture(t);
    writeFileSync(f.paths[2], bytes);
    const result = run(f);
    invalid(result, f);
    assert.doesNotMatch(result.stderr, /secret-marker/);
  });
}
test('invalid source UTF-8 is rejected rather than silently replacing bytes', (t) => {
  const f = fixture(t, 'circuitikz', Buffer.from([0xc3, 0x28]));
  invalid(run(f), f);
});
for (const [label, index, size] of [
  ['source', 0, 1_000_001],
  ['artifact', 1, 8 * 1024 * 1024 + 1],
  ['receipt', 2, 64 * 1024 + 1],
]) {
  test(`${label} over its byte limit is rejected`, (t) => {
    const f = fixture(t);
    writeFileSync(f.paths[index], Buffer.alloc(size, 65));
    invalid(run(f), f);
  });
}
test('exact source and artifact limits accept with byte-correct evidence', (t) => {
  const f = fixture(
    t,
    'schemdraw',
    Buffer.from('Ω'.repeat(500_000)),
    Buffer.alloc(8 * 1024 * 1024, 7),
  );
  assert.equal(run(f).status, 0);
});
test('exact 64 KiB JSON limit accepts valid JSON padded with whitespace', (t) => {
  const f = fixture(t);
  const bytes = readFileSync(f.paths[2]);
  writeFileSync(f.paths[2], Buffer.concat([bytes, Buffer.alloc(64 * 1024 - bytes.length, 32)]));
  assert.equal(run(f).status, 0);
});
for (let index = 0; index < 3; index++) {
  test(`empty input file ${index} is rejected`, (t) => {
    const f = fixture(t);
    writeFileSync(f.paths[index], Buffer.alloc(0));
    invalid(run(f), f);
  });
  test(`directory supplied as input ${index} is rejected`, (t) => {
    const f = fixture(t);
    const paths = [...f.paths];
    paths[index] = f.directory;
    invalid(run(f, [f.backend, ...paths]), f);
  });
  test(`missing input file ${index} is rejected without disclosing its path`, (t) => {
    const f = fixture(t);
    const paths = [...f.paths];
    paths[index] = join(f.directory, 'missing-private-file');
    invalid(run(f, [f.backend, ...paths]), f);
  });
}
for (const args of [
  [],
  ['circuitikz'],
  ['svg', 'a', 'b', 'c'],
  ['schemdraw', 'a', 'b', 'c', 'extra'],
]) {
  test(`invalid CLI argument shape ${JSON.stringify(args)} exits 1`, (t) => {
    const f = fixture(t);
    invalid(run(f, args), f);
  });
}
test('importing the CLI emits nothing and creates no files', (t) => {
  const f = fixture(t);
  const before = readdirSync(f.directory);
  const url = new URL('./verify-rlc-readback.mjs', import.meta.url).href;
  const result = execFileSync(
    process.execPath,
    ['--input-type=module', '-e', `await import(${JSON.stringify(url)})`],
    { cwd: f.directory, encoding: 'utf8' },
  );
  assert.equal(result, '');
  assert.deepEqual(readdirSync(f.directory), before);
});
