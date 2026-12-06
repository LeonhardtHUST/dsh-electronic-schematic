import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { renderSchematic } from '../../src/render/index.js';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const dir = join(repo, 'docs/evidence/rlc-current-2026-12-06');
const read = (name) => readFileSync(join(dir, name));
const readJson = (name) => JSON.parse(read(name).toString('utf8'));
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const ir = JSON.parse(
  readFileSync(join(repo, 'tests/fixtures/rlc-series-parallel.ir.json'), 'utf8'),
);
const runNode = (script, args) => {
  const result = spawnSync(process.execPath, [join(repo, script), ...args], {
    encoding: 'utf8',
    timeout: 60_000,
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return result.stdout;
};

test('archived sources equal the current renderer output byte-for-byte', () => {
  assert.equal(
    renderSchematic(ir, { backend: 'circuitikz', preset: 'default' }).source,
    read('circuitikz.diagram.tex').toString('utf8'),
  );
  assert.equal(
    renderSchematic(ir, { backend: 'schemdraw', preset: 'default' }).source,
    read('schemdraw.diagram.py').toString('utf8'),
  );
});

test('the archived hashes match the stored bytes and the reproduction', () => {
  const manifest = readJson('manifest.json');
  assert.equal(sha256(read('circuitikz.diagram.tex')), manifest.circuitikz.source.sha256);
  assert.equal(sha256(read('circuitikz.diagram.svg')), manifest.circuitikz.artifact.sha256);
  assert.equal(sha256(read('schemdraw.diagram.py')), manifest.schemdraw.source.sha256);
  assert.equal(sha256(read('schemdraw.diagram.svg')), manifest.schemdraw.artifact.sha256);
  // Two independent compilations must agree, and Schemdraw must reproduce the archive.
  assert.equal(sha256(read('circuitikz.diagram.repro.svg')), manifest.circuitikz.artifact.sha256);
  assert.deepEqual(
    read('schemdraw.diagram.svg'),
    readFileSync(join(repo, 'docs/evidence/rlc-backends/schemdraw.diagram.svg')),
  );
});

test('the SVGs recompute the archived readback and polarity receipts', () => {
  const work = mkdtempSync(join(tmpdir(), 'rlc-current-test-'));
  try {
    for (const [backend, svg, readbackScript, evidenceScript, receipt] of [
      [
        'circuitikz',
        'circuitikz.diagram.svg',
        'docs/evidence/rlc-backends/readback-circuitikz.mjs',
        'docs/evidence/rlc-backends/make-circuitikz-evidence.mjs',
        'readback-receipt.json',
      ],
      [
        'schemdraw',
        'schemdraw.diagram.svg',
        'docs/evidence/rlc-backends/readback-schemdraw.mjs',
        'docs/evidence/rlc-backends/make-schemdraw-evidence.mjs',
        'schemdraw.readback-receipt.json',
      ],
    ]) {
      const readback = runNode(readbackScript, [join(dir, svg)]);
      const readbackPath = join(work, `${backend}.readback.json`);
      writeFileSync(readbackPath, readback);
      const source = join(
        dir,
        backend === 'circuitikz' ? 'circuitikz.diagram.tex' : 'schemdraw.diagram.py',
      );
      const recomputed = JSON.parse(
        runNode(evidenceScript, [readbackPath, source, join(dir, svg)]),
      );
      const stored = readJson(receipt);
      assert.deepEqual(recomputed, stored, backend);
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test('the polarity reader reproduces both receipts', (t) => {
  const probe = spawnSync('python3', ['-c', 'import sys; print(sys.version_info[0])'], {
    encoding: 'utf8',
  });
  if (probe.status !== 0) return t.skip('python3 unavailable');
  for (const [backend, svg, receipt] of [
    ['circuitikz', 'circuitikz.diagram.svg', 'polarity.json'],
    ['schemdraw', 'schemdraw.diagram.svg', 'schemdraw.polarity.json'],
  ]) {
    const output = spawnSync(
      'python3',
      ['-B', join(dir, 'readback-polarity.py'), '--svg', join(dir, svg), '--backend', backend],
      { encoding: 'utf8', timeout: 60_000 },
    );
    assert.equal(output.status, 0, output.stderr || output.stdout);
    const recomputed = JSON.parse(output.stdout);
    const stored = readJson(receipt);
    assert.equal(recomputed.artifact_sha256, stored.artifact_sha256, backend);
    assert.deepEqual(recomputed.measurement, stored.measurement, backend);
    assert.equal(recomputed.measurement.matches_expected_pin_sides, true, backend);
  }
});
