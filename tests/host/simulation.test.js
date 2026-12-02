import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { apply } from '../../src/host/plugin.js';
import { createOperations } from '../../src/host/operations.js';
import { readSpec } from '../../src/core/data.js';
import { topologyFingerprint } from '../../src/core/ir-lifecycle.js';
import { prepareSimulation } from '../../src/core/simulation.js';
import { canonicalJson } from '../../src/core/simulation-runner.js';

const RC = JSON.parse(readSpec('examples/rc-verified.ir.json'));
const FIXTURE = {
  status: 'completed',
  version: 'ngspice-42',
  signals: [
    { name: 'v(vin)', values: [0, 1, 1] },
    { name: 'v(vout)', values: [0, 0.5, 1] },
  ],
};

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function sha256(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function makeAgent(id = 'session-1') {
  return { id };
}

/** The installed plugin context: no trusted simulation callback is wired here. */
function makeHost(config = {}) {
  const registrations = { commands: [], tools: [], sections: [], events: [] };
  const ctx = {
    logger: { warn() {} },
    fiber: { entry: { id: 'schematic', options: { config } } },
    effect(fn) {
      return fn();
    },
    on(name, handler) {
      registrations.events.push({ name, handler });
      return () => {};
    },
    commands: {
      register(definition) {
        registrations.commands.push(definition);
        return () => {};
      },
    },
    tools: {
      register(definition, options) {
        registrations.tools.push({ definition, options });
        return () => {};
      },
    },
    systemPrompt: {
      section(section) {
        registrations.sections.push(section);
        return () => {};
      },
    },
  };
  return { ctx, registrations };
}

function command(registrations) {
  const found = registrations.commands.find((entry) => entry.name === 'schematic');
  assert.ok(found, 'schematic command registered');
  return found;
}

function invokeCommand(command, request, { agent = makeAgent(), signal } = {}) {
  return command.handler({
    commandId: 'c1',
    agent,
    rawInput: JSON.stringify(request),
    attachments: [],
    signal,
  });
}

function envelope(response) {
  return JSON.parse(response.text);
}

/**
 * An internal runtime. Only a test harness may inject the trusted callbacks;
 * requests cannot reach them.
 */
function makeRuntime({ runner, authorize, config } = {}) {
  const state = {
    config: clone(config ?? { enabled: true, activation: 'auto' }),
    runnerCalls: 0,
    payloads: [],
    authorizeCalls: [],
  };
  const runtime = {
    ctx: {
      logger: { warn() {} },
      fiber: { entry: { options: { config: state.config } } },
    },
    readConfig: () => state.config,
    active: new Set(),
  };
  if (runner !== undefined) {
    runtime.simulationRunner = async (payload) => {
      state.runnerCalls += 1;
      state.payloads.push(payload);
      return runner(payload);
    };
  }
  if (authorize !== undefined) {
    runtime.authorizeSimulation = async (request) => {
      state.authorizeCalls.push(request);
      return authorize(request);
    };
  }
  return { operations: createOperations(runtime), state };
}

function simulateExecute(operations, { agent = makeAgent(), signal, options } = {}) {
  return operations.operate(
    { action: 'simulate_execute', ir: clone(RC), options: options ?? { analysis: 'op' } },
    { agent, signal },
  );
}

test('installed host has no simulation authority and simulate only prepares', async () => {
  const { ctx, registrations } = makeHost();
  const operations = apply(ctx, {});
  const agent = makeAgent();
  const request = { action: 'simulate_execute', ir: clone(RC), options: { analysis: 'op' } };

  const denied = await operations.operate(request, { agent });
  assert.equal(denied.ok, false);
  assert.equal(denied.error.code, 'SIMULATION_AUTH_REQUIRED');
  assert.deepEqual(
    envelope(await invokeCommand(command(registrations), request, { agent })),
    denied,
  );

  const prepared = await operations.operate(
    { action: 'simulate', ir: clone(RC), options: { analysis: 'op' } },
    { agent },
  );
  assert.equal(prepared.ok, true);
  assert.equal(prepared.data.status, 'ready-for-authorized-runner');
  assert.equal(prepared.data.source_execution, 'not-executed');
  assert.deepEqual(prepared.data.analysis, { analysis: 'op' });
  assert.match(prepared.data.netlist, /R1 VIN VOUT 1k/);
  assert.equal(prepared.data.reproducibility.netlist_sha256, sha256(prepared.data.netlist));
});

test('simulate_execute requires both a trusted runner and an authorization callback', async () => {
  for (const runtimeOptions of [{}, { runner: () => clone(FIXTURE) }, { authorize: () => true }]) {
    const { operations, state } = makeRuntime(runtimeOptions);
    const result = await simulateExecute(operations);
    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'SIMULATION_AUTH_REQUIRED');
    assert.equal(state.runnerCalls, 0);
  }
});

test('each execution request requires fresh authorization', async () => {
  let approved = true;
  const { operations, state } = makeRuntime({
    runner: () => clone(FIXTURE),
    authorize: () => approved,
  });
  assert.equal((await simulateExecute(operations)).ok, true);
  approved = false;
  assert.equal((await simulateExecute(operations)).error.code, 'SIMULATION_AUTH_REQUIRED');
  assert.equal(state.authorizeCalls.length, 2);
  assert.equal(state.runnerCalls, 1);
});

test('authorization must return exactly true before the runner is called', async () => {
  for (const answer of [false, undefined, null, 0, 1, 'true', {}]) {
    const { operations, state } = makeRuntime({
      runner: () => clone(FIXTURE),
      authorize: () => answer,
    });
    const result = await simulateExecute(operations);
    assert.equal(result.ok, false, `authorization ${String(answer)} must be refused`);
    assert.equal(result.error.code, 'SIMULATION_AUTH_REQUIRED');
    assert.equal(state.runnerCalls, 0);
  }
});

test('a failing authorization callback is a refusal, not a leaked runner error', async () => {
  const baseline = await simulateExecute(
    makeRuntime({ runner: () => clone(FIXTURE), authorize: () => false }).operations,
  );
  assert.equal(baseline.ok, false);
  assert.equal(baseline.error.code, 'SIMULATION_AUTH_REQUIRED');

  const cases = [
    () => {
      throw new Error('approval backend exploded');
    },
    async () => {
      throw new Error('approval backend exploded');
    },
  ];
  for (const authorize of cases) {
    const { operations, state } = makeRuntime({
      runner: () => clone(FIXTURE),
      authorize,
    });
    const result = await simulateExecute(operations);
    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'SIMULATION_AUTH_REQUIRED');
    assert.equal(result.error.message, baseline.error.message);
    assert.doesNotMatch(result.error.message, /approval backend exploded/);
    assert.equal(state.runnerCalls, 0);
  }
});

test('authorized execution passes the request facts and returns a receipt', async () => {
  const prepared = prepareSimulation(clone(RC), { analysis: 'op' });
  const agent = makeAgent();
  const controller = new AbortController();
  const { operations, state } = makeRuntime({
    runner: () => clone(FIXTURE),
    authorize: () => true,
  });

  const result = await simulateExecute(operations, { agent, signal: controller.signal });
  assert.equal(result.ok, true, result.error?.message);

  assert.equal(state.authorizeCalls.length, 1);
  const authorization = state.authorizeCalls[0];
  assert.deepEqual(Object.keys(authorization).sort(), [
    'agent',
    'analysis',
    'netlist_sha256',
    'signal',
    'topology_fingerprint',
  ]);
  assert.equal(authorization.agent, agent);
  assert.equal(authorization.signal, controller.signal);
  assert.deepEqual(authorization.analysis, { analysis: 'op' });
  assert.equal(authorization.netlist_sha256, prepared.reproducibility.netlist_sha256);
  assert.equal(authorization.topology_fingerprint, topologyFingerprint(RC));

  assert.equal(state.runnerCalls, 1);
  const payload = state.payloads[0];
  assert.ok(Object.isFrozen(payload));
  assert.deepEqual(Object.keys(payload).sort(), [
    'analysis',
    'netlist',
    'netlist_sha256',
    'signal',
  ]);
  assert.equal(payload.netlist, prepared.netlist);
  assert.equal(payload.netlist_sha256, prepared.reproducibility.netlist_sha256);
  assert.equal(payload.signal, controller.signal);
  assert.deepEqual(payload.analysis, { analysis: 'op' });

  assert.equal(result.data.source_execution, 'executed');
  assert.equal(result.data.status, 'completed');
  assert.equal(result.data.analysis, 'op');
  assert.equal(result.data.netlist_sha256, prepared.reproducibility.netlist_sha256);
  assert.equal(result.data.topology_fingerprint, topologyFingerprint(RC));
  assert.equal(result.data.version, 'ngspice-42');
  assert.deepEqual(result.data.signals, FIXTURE.signals);
  assert.equal(
    result.data.waveform_sha256,
    sha256(canonicalJson({ analysis: 'op', signals: FIXTURE.signals })),
  );
  assert.match(result.data.job.id, /^[0-9a-f-]{36}$/);
  assert.match(result.data.job.configHash, /^[a-f0-9]{16}$/);
});

test('this round executes only op because excitation cannot be represented yet', async () => {
  const cases = [
    { analysis: 'tran', step: 0.0005, stop: 0.001 },
    { analysis: 'ac', sweep: 'dec', points: 10, start: 1, stop: 1000 },
  ];
  for (const options of cases) {
    const { operations, state } = makeRuntime({
      runner: () => clone(FIXTURE),
      authorize: () => true,
    });
    const result = await simulateExecute(operations, { options });
    assert.equal(result.ok, false, JSON.stringify(options));
    assert.equal(result.error.code, 'SIMULATION_STIMULUS_REQUIRED');
    assert.equal(state.runnerCalls, 0);
    assert.equal(state.authorizeCalls.length, 0);
  }
});

test('simulate still prepares tran and ac requests without executing them', async () => {
  const { ctx } = makeHost();
  const operations = apply(ctx, {});
  const cases = [
    {
      options: { analysis: 'tran', step: 0.0005, stop: 0.001 },
      analysis: { analysis: 'tran', step: 0.0005, stop: 0.001 },
    },
    {
      options: { analysis: 'ac', sweep: 'dec', points: 10, start: 1, stop: 1000 },
      analysis: { analysis: 'ac', sweep: 'dec', points: 10, start: 1, stop: 1000 },
    },
  ];
  for (const { options, analysis } of cases) {
    const result = await operations.operate(
      { action: 'simulate', ir: clone(RC), options },
      { agent: makeAgent() },
    );
    assert.equal(result.ok, true, result.error?.message);
    assert.equal(result.data.status, 'ready-for-authorized-runner');
    assert.equal(result.data.source_execution, 'not-executed');
    assert.deepEqual(result.data.analysis, analysis);
    assert.match(result.data.netlist, /R1 VIN VOUT 1k/);
    assert.equal(result.data.reproducibility.netlist_sha256, sha256(result.data.netlist));
  }
});

test('simulation commands reject extra request fields before authorization', async () => {
  const { ctx, registrations } = makeHost();
  apply(ctx, {});
  const reply = envelope(
    await invokeCommand(command(registrations), {
      action: 'simulate_execute',
      ir: clone(RC),
      options: { analysis: 'op' },
      confirmed: true,
    }),
  );
  assert.equal(reply.ok, false);
  assert.equal(reply.error.code, 'INVALID_REQUEST');
});

test('request options cannot supply an executor or a netlist', async () => {
  const extraOptions = [
    { runner: () => clone(FIXTURE) },
    { netlist: 'R1 VIN VOUT 1k\n.end\n' },
    { command: 'ngspice -b' },
    { cwd: 'C:/tmp' },
    { env: { PATH: '.' } },
  ];
  for (const options of extraOptions) {
    const { operations, state } = makeRuntime({
      runner: () => clone(FIXTURE),
      authorize: () => true,
    });
    const result = await simulateExecute(operations, {
      options: { analysis: 'op', ...options },
    });
    assert.equal(result.ok, false, JSON.stringify(options));
    assert.equal(result.error.code, 'INVALID_REQUEST');
    assert.equal(state.runnerCalls, 0);
    assert.equal(state.authorizeCalls.length, 0);
  }
});

test('cancellation during authorization wins over a disabled configuration', async () => {
  const entered = Promise.withResolvers();
  const gate = Promise.withResolvers();
  const controller = new AbortController();
  const { operations, state } = makeRuntime({
    runner: () => clone(FIXTURE),
    authorize: () => {
      entered.resolve();
      return gate.promise;
    },
  });

  const pending = simulateExecute(operations, {
    agent: makeAgent(),
    signal: controller.signal,
  });
  await entered.promise;
  controller.abort();
  state.config = { enabled: false, activation: 'auto' };
  gate.resolve(true);

  const result = await pending;
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'SIMULATION_ABORTED');
  assert.equal(state.runnerCalls, 0);
});

test('cancellation during execution remains aborted when the runner reports a generic child exit', async () => {
  const entered = Promise.withResolvers();
  const controller = new AbortController();
  const { operations, state } = makeRuntime({
    authorize: () => true,
    runner: ({ signal }) =>
      new Promise((_, reject) => {
        assert.equal(signal, controller.signal);
        signal.addEventListener('abort', () => reject(new Error('private runner diagnostics')), {
          once: true,
        });
        entered.resolve();
      }),
  });
  const pending = simulateExecute(operations, { agent: makeAgent(), signal: controller.signal });
  await entered.promise;
  controller.abort();
  const result = await pending;
  assert.equal(state.runnerCalls, 1);
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'SIMULATION_ABORTED');
  assert.doesNotMatch(JSON.stringify(result), /private runner diagnostics/);
});

test('a disabled configuration during authorization refuses without running', async () => {
  const entered = Promise.withResolvers();
  const gate = Promise.withResolvers();
  const { operations, state } = makeRuntime({
    runner: () => clone(FIXTURE),
    authorize: () => {
      entered.resolve();
      return gate.promise;
    },
  });

  const pending = simulateExecute(operations, { agent: makeAgent() });
  await entered.promise;
  state.config = { enabled: false, activation: 'auto' };
  gate.resolve(true);

  const result = await pending;
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'SCHEMATIC_DISABLED');
  assert.equal(state.runnerCalls, 0);
});

test('model tools neither publish nor accept simulate_execute', async () => {
  const { ctx, registrations } = makeHost({ activation: 'always' });
  apply(ctx, { activation: 'always' });
  const heavy = registrations.tools.find((entry) => entry.definition.name === 'schematic');
  assert.ok(heavy, 'heavy schematic tool registered');
  assert.equal(heavy.options.when({ agent: makeAgent() }), true);

  assert.equal(
    heavy.definition.parameters.properties.action.enum.includes('simulate_execute'),
    false,
  );
  assert.doesNotMatch(heavy.definition.description, /simulate_execute/);

  const result = await heavy.definition.execute(
    { action: 'simulate_execute', ir: clone(RC), options: { analysis: 'op' } },
    { agent: makeAgent(), signal: new AbortController().signal },
  );
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'UNKNOWN_ACTION');
});
