import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { apply } from '../../src/host/plugin.js';
import { createOperations } from '../../src/host/operations.js';
import { readSpec } from '../../src/core/data.js';
import { topologyFingerprint } from '../../src/core/ir-lifecycle.js';
import { prepareSimulation } from '../../src/core/simulation.js';
import { canonicalJson } from '../../src/core/simulation-runner.js';
import { issueGrant } from '../../src/host/runner-client.js';
import { TEST_SECRET, createFakeRunnerClient } from './runner-fixtures.js';

const RC = JSON.parse(readSpec('examples/rc-verified.ir.json'));
const FIXTURE = {
  status: 'completed',
  version: 'ngspice-42',
  signals: [
    { name: 'v(vin)', values: [0, 1, 1] },
    { name: 'v(vout)', values: [0, 0.5, 1] },
  ],
};
const EXECUTION_CONFIG = {
  enabled: true,
  activation: 'auto',
  allowBackendExecution: true,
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

/** Build one simulation grant bound to the current RC netlist. */
function grantForSimulation({ analysis = 'op', now, ttlMs = 120_000 } = {}) {
  const prepared = prepareSimulation(clone(RC), { analysis });
  return issueGrant({
    secret: TEST_SECRET,
    facts: {
      analysis,
      netlist_sha256: prepared.reproducibility.netlist_sha256,
      topology_fingerprint: topologyFingerprint(RC),
      timeout_ms: 30_000,
    },
    ...(now === undefined ? {} : { now }),
    ttlMs,
  });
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
function makeRuntime({ runner, runnerClient, config } = {}) {
  const state = {
    config: clone(config ?? EXECUTION_CONFIG),
    runnerCalls: 0,
    payloads: [],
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
  if (runnerClient !== undefined) runtime.runnerClient = runnerClient;
  return { operations: createOperations(runtime), state };
}

function simulateExecute(operations, { grant, agent = makeAgent(), signal, options } = {}) {
  return operations.operate(
    {
      action: 'simulate_execute',
      ir: clone(RC),
      options: {
        analysis: 'op',
        ...options,
        ...(grant === undefined ? {} : { grant }),
      },
    },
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
  // The default profile disables backend execution outright.
  assert.equal(denied.error.code, 'SANDBOX_DENIED');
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

test('simulate_execute requires a grant and a wired simulation runner', async () => {
  const { client } = createFakeRunnerClient();
  const { operations, state } = makeRuntime({ runner: () => clone(FIXTURE), runnerClient: client });
  const missing = await simulateExecute(operations);
  assert.equal(missing.ok, false);
  assert.equal(missing.error.code, 'SIMULATION_AUTH_REQUIRED');
  assert.equal(state.runnerCalls, 0);

  const grant = grantForSimulation();
  const noRunner = makeRuntime({ runnerClient: client });
  const unavailable = await simulateExecute(noRunner.operations, { grant });
  assert.equal(unavailable.ok, false);
  assert.equal(unavailable.error.code, 'RUNNER_UNAVAILABLE');
  assert.equal(noRunner.state.runnerCalls, 0);
});

test('a grant is one-shot: replaying it is refused after one execution', async () => {
  const { client } = createFakeRunnerClient();
  const { operations, state } = makeRuntime({ runner: () => clone(FIXTURE), runnerClient: client });
  const grant = grantForSimulation();
  assert.equal((await simulateExecute(operations, { grant })).ok, true);
  const replay = await simulateExecute(operations, { grant });
  assert.equal(replay.ok, false);
  assert.equal(replay.error.code, 'SIMULATION_AUTH_REPLAY');
  assert.equal(state.runnerCalls, 1);
});

test('malformed, tampered, expired or mismatched grants are refused without running', async () => {
  const { client } = createFakeRunnerClient();
  const { operations, state } = makeRuntime({ runner: () => clone(FIXTURE), runnerClient: client });
  const grant = grantForSimulation();
  const malformed = [
    grant.token,
    { token: grant.token },
    { ...grant, extra: 'field' },
    { ...grant, nonce: 'not-a-uuid' },
    { ...grant, analysis: 'tran' },
    { ...grant, token: 'a'.repeat(64) },
    { ...grant, netlist_sha256: 'b'.repeat(64) },
  ];
  for (const candidate of malformed) {
    const result = await simulateExecute(operations, { grant: candidate });
    assert.equal(result.ok, false, String(candidate));
    assert.ok(
      ['SIMULATION_AUTH_INVALID', 'SIMULATION_NETLIST_MISMATCH'].includes(result.error.code),
      `${result.error.code}: ${JSON.stringify(candidate)}`,
    );
  }
  assert.equal(state.runnerCalls, 0);

  const expired = grantForSimulation({ now: Date.now() - 10 * 60_000, ttlMs: 1000 });
  const expiredResult = await simulateExecute(operations, { grant: expired });
  assert.equal(expiredResult.ok, false);
  assert.equal(expiredResult.error.code, 'SIMULATION_AUTH_EXPIRED');
  assert.equal(state.runnerCalls, 0);

  // A valid signature bound to another analysis is not a netlist mismatch but
  // an authorization mismatch; it must still never reach the runner.
  const otherAnalysis = issueGrant({
    secret: TEST_SECRET,
    facts: {
      analysis: 'tran',
      netlist_sha256: grant.netlist_sha256,
      topology_fingerprint: grant.topology_fingerprint,
      timeout_ms: 30_000,
    },
  });
  const wrongAnalysis = await simulateExecute(operations, { grant: otherAnalysis });
  assert.equal(wrongAnalysis.ok, false);
  assert.equal(wrongAnalysis.error.code, 'SIMULATION_AUTH_INVALID');
  assert.equal(state.runnerCalls, 0);
});

test('authorized execution passes the grant and request facts and returns a receipt', async () => {
  const { client } = createFakeRunnerClient();
  const prepared = prepareSimulation(clone(RC), { analysis: 'op' });
  const agent = makeAgent();
  const controller = new AbortController();
  const { operations, state } = makeRuntime({ runner: () => clone(FIXTURE), runnerClient: client });
  const grant = grantForSimulation();

  const result = await simulateExecute(operations, { grant, agent, signal: controller.signal });
  assert.equal(result.ok, true, result.error?.message);

  assert.equal(state.runnerCalls, 1);
  const payload = state.payloads[0];
  assert.deepEqual(Object.keys(payload).sort(), [
    'analysis',
    'grant',
    'netlist',
    'netlist_sha256',
    'signal',
    'timeoutMs',
  ]);
  assert.equal(payload.netlist, prepared.netlist);
  assert.equal(payload.netlist_sha256, prepared.reproducibility.netlist_sha256);
  assert.equal(payload.analysis, 'op');
  assert.equal(payload.timeoutMs, 30_000);
  assert.deepEqual(payload.grant, grant);
  assert.equal(payload.signal, controller.signal);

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
    const { client } = createFakeRunnerClient();
    const { operations, state } = makeRuntime({
      runner: () => clone(FIXTURE),
      runnerClient: client,
    });
    const result = await simulateExecute(operations, { options, grant: grantForSimulation() });
    assert.equal(result.ok, false, JSON.stringify(options));
    assert.equal(result.error.code, 'SIMULATION_STIMULUS_REQUIRED');
    assert.equal(state.runnerCalls, 0);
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

test('request options cannot supply an executor, a netlist or an environment', async () => {
  const extraOptions = [
    { runner: () => clone(FIXTURE) },
    { netlist: 'R1 VIN VOUT 1k\n.end\n' },
    { command: 'ngspice -b' },
    { cwd: 'C:/tmp' },
    { env: { PATH: '.' } },
  ];
  for (const options of extraOptions) {
    const { client } = createFakeRunnerClient();
    const { operations, state } = makeRuntime({
      runner: () => clone(FIXTURE),
      runnerClient: client,
    });
    const result = await simulateExecute(operations, {
      grant: grantForSimulation(),
      options,
    });
    assert.equal(result.ok, false, JSON.stringify(options));
    assert.equal(result.error.code, 'INVALID_REQUEST');
    assert.equal(state.runnerCalls, 0);
  }
});

test('cancellation before dispatch refuses without running', async () => {
  const { client } = createFakeRunnerClient();
  const { operations, state } = makeRuntime({ runner: () => clone(FIXTURE), runnerClient: client });
  const controller = new AbortController();
  controller.abort();
  const result = await simulateExecute(operations, {
    grant: grantForSimulation(),
    agent: makeAgent(),
    signal: controller.signal,
  });
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'SIMULATION_ABORTED');
  assert.equal(state.runnerCalls, 0);
});

test('cancellation during execution remains aborted when the runner reports a generic child exit', async () => {
  const entered = Promise.withResolvers();
  const controller = new AbortController();
  const { client } = createFakeRunnerClient();
  const { operations, state } = makeRuntime({
    runnerClient: client,
    runner: ({ signal }) =>
      new Promise((_, reject) => {
        assert.equal(signal, controller.signal);
        signal.addEventListener('abort', () => reject(new Error('private runner diagnostics')), {
          once: true,
        });
        entered.resolve();
      }),
  });
  const pending = simulateExecute(operations, {
    grant: grantForSimulation(),
    agent: makeAgent(),
    signal: controller.signal,
  });
  await entered.promise;
  controller.abort();
  const result = await pending;
  assert.equal(state.runnerCalls, 1);
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'SIMULATION_ABORTED');
  assert.doesNotMatch(JSON.stringify(result), /private runner diagnostics/);
});

test('a disabled configuration refuses a valid grant without running', async () => {
  const { client } = createFakeRunnerClient();
  for (const config of [
    { ...EXECUTION_CONFIG, enabled: false },
    { ...EXECUTION_CONFIG, allowBackendExecution: false },
  ]) {
    const { operations, state } = makeRuntime({
      runner: () => clone(FIXTURE),
      runnerClient: client,
      config,
    });
    const result = await simulateExecute(operations, { grant: grantForSimulation() });
    assert.equal(result.ok, false, JSON.stringify(config));
    assert.ok(
      ['SCHEMATIC_DISABLED', 'SANDBOX_DENIED'].includes(result.error.code),
      result.error.code,
    );
    assert.equal(state.runnerCalls, 0);
  }
});

test('model tools neither publish nor accept simulate_execute or confirm_execution', async () => {
  const { ctx, registrations } = makeHost({ activation: 'always' });
  apply(ctx, { activation: 'always' });
  const heavy = registrations.tools.find((entry) => entry.definition.name === 'schematic');
  assert.ok(heavy, 'heavy schematic tool registered');
  assert.equal(heavy.options.when({ agent: makeAgent() }), true);

  for (const action of ['simulate_execute', 'render_execute', 'confirm_execution']) {
    assert.equal(
      heavy.definition.parameters.properties.action.enum.includes(action),
      false,
      action,
    );
    assert.doesNotMatch(heavy.definition.description, new RegExp(action, 'u'));
  }

  for (const action of ['simulate_execute', 'confirm_execution']) {
    const result = await heavy.definition.execute(
      { action, ir: clone(RC), options: { analysis: 'op' } },
      { agent: makeAgent(), signal: new AbortController().signal },
    );
    assert.equal(result.ok, false, action);
    assert.equal(result.error.code, 'UNKNOWN_ACTION');
  }
});
