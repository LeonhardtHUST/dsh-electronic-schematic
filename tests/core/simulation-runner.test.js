import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readSpec } from '../../src/core/data.js';
import { prepareSimulation } from '../../src/core/index.js';
import {
  executeSimulation,
  canonicalJson,
  SimulationRunnerError,
  SIMULATION_MAX_POINTS,
  SIMULATION_MAX_SIGNALS,
} from '../../src/core/simulation-runner.js';

const ir = JSON.parse(readSpec('examples/rc-verified.ir.json'));
const prepared = () => prepareSimulation(ir, { analysis: 'op' });
const digest = (value) => createHash('sha256').update(canonicalJson(value)).digest('hex');
const completed = (overrides = {}) => ({
  status: 'completed',
  version: 'ngspice-42',
  signals: [{ name: 'v(1)', values: [0, 1, 2] }],
  ...overrides,
});
const rejecting = (code) => (error) => {
  assert.equal(error.code, code);
  assert.equal(error.name, 'SimulationRunnerError');
  return true;
};

test('executeSimulation refuses to run without an explicit authorized runner', async () => {
  let calls = 0;
  await assert.rejects(
    executeSimulation(prepared(), {
      runner: undefined,
    }),
    rejecting('SIMULATION_AUTH_REQUIRED'),
  );
  await assert.rejects(
    executeSimulation(prepared(), { runner: null }),
    rejecting('SIMULATION_AUTH_REQUIRED'),
  );
  await assert.rejects(
    executeSimulation(prepared(), { runner: 'ngspice' }),
    rejecting('SIMULATION_AUTH_REQUIRED'),
  );
  assert.equal(calls, 0);
});

test('executeSimulation rejects caller-supplied execution controls', async () => {
  const base = prepared();
  let calls = 0;
  const runner = () => {
    calls += 1;
    return completed();
  };
  for (const extras of [
    { command: 'ngspice -b' },
    { cwd: 'C:/tmp' },
    { env: { PATH: '.' } },
    { analysis: { ...base.analysis, env: {} } },
  ]) {
    await assert.rejects(
      executeSimulation({ ...base, ...extras }, { runner }),
      rejecting('SIMULATION_AUTH_REQUIRED'),
    );
  }
  assert.equal(calls, 0);
});

test('executeSimulation only accepts prepareSimulation output', async () => {
  let calls = 0;
  const runner = () => {
    calls += 1;
    return completed();
  };
  const base = prepared();
  const cases = [
    undefined,
    null,
    [],
    {},
    { ...base },
    JSON.parse(JSON.stringify(base)),
    structuredClone(base),
    { ...base, extra: true },
    { ...base, status: 'executed' },
    { ...base, simulation_version: 'dsh-schematic-simulation/0.9' },
    { ...base, netlist: `${base.netlist}* tampered\n` },
    {
      ...base,
      reproducibility: { ...base.reproducibility, netlist_sha256: 'a'.repeat(64) },
    },
    { ...base, reproducibility: { netlist_sha256: base.reproducibility.netlist_sha256 } },
  ];
  for (const request of cases)
    await assert.rejects(
      executeSimulation(request, { runner }),
      rejecting('SIMULATION_REQUEST_INVALID'),
    );
  assert.equal(calls, 0);
});

test('executeSimulation hands the runner a frozen, prepared execution payload', async () => {
  const request = prepared();
  let seen;
  const signal = new AbortController().signal;
  const receipt = await executeSimulation(request, {
    signal,
    runner: (input) => {
      seen = input;
      return completed({
        signals: [
          { name: 'v(1)', values: [0, 1, 2] },
          { name: 'v(2)', values: [0, 0.5, 1] },
        ],
      });
    },
  });
  assert.ok(Object.isFrozen(seen));
  assert.deepEqual(Object.keys(seen).sort(), ['analysis', 'netlist', 'netlist_sha256', 'signal']);
  assert.ok(Object.isFrozen(seen.analysis));
  assert.equal(seen.signal, signal);
  assert.equal(seen.netlist, request.netlist);
  assert.equal(seen.netlist_sha256, request.reproducibility.netlist_sha256);
  assert.deepEqual(seen.analysis, { analysis: 'op' });
  assert.throws(() => {
    seen.netlist = '* mutated\n';
  }, TypeError);
  assert.throws(() => {
    seen.analysis.analysis = 'tran';
  }, TypeError);

  assert.equal(receipt.simulation_version, 'dsh-schematic-simulation/1.0');
  assert.equal(receipt.analysis, 'op');
  assert.equal(receipt.source_execution, 'executed');
  assert.equal(receipt.status, 'completed');
  assert.equal(receipt.netlist_sha256, request.reproducibility.netlist_sha256);
  assert.equal(receipt.version, 'ngspice-42');
  assert.deepEqual(receipt.signals, [
    { name: 'v(1)', values: [0, 1, 2] },
    { name: 'v(2)', values: [0, 0.5, 1] },
  ]);
  assert.equal('time' in receipt, false);
  assert.equal(
    receipt.waveform_sha256,
    digest({
      analysis: 'op',
      signals: [
        { name: 'v(1)', values: [0, 1, 2] },
        { name: 'v(2)', values: [0, 0.5, 1] },
      ],
    }),
  );
});

test('executeSimulation hashes a canonical JSON waveform including time', async () => {
  const time = [0, 0.5, 1];
  const receipt = await executeSimulation(prepared(), {
    runner: () =>
      completed({
        signals: [{ name: 'v(out)', values: [0, 2.5, 5] }],
        time,
      }),
  });
  assert.deepEqual(receipt.time, time);
  assert.equal(
    receipt.waveform_sha256,
    digest({
      analysis: 'op',
      signals: [{ name: 'v(out)', values: [0, 2.5, 5] }],
      time,
    }),
  );
  const again = await executeSimulation(prepared(), {
    runner: () =>
      completed({
        signals: [{ name: 'v(out)', values: [0, 2.5, 5] }],
        time,
      }),
  });
  assert.equal(again.waveform_sha256, receipt.waveform_sha256);
  const other = await executeSimulation(prepared(), {
    runner: () => completed({ signals: [{ name: 'v(out)', values: [0, 2.5, 5.0001] }], time }),
  });
  assert.notEqual(other.waveform_sha256, receipt.waveform_sha256);
});

test('executeSimulation rejects malformed runner waveforms', async () => {
  const cases = [
    { status: 'failed', version: 'ngspice-42', signals: [{ name: 'v(1)', values: [1] }] },
    { status: 'completed', version: '', signals: [{ name: 'v(1)', values: [1] }] },
    { status: 'completed', version: '  ', signals: [{ name: 'v(1)', values: [1] }] },
    { status: 'completed', version: 'ngspice-42', signals: [] },
    { status: 'completed', version: 'ngspice-42', signals: [{ name: 'v(1)', values: [] }] },
    { status: 'completed', version: 'ngspice-42', signals: [{ name: '', values: [1] }] },
    { status: 'completed', version: 'ngspice-42', signals: [{ name: 'v(1)', values: [NaN] }] },
    { status: 'completed', version: 'ngspice-42', signals: [{ name: 'v(1)', values: [Infinity] }] },
    { status: 'completed', version: 'ngspice-42', signals: [{ name: 'v(1)', values: ['1'] }] },
    {
      status: 'completed',
      version: 'ngspice-42',
      signals: [{ name: 'v(1)', values: [1], unit: 'V' }],
    },
    {
      status: 'completed',
      version: 'ngspice-42',
      signals: [
        { name: 'v(1)', values: [1] },
        { name: 'v(1)', values: [2] },
      ],
    },
    {
      status: 'completed',
      version: 'ngspice-42',
      signals: [{ name: 'v(1)', values: [1] }],
      time: [],
    },
    {
      status: 'completed',
      version: 'ngspice-42',
      signals: [{ name: 'v(1)', values: [1] }],
      time: [0, 1],
    },
    {
      status: 'completed',
      version: 'ngspice-42',
      signals: [{ name: 'v(1)', values: [1] }],
      time: [NaN],
    },
    {
      status: 'completed',
      version: 'ngspice-42',
      signals: [{ name: 'v(1)', values: [1] }],
      points: 1,
    },
    {
      status: 'completed',
      version: 'ngspice-42',
      signals: [{ name: 'v(1)', values: Array(SIMULATION_MAX_POINTS + 1).fill(0) }],
    },
  ];
  for (const result of cases)
    await assert.rejects(
      executeSimulation(prepared(), { runner: () => result }),
      rejecting('SIMULATION_RESULT_INVALID'),
    );
});

test('executeSimulation maps runner failures and abort signals to stable codes', async () => {
  let calls = 0;
  await assert.rejects(
    executeSimulation(prepared(), {
      runner: () => {
        calls += 1;
        throw new Error('ngspice exploded');
      },
    }),
    (error) => {
      assert.equal(error.code, 'SIMULATION_FAILED');
      assert.equal(error.message, 'simulation runner failed');
      assert.equal(error.cause, undefined);
      return true;
    },
  );
  await assert.rejects(
    executeSimulation(prepared(), {
      runner: () => {
        calls += 1;
        const error = new Error('aborted by runner');
        error.name = 'AbortError';
        throw error;
      },
    }),
    rejecting('SIMULATION_ABORTED'),
  );

  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    executeSimulation(prepared(), {
      signal: controller.signal,
      runner: () => {
        calls += 1;
        return completed();
      },
    }),
    rejecting('SIMULATION_ABORTED'),
  );
  assert.equal(calls, 2);

  const late = new AbortController();
  await assert.rejects(
    executeSimulation(prepared(), {
      signal: late.signal,
      runner: () => {
        late.abort();
        return completed();
      },
    }),
    rejecting('SIMULATION_ABORTED'),
  );

  await assert.rejects(
    executeSimulation(prepared(), { signal: {}, runner: () => completed() }),
    rejecting('SIMULATION_REQUEST_INVALID'),
  );
});

test('executeSimulation limits signal names, counts and aggregate samples without requiring time', async () => {
  const half = Math.floor(SIMULATION_MAX_POINTS / 2);
  const cases = [
    completed({
      signals: [
        { name: 'v(1)', values: [1] },
        { name: 'v(2)', values: [1, 2] },
      ],
    }),
    completed({ signals: [{ name: 'v(1)\n', values: [1] }] }),
    completed({ signals: Array(1) }),
    completed({ signals: [{ name: 'x'.repeat(129), values: [1] }] }),
    completed({
      signals: Array.from({ length: SIMULATION_MAX_SIGNALS + 1 }, (_, i) => ({
        name: `v(${i})`,
        values: [1],
      })),
    }),
    completed({
      signals: [
        { name: 'v(1)', values: Array(half + 1).fill(0) },
        { name: 'v(2)', values: Array(half + 1).fill(0) },
      ],
    }),
    completed({
      signals: [{ name: 'v(1)', values: Array(half + 1).fill(0) }],
      time: Array(half + 1).fill(0),
    }),
  ];
  for (const result of cases)
    await assert.rejects(
      executeSimulation(prepared(), { runner: () => result }),
      rejecting('SIMULATION_RESULT_INVALID'),
    );

  const receipt = await executeSimulation(prepared(), {
    runner: () =>
      completed({
        signals: [{ name: 'v(1)', values: Array(half).fill(0) }],
        time: Array(half).fill(0),
      }),
  });
  assert.equal(receipt.signals[0].values.length + receipt.time.length, SIMULATION_MAX_POINTS);
});

test('executeSimulation requires a supported stimulus model before dispatch', async () => {
  let calls = 0;
  const runner = () => {
    calls += 1;
    return completed();
  };
  const passive = structuredClone(ir);
  passive.components = passive.components.filter((component) => component.id !== 'V1');
  const requests = [
    prepareSimulation(ir, { analysis: 'tran', step: 0.001, stop: 1 }),
    prepareSimulation(ir, { analysis: 'ac', sweep: 'dec', points: 10, start: 1, stop: 100 }),
    prepareSimulation(passive, { analysis: 'op' }),
  ];
  for (const request of requests)
    await assert.rejects(
      executeSimulation(request, { runner }),
      rejecting('SIMULATION_STIMULUS_REQUIRED'),
    );
  assert.equal(calls, 0);
  const receipt = await executeSimulation(prepared(), {
    runner: () => completed({ signals: [{ name: 'v(out)', values: [1] }] }),
  });
  assert.equal(receipt.analysis, 'op');
  assert.equal('time' in receipt, false);
});

test('SimulationRunnerError is an Error carrying a stable code', () => {
  const error = new SimulationRunnerError('SIMULATION_AUTH_REQUIRED', 'runner required');
  assert.ok(error instanceof Error);
  assert.equal(error.name, 'SimulationRunnerError');
  assert.equal(error.code, 'SIMULATION_AUTH_REQUIRED');
});
