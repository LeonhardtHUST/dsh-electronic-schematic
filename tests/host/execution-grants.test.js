/**
 * End-to-end Host grant flow over a fake Unix-socket runner.
 *
 * No real runner, TeX, Python, or ngspice is involved: the fixture speaks the
 * documented NDJSON protocol, verifies grants and signs receipts. These tests
 * prove the default execution path is the independent runner and that every
 * authorization failure is closed.
 */
import assert from 'node:assert/strict';
import baseTest, { after, before } from 'node:test';
import { readSpec } from '../../src/core/data.js';
import { DEFAULT_CONFIG } from '../../src/host/config.js';
import { createExecutionRuntime } from '../../src/host/execution.js';
import { createOperations } from '../../src/host/operations.js';
import { RUNNER_SECRET_ENV, RUNNER_SOCKET_ENV, issueGrant } from '../../src/host/runner-client.js';
import {
  TEST_SECRET,
  createFakeRunnerClient,
  sha256Text,
  startFakeRunner,
} from './runner-fixtures.js';

// Socket I/O cases are Unix-only; platform-independent grant verification is
// covered by tests/host/grant-signature.test.js on every platform.
const skipUnix = process.platform === 'win32';
const test = (name, fn) => baseTest(name, { skip: skipUnix }, fn);

const RC = JSON.parse(readSpec('examples/rc-verified.ir.json'));
const AGENT = { id: 'test-agent' };
const BACKEND = 'schemdraw';
const OPTIONS = { backend: BACKEND };

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function config(overrides = {}) {
  return { ...DEFAULT_CONFIG, allowBackendExecution: true, ...overrides };
}

/** Operations wired exactly like production, with the socket env injected. */
function makeSocketOperations(socketPath, { readConfig = () => config() } = {}) {
  const runtime = createExecutionRuntime({
    readConfig,
    env: {
      ...process.env,
      [RUNNER_SOCKET_ENV]: socketPath,
      [RUNNER_SECRET_ENV]: TEST_SECRET,
    },
  });
  return createOperations({ ctx: {}, readConfig, active: new Set(), ...runtime });
}

let socketRunner;
let socketOperations;

before(async () => {
  if (skipUnix) return;
  socketRunner = await startFakeRunner();
  socketOperations = makeSocketOperations(socketRunner.socketPath);
});

after(async () => {
  if (socketRunner) await socketRunner.close();
});

async function confirm(operations, { ir = clone(RC), options = OPTIONS, agent = AGENT } = {}) {
  return operations.operate({ action: 'confirm_execution', ir, options }, { agent });
}

async function renderExecute(
  operations,
  grant,
  { ir = clone(RC), options = {}, agent = AGENT } = {},
) {
  return operations.operate(
    {
      action: 'render_execute',
      ir,
      options: { ...OPTIONS, ...options, ...(grant === undefined ? {} : { grant }) },
    },
    { agent },
  );
}

test('confirm_execution issues the documented grant without executing the backend', async () => {
  const preview = await socketOperations.operate(
    { action: 'render', ir: clone(RC), options: OPTIONS },
    { agent: AGENT },
  );
  assert.equal(preview.ok, true, preview.error?.message);

  const beforeOps = socketRunner.requests.length;
  const confirmed = await confirm(socketOperations);
  assert.equal(confirmed.ok, true, confirmed.error?.message);
  const { grant } = confirmed.data;
  assert.deepEqual(Object.keys(grant).sort(), [
    'backend',
    'expires_at',
    'nonce',
    'source_sha256',
    'timeout_ms',
    'token',
    'topology_fingerprint',
  ]);
  assert.equal(grant.backend, BACKEND);
  assert.equal(grant.source_sha256, sha256Text(preview.data.source));
  assert.match(grant.topology_fingerprint, /^[a-f0-9]{64}$/u);
  assert.equal(grant.timeout_ms, 30_000);
  assert.match(grant.token, /^[a-f0-9]{64}$/u);
  assert.equal(confirmed.data.mode, 'render');
  assert.equal(confirmed.data.source_format, 'py');
  // Source generation and a ping only; the backend was not executed.
  assert.deepEqual(
    socketRunner.requests.slice(beforeOps).map((request) => request.op),
    ['ping'],
  );
});

test('render_execute accepts the grant object and runs through the socket runner', async () => {
  const before = socketRunner.requests.filter((request) => request.op === 'render').length;
  const confirmed = await confirm(socketOperations);
  assert.equal(confirmed.ok, true, confirmed.error?.message);

  const executed = await renderExecute(socketOperations, confirmed.data.grant);
  assert.equal(executed.ok, true, executed.error?.message);
  assert.equal(executed.data.source_execution, 'executed');
  assert.equal(executed.data.format, 'svg');
  assert.equal(executed.data.source_sha256, confirmed.data.grant.source_sha256);
  assert.equal(executed.data.report.source_execution, 'executed');
  assert.equal(
    executed.data.report.topology_fingerprint,
    confirmed.data.grant.topology_fingerprint,
  );
  const sent = socketRunner.requests.filter((request) => request.op === 'render').at(-1);
  assert.equal(sent.source, executed.data.source);
  assert.deepEqual(sent.grant, confirmed.data.grant);
  assert.equal(
    socketRunner.requests.filter((request) => request.op === 'render').length,
    before + 1,
  );
});

test('render_execute without a grant is refused before the runner is reached', async () => {
  const before = socketRunner.requests.length;
  const denied = await renderExecute(socketOperations, undefined);
  assert.equal(denied.ok, false);
  assert.equal(denied.error.code, 'RENDER_AUTH_REQUIRED');
  assert.equal(socketRunner.requests.length, before);
});

test('a bare token, a bare object, or extra grant fields are refused', async () => {
  const confirmed = await confirm(socketOperations);
  const grant = confirmed.data.grant;
  const cases = [
    grant.token,
    { token: grant.token },
    { ...grant, topology_fingerprint: grant.topology_fingerprint, extra: 'field' },
    { ...grant, nonce: 'not-a-uuid' },
    { ...grant, source_sha256: 'not-hex' },
    { ...grant, timeout_ms: 5 },
  ];
  for (const candidate of cases) {
    const denied = await renderExecute(socketOperations, candidate);
    assert.equal(denied.ok, false, String(candidate));
    assert.equal(denied.error.code, 'RENDER_AUTH_INVALID', String(candidate));
  }
});

test('a tampered grant signature is refused without running the backend', async () => {
  const confirmed = await confirm(socketOperations);
  const grant = confirmed.data.grant;
  const before = socketRunner.requests.filter((request) => request.op === 'render').length;
  for (const tampered of [
    { ...grant, token: 'a'.repeat(64) },
    { ...grant, source_sha256: 'b'.repeat(64) },
    { ...grant, backend: 'circuitikz' },
    { ...grant, timeout_ms: grant.timeout_ms + 1 },
  ]) {
    const denied = await renderExecute(socketOperations, tampered);
    assert.equal(denied.ok, false, JSON.stringify(tampered));
    assert.equal(denied.error.code, 'RENDER_AUTH_INVALID', denied.error?.message);
  }
  assert.equal(socketRunner.requests.filter((request) => request.op === 'render').length, before);
});

test('an expired grant is refused even with a valid signature', async () => {
  const confirmed = await confirm(socketOperations);
  const grant = confirmed.data.grant;
  const expired = issueGrant({
    secret: TEST_SECRET,
    facts: {
      backend: grant.backend,
      source_sha256: grant.source_sha256,
      topology_fingerprint: grant.topology_fingerprint,
      timeout_ms: grant.timeout_ms,
    },
    now: Date.now() - 10 * 60_000,
    ttlMs: 1000,
  });
  const denied = await renderExecute(socketOperations, expired);
  assert.equal(denied.ok, false);
  assert.equal(denied.error.code, 'RENDER_AUTH_EXPIRED');
});

test('source or topology changes after confirmation are refused', async () => {
  const confirmed = await confirm(socketOperations);
  const changedSource = await renderExecute(socketOperations, confirmed.data.grant, {
    options: { preset: 'ieee-classic' },
  });
  assert.equal(changedSource.ok, false);
  assert.equal(changedSource.error.code, 'RENDER_SOURCE_MISMATCH');

  const wrongTopology = issueGrant({
    secret: TEST_SECRET,
    facts: {
      backend: confirmed.data.grant.backend,
      source_sha256: confirmed.data.grant.source_sha256,
      topology_fingerprint: 'a'.repeat(64),
      timeout_ms: confirmed.data.grant.timeout_ms,
    },
  });
  const wrongTopologyResult = await renderExecute(socketOperations, wrongTopology);
  assert.equal(wrongTopologyResult.ok, false);
  assert.equal(wrongTopologyResult.error.code, 'RENDER_SOURCE_MISMATCH');

  const wrongBackend = await renderExecute(socketOperations, confirmed.data.grant, {
    options: { backend: 'circuitikz' },
  });
  assert.equal(wrongBackend.ok, false);
  assert.equal(wrongBackend.error.code, 'RENDER_AUTH_INVALID');
});

test('concurrent use of one grant is reserved before the first await', async () => {
  const grant = (await confirm(socketOperations)).data.grant;
  const [first, second] = await Promise.all([
    renderExecute(socketOperations, grant),
    renderExecute(socketOperations, grant),
  ]);
  const ok = [first, second].filter((result) => result.ok);
  const denied = [first, second].filter((result) => !result.ok);
  assert.equal(ok.length, 1);
  assert.equal(denied.length, 1);
  assert.equal(denied[0].error.code, 'RENDER_AUTH_REPLAY');
});

test('a grant is one-shot: replaying it is refused', async () => {
  const confirmed = await confirm(socketOperations);
  const first = await renderExecute(socketOperations, confirmed.data.grant);
  assert.equal(first.ok, true, first.error?.message);
  const second = await renderExecute(socketOperations, confirmed.data.grant);
  assert.equal(second.ok, false);
  assert.equal(second.error.code, 'RENDER_AUTH_REPLAY');
});

test('a tampered runner response is refused after dispatch', async () => {
  const tampered = await startFakeRunner({
    handler: ({ request, conforming }) => {
      if (request.op !== 'render') return conforming(request);
      return { ...conforming(request), artifact_sha256: 'c'.repeat(64) };
    },
  });
  try {
    const operations = makeSocketOperations(tampered.socketPath);
    const confirmed = await confirm(operations);
    assert.equal(confirmed.ok, true, confirmed.error?.message);
    const executed = await renderExecute(operations, confirmed.data.grant);
    assert.equal(executed.ok, false);
    assert.equal(executed.error.code, 'RUNNER_ARTIFACT_MISMATCH');
    assert.equal(executed.data, undefined);
  } finally {
    await tampered.close();
  }
});

test('runner unavailable fails closed instead of falling back to a local backend', async () => {
  const noRunner = createOperations({
    ctx: {},
    readConfig: () => config(),
    active: new Set(),
    ...createExecutionRuntime({
      readConfig: () => config(),
      env: { [RUNNER_SECRET_ENV]: TEST_SECRET },
    }),
  });
  const denied = await confirm(noRunner);
  assert.equal(denied.ok, false);
  assert.equal(denied.error.code, 'RUNNER_UNAVAILABLE');

  // A correctly signed grant still cannot execute when the socket is absent.
  const confirmed = await confirm(socketOperations);
  const grant = confirmed.data.grant;
  const unsignable = await renderExecute(noRunner, grant);
  assert.equal(unsignable.ok, false);
  assert.equal(unsignable.error.code, 'RUNNER_UNAVAILABLE');

  const noSecret = await renderExecute(
    createOperations({
      ctx: {},
      readConfig: () => config(),
      active: new Set(),
      ...createExecutionRuntime({
        readConfig: () => config(),
        env: { [RUNNER_SOCKET_ENV]: socketRunner.socketPath },
      }),
    }),
    grant,
  );
  assert.equal(noSecret.ok, false);
  assert.equal(noSecret.error.code, 'RUNNER_UNAVAILABLE');
});

test('the settings switch and the runner are both required before a grant', async () => {
  const { client, calls } = createFakeRunnerClient();
  const readConfig = () => config({ allowBackendExecution: false });
  const operations = createOperations({
    ctx: {},
    readConfig,
    active: new Set(),
    ...createExecutionRuntime({ readConfig, runnerClient: client }),
  });
  const denied = await confirm(operations);
  assert.equal(denied.ok, false);
  assert.equal(denied.error.code, 'SANDBOX_DENIED');
  assert.equal(calls.render.length, 0);

  const enabledReadConfig = () => config();
  const enabled = createOperations({
    ctx: {},
    readConfig: enabledReadConfig,
    active: new Set(),
    ...createExecutionRuntime({ readConfig: enabledReadConfig, runnerClient: client }),
  });
  const confirmed = await confirm(enabled);
  assert.equal(confirmed.ok, true, confirmed.error?.message);

  // flip the setting off after confirmation: the execution is refused.
  const flakyReadConfig = () => config({ allowBackendExecution: false });
  const flaky = createOperations({
    ctx: {},
    readConfig: flakyReadConfig,
    active: new Set(),
    ...createExecutionRuntime({ readConfig: flakyReadConfig, runnerClient: client }),
  });
  const refused = await renderExecute(flaky, confirmed.data.grant);
  assert.equal(refused.ok, false);
  assert.equal(refused.error.code, 'SANDBOX_DENIED');
  assert.equal(calls.render.length, 0);
});

test('simulate confirm_execution binds the netlist and analysis and executes once', async () => {
  const beforeOps = socketRunner.requests.length;
  const confirmed = await socketOperations.operate(
    {
      action: 'confirm_execution',
      ir: clone(RC),
      options: { mode: 'simulate', analysis: 'op' },
    },
    { agent: AGENT },
  );
  assert.equal(confirmed.ok, true, confirmed.error?.message);
  const { grant } = confirmed.data;
  assert.deepEqual(Object.keys(grant).sort(), [
    'analysis',
    'expires_at',
    'netlist_sha256',
    'nonce',
    'timeout_ms',
    'token',
    'topology_fingerprint',
  ]);
  assert.equal(grant.analysis, 'op');
  assert.deepEqual(
    socketRunner.requests.slice(beforeOps).map((request) => request.op),
    ['ping'],
  );

  const executed = await socketOperations.operate(
    { action: 'simulate_execute', ir: clone(RC), options: { analysis: 'op', grant } },
    { agent: AGENT },
  );
  assert.equal(executed.ok, true, executed.error?.message);
  assert.equal(executed.data.source_execution, 'executed');
  assert.equal(executed.data.netlist_sha256, grant.netlist_sha256);
  assert.equal(executed.data.topology_fingerprint, grant.topology_fingerprint);

  const replay = await socketOperations.operate(
    { action: 'simulate_execute', ir: clone(RC), options: { analysis: 'op', grant } },
    { agent: AGENT },
  );
  assert.equal(replay.ok, false);
  assert.equal(replay.error.code, 'SIMULATION_AUTH_REPLAY');
});

test('simulate_execute without a grant is refused', async () => {
  const denied = await socketOperations.operate(
    { action: 'simulate_execute', ir: clone(RC), options: { analysis: 'op' } },
    { agent: AGENT },
  );
  assert.equal(denied.ok, false);
  assert.equal(denied.error.code, 'SIMULATION_AUTH_REQUIRED');
});

test('a render grant cannot be reused for simulation and vice versa', async () => {
  const renderGrant = (await confirm(socketOperations)).data.grant;
  const asSimulation = await socketOperations.operate(
    { action: 'simulate_execute', ir: clone(RC), options: { analysis: 'op', grant: renderGrant } },
    { agent: AGENT },
  );
  assert.equal(asSimulation.ok, false);
  assert.equal(asSimulation.error.code, 'SIMULATION_AUTH_INVALID');

  const simulateGrant = (
    await socketOperations.operate(
      {
        action: 'confirm_execution',
        ir: clone(RC),
        options: { mode: 'simulate', analysis: 'op' },
      },
      { agent: AGENT },
    )
  ).data.grant;
  const asRender = await renderExecute(socketOperations, simulateGrant);
  assert.equal(asRender.ok, false);
  assert.equal(asRender.error.code, 'RENDER_AUTH_INVALID');
});

test('runner failures after dispatch keep their stable error code', async () => {
  for (const [code, expected] of [
    ['RUNNER_TIMEOUT', 'RUNNER_TIMEOUT'],
    ['RUNNER_BACKEND_FAILED', 'RUNNER_BACKEND_FAILED'],
    ['RUNNER_UNAVAILABLE', 'RUNNER_UNAVAILABLE'],
  ]) {
    const { client } = createFakeRunnerClient();
    const failing = {
      ...client,
      render: async () => {
        const error = new Error('runner detail must not become a plugin crash');
        error.code = code;
        throw error;
      },
    };
    const readConfig = () => config();
    const operations = createOperations({
      ctx: {},
      readConfig,
      active: new Set(),
      ...createExecutionRuntime({ readConfig, runnerClient: failing }),
    });
    const confirmed = await confirm(operations);
    assert.equal(confirmed.ok, true, confirmed.error?.message);
    const executed = await renderExecute(operations, confirmed.data.grant);
    assert.equal(executed.ok, false, code);
    assert.equal(executed.error.code, expected);
  }
});
