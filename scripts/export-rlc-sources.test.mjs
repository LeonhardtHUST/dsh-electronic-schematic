import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderSchematic } from '../src/render/index.js';
import { main } from './export-rlc-sources.mjs';

const SCRIPT = fileURLToPath(new URL('./export-rlc-sources.mjs', import.meta.url));
const FIXTURE = new URL('../tests/fixtures/rlc-series-parallel.ir.json', import.meta.url);
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

function sandbox(t) {
  const directory = realpathSync(mkdtempSync(join(tmpdir(), 'dsh-source-export-test-')));
  t.after(() => {
    // Verify the exact absolute target before deleting this test's directory.
    assert.equal(dirname(directory), realpathSync(tmpdir()));
    assert.ok(directory.split(/[\\/]/).at(-1).startsWith('dsh-source-export-test-'));
    rmSync(directory, { recursive: true });
  });
  return directory;
}
function run(directory, args) {
  const result = spawnSync(process.execPath, args, {
    cwd: directory,
    env: { ...process.env, TMPDIR: directory, TEMP: directory, TMP: directory },
    encoding: 'utf8',
    timeout: 15000,
  });
  assert.ifError(result.error);
  return result;
}
function exportSources(directory) {
  const result = run(directory, [SCRIPT]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  assert.equal(result.stdout.trim().split('\n').length, 1, 'stdout contains one JSON receipt only');
  return JSON.parse(result.stdout);
}

test('fixed RLC export writes both real generated sources and matching receipt bytes/hashes', (t) => {
  const directory = sandbox(t);
  const receipt = exportSources(directory);
  assert.equal(receipt.schema_version, 'rlc-sources/1.0');
  assert.equal(receipt.preset, 'default');
  assert.equal(receipt.source_execution, 'not-executed');
  assert.equal(receipt.fixture.file, 'tests/fixtures/rlc-series-parallel.ir.json');
  const fixtureBytes = readFileSync(FIXTURE);
  assert.equal(receipt.fixture.bytes, fixtureBytes.length);
  assert.equal(receipt.fixture.sha256, sha256(fixtureBytes));
  assert.ok(isAbsolute(receipt.directory));
  assert.equal(dirname(receipt.directory), directory);
  assert.equal(receipt.receipt_file, 'receipt.json');
  assert.deepEqual(readdirSync(receipt.directory).sort(), [
    'diagram.py',
    'diagram.tex',
    'receipt.json',
  ]);
  assert.deepEqual(
    JSON.parse(readFileSync(join(receipt.directory, 'receipt.json'), 'utf8')),
    receipt,
  );
  assert.deepEqual(
    receipt.artifacts.map(({ backend, file }) => [backend, file]),
    [
      ['circuitikz', 'diagram.tex'],
      ['schemdraw', 'diagram.py'],
    ],
  );
  const ir = JSON.parse(fixtureBytes.toString('utf8'));
  for (const artifact of receipt.artifacts) {
    assert.equal(artifact.source_execution, 'not-executed');
    const bytes = readFileSync(join(receipt.directory, artifact.file));
    assert.equal(artifact.bytes, bytes.length);
    assert.equal(artifact.sha256, sha256(bytes));
    assert.equal(
      bytes.toString('utf8'),
      renderSchematic(ir, { backend: artifact.backend, preset: 'default' }).source,
    );
    assert.ok(statSync(join(receipt.directory, artifact.file)).isFile());
  }
  assert.match(
    readFileSync(join(receipt.directory, 'diagram.tex'), 'utf8'),
    /\\begin\{circuitikz\}/,
  );
  assert.match(readFileSync(join(receipt.directory, 'diagram.py'), 'utf8'), /import schemdraw/);
});

test('every export creates a distinct temp directory without overwriting previous sources', (t) => {
  const directory = sandbox(t);
  const first = exportSources(directory);
  const original = readFileSync(join(first.directory, 'diagram.tex'));
  const second = exportSources(directory);
  assert.notEqual(first.directory, second.directory);
  assert.deepEqual(readFileSync(join(first.directory, 'diagram.tex')), original);
  assert.deepEqual(first.artifacts, second.artifacts);
});

test('importing the exporter performs no artifact writes or stdout emission', (t) => {
  const directory = sandbox(t);
  const url = new URL('./export-rlc-sources.mjs', import.meta.url).href;
  const result = run(directory, [
    '--input-type=module',
    '-e',
    `await import(${JSON.stringify(url)});`,
  ]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr, '');
  assert.deepEqual(readdirSync(directory), []);
});

for (const args of [
  ['--help'],
  ['--output', 'arbitrary'],
  ['other.ir.json'],
  ['--backend', 'svg'],
]) {
  test(`CLI rejects extra arguments ${args.join(' ')} before creating artifacts`, (t) => {
    const directory = sandbox(t);
    const result = run(directory, [SCRIPT, ...args]);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /takes no arguments.*input IR is fixed/);
    assert.deepEqual(readdirSync(directory), []);
  });
}

test('programmatic entry rejects attempts to replace the fixed input or destination', () => {
  assert.throws(() => main({ output: resolve('arbitrary') }), /takes no arguments/);
});

test('exporter writes exclusively and contains no backend or network execution facility', () => {
  const source = readFileSync(SCRIPT, 'utf8');
  assert.match(source, /flag: 'wx'/);
  assert.match(source, /mkdtempSync/);
  assert.doesNotMatch(
    source,
    /node:child_process|node:https?|fetch\(|spawn\(|execFile\(|Docker|docker\s+run/,
  );
});
