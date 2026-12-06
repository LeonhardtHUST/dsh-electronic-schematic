import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { exportSpice } from '../../src/core/index.js';

const repo = new URL('../../', import.meta.url);
const read = (path) => readFileSync(new URL(path, repo));
const readJson = (path) => JSON.parse(read(path).toString('utf8'));
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

test('the current netlist is byte-identical to the archived ngspice input', () => {
  const ir = JSON.parse(read('tests/fixtures/rlc-series-parallel.ir.json').toString('utf8'));
  const current = exportSpice(ir);
  const archived = read('docs/evidence/rlc-ngspice/schematic.cir').toString('utf8');
  assert.equal(current, archived);
  assert.equal(
    sha256(Buffer.from(current)),
    sha256(read('docs/evidence/rlc-ngspice/schematic.cir')),
  );
});

test('the recorded reproduction keeps the archived ngspice-42 operating point', () => {
  const repro = readJson('docs/evidence/rlc-ngspice/repro-2026-12-06.json');
  const simulation = readJson('docs/evidence/rlc-ngspice/simulation.json');
  assert.equal(repro.tool, 'ngspice-42');
  assert.equal(repro.matches_archived, true);
  assert.equal(repro.input.sha256, simulation.netlist_sha256);
  for (const [name, value] of Object.entries(repro.signals)) {
    const signal = simulation.signals.find((entry) => entry.name === name);
    assert.deepEqual(signal?.values, [value], name);
  }
});
