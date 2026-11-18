import test from 'node:test';
import assert from 'node:assert/strict';
import { readSpec } from '../../src/core/data.js';
import { prepareSimulation, validateSimulationConfig } from '../../src/core/index.js';
const ir = JSON.parse(readSpec('examples/rc-verified.ir.json'));
test('simulation config accepts explicit operating-point analysis', () => {
  assert.deepEqual(validateSimulationConfig({ analysis: 'op' }), { analysis: 'op' });
});
test('simulation config validates transient and AC controls', () => {
  assert.equal(
    validateSimulationConfig({ analysis: 'tran', step: 0.001, stop: 1 }).analysis,
    'tran',
  );
  assert.equal(
    validateSimulationConfig({ analysis: 'ac', sweep: 'dec', points: 10, start: 1, stop: 100 })
      .analysis,
    'ac',
  );
  assert.throws(
    () => validateSimulationConfig({ analysis: 'tran', step: 0, stop: 1 }),
    /tran step/,
  );
});
test('simulation preparation exports a reproducible but unexecuted request', () => {
  const result = prepareSimulation(ir, { analysis: 'op' });
  assert.equal(result.simulation_version, 'dsh-schematic-simulation/1.0');
  assert.equal(result.source_execution, 'not-executed');
  assert.equal(result.status, 'ready-for-authorized-runner');
  assert.match(result.reproducibility.netlist_sha256, /^[a-f0-9]{64}$/);
  assert.deepEqual(result.reproducibility.runner, {
    kind: 'ngspice',
    authorization: 'explicit-controlled-runner-required',
  });
  assert.match(result.netlist, /\.end\n$/);
});
