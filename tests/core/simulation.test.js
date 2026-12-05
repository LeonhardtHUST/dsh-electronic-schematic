import test from 'node:test';
import assert from 'node:assert/strict';
import { readSpec } from '../../src/core/data.js';
import { exportSpice, prepareSimulation, validateSimulationConfig } from '../../src/core/index.js';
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
  for (const value of [
    result,
    result.analysis,
    result.reproducibility,
    result.reproducibility.runner,
  ])
    assert.ok(Object.isFrozen(value));
  assert.throws(() => {
    result.analysis.analysis = 'tran';
  }, TypeError);
});

test('an unused explicit SPICE reference cannot make a deck ready for a runner', () => {
  for (const reference of ['UNUSED_REF', '0']) {
    const input = structuredClone(ir);
    for (const net of Object.values(input.nets)) delete net.spice_ground;
    input.nets[reference] = { spice_ground: true };
    const before = structuredClone(input);
    const error = /SPICE reference ground must be used by an exported terminal/u;
    assert.throws(() => exportSpice(input), error);
    assert.throws(() => prepareSimulation(input, { analysis: 'op' }), error);
    assert.deepEqual(input, before);

    // The reference becomes valid when the same declaration is used on pin 1.
    const source = input.components.find(({ id }) => id === 'V1');
    source.terminals['1'] = reference;
    const prepared = prepareSimulation(input, { analysis: 'op' });
    assert.match(prepared.netlist, /^V1 0 GND /mu);
    assert.equal(prepared.source_execution, 'not-executed');
  }
});

test('simulation config rejects out-of-range controls and fields for another analysis', () => {
  const ac = { analysis: 'ac', sweep: 'dec', points: 10, start: 1, stop: 100 };
  const cases = [
    null,
    [],
    'op',
    { analysis: 'op', stop: 1 },
    { analysis: 'tran', step: 2, stop: 1 },
    { analysis: 'tran', step: '0.1', stop: 1 },
    { analysis: 'tran', step: 0.1, stop: Infinity },
    { analysis: 'tran', step: 0.1, stop: 1, sweep: 'lin' },
    { ...ac, points: 1.5 },
    { ...ac, points: 0 },
    { ...ac, points: 1_000_001 },
    { ...ac, points: '10' },
    { ...ac, start: 101 },
    { ...ac, start: 0 },
    { ...ac, stop: NaN },
    { ...ac, sweep: 'other' },
    { ...ac, step: 0.1 },
  ];
  for (const config of cases)
    assert.throws(() => validateSimulationConfig(config), { code: 'SIMULATION_CONFIG_INVALID' });
  assert.deepEqual(validateSimulationConfig(), { analysis: 'op' });
  assert.equal(validateSimulationConfig({ analysis: 'tran', step: 1, stop: 1 }).stop, 1);
  assert.equal(
    validateSimulationConfig({ ...ac, points: 1_000_000, start: 100 }).points,
    1_000_000,
  );
});
