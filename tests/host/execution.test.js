import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_CONFIG,
  normalizePluginConfig,
  publicSettings,
  saveSettings,
  validateSettingsPatch,
} from '../../src/host/config.js';
import {
  buildBwrapArgs,
  createExecutionRuntime,
  createLegacyBwrapRuntime,
} from '../../src/host/execution.js';
import { HEAVY_ACTIONS } from '../../src/host/tools.js';

const RENDER_REQUEST = { backend: 'circuitikz', source: 'x', timeoutMs: 1000, grant: {} };
const SIMULATION_REQUEST = { analysis: 'op', netlist: 'R1 A B 1k\n.end\n', grant: {} };

test('the default execution runtime is the independent runner, never bubblewrap', async () => {
  const readConfig = () => ({ ...DEFAULT_CONFIG, allowBackendExecution: true });
  const runtime = createExecutionRuntime({
    readConfig,
    env: { DSH_SCHEMATIC_BWRAP: '/usr/bin/bwrap' },
  });
  assert.equal(typeof runtime.renderRunner, 'function');
  assert.equal(typeof runtime.simulationRunner, 'function');
  // No global-switch authorizer remains: only a per-request grant authorizes.
  assert.equal(runtime.authorizeRender, undefined);
  assert.equal(runtime.authorizeSimulation, undefined);
  assert.equal(runtime.runnerClient.describe().configured, false);
  // Even with allowBackendExecution on and a bwrap binary configured, an
  // unconfigured runner fails closed instead of executing locally.
  await assert.rejects(runtime.renderRunner(RENDER_REQUEST), { code: 'RUNNER_UNAVAILABLE' });
  await assert.rejects(runtime.simulationRunner(SIMULATION_REQUEST), {
    code: 'RUNNER_UNAVAILABLE',
  });
});

test('the legacy bubblewrap runtime is retained but refuses by default', async () => {
  const off = createLegacyBwrapRuntime({ readConfig: () => ({}) });
  assert.equal(await off.authorizeRender(), false);
  assert.equal(await off.authorizeSimulation(), false);
  await assert.rejects(off.renderRunner(RENDER_REQUEST), { code: 'SANDBOX_DENIED' });

  const on = createLegacyBwrapRuntime({ readConfig: () => ({ allowBackendExecution: true }) });
  assert.equal(await on.authorizeRender(), true);
  assert.equal(await on.authorizeSimulation(), true);
});

test('the model tool cannot confirm or run backends', () => {
  for (const action of [
    'save_settings',
    'render_execute',
    'simulate_execute',
    'confirm_execution',
  ]) {
    assert.equal(HEAVY_ACTIONS.includes(action), false, action);
  }
  assert.equal(HEAVY_ACTIONS.includes('settings'), true);
});

test('the execution setting validates and defaults to false', () => {
  assert.equal(normalizePluginConfig({}).allowBackendExecution, false);
  assert.equal(normalizePluginConfig({ allowBackendExecution: true }).allowBackendExecution, true);
  assert.deepEqual(validateSettingsPatch({ allowBackendExecution: true }), {
    allowBackendExecution: true,
  });
  assert.throws(() => validateSettingsPatch({ allowBackendExecution: 'yes' }), {
    code: 'INVALID_REQUEST',
  });
});

test('the runner socket is a persisted non-secret setting', () => {
  assert.equal(normalizePluginConfig({}).runnerSocket, '');
  assert.equal(
    normalizePluginConfig({ runnerSocket: ' /run/dsh-schematic/runner.sock ' }).runnerSocket,
    '/run/dsh-schematic/runner.sock',
  );
  assert.deepEqual(validateSettingsPatch({ runnerSocket: '/run/x.sock' }), {
    runnerSocket: '/run/x.sock',
  });
  assert.deepEqual(validateSettingsPatch({ runnerSocket: '' }), { runnerSocket: '' });
  assert.throws(() => validateSettingsPatch({ runnerSocket: 5 }), { code: 'INVALID_REQUEST' });
  assert.throws(() => validateSettingsPatch({ runnerSocket: 'a\u0000b' }), {
    code: 'INVALID_REQUEST',
  });
  assert.equal(publicSettings(DEFAULT_CONFIG).runnerSocket, '');
  // The shared secret is environment-only and is refused as a profile setting.
  assert.equal(Object.hasOwn(DEFAULT_CONFIG, 'runnerSecret'), false);
  assert.throws(() => validateSettingsPatch({ runnerSecret: 'x' }), { code: 'INVALID_REQUEST' });
  assert.throws(() => validateSettingsPatch({ runnerSocketSecret: 'x' }), {
    code: 'INVALID_REQUEST',
  });
});

test('the setting and runner socket are saved through the config editor', async () => {
  assert.equal(publicSettings(DEFAULT_CONFIG).allowBackendExecution, false);
  const entry = { options: { config: {} } };
  const calls = [];
  const ctx = {
    fiber: { entry },
    get: (name) =>
      name === 'configEditor'
        ? {
            async edit(target, change) {
              calls.push({ target, next: change(target.options.config) });
            },
          }
        : undefined,
  };
  await saveSettings(ctx, { allowBackendExecution: true, runnerSocket: '/run/x.sock' });
  assert.deepEqual(calls, [
    { target: entry, next: { allowBackendExecution: true, runnerSocket: '/run/x.sock' } },
  ]);
});

test('the legacy sandbox argv is fixed and has no shell or network', () => {
  const args = buildBwrapArgs({
    workdir: '/tmp/work',
    command: 'latex',
    args: ['-no-shell-escape', 'diagram.tex'],
  });
  assert.equal(args.includes('--unshare-net'), true);
  assert.equal(args.includes('--unshare-ipc'), true);
  assert.equal(args.includes('--unshare-uts'), true);
  assert.equal(args.includes('--cap-drop'), true);
  assert.equal(args[args.indexOf('--cap-drop') + 1], 'ALL');
  assert.equal(args.includes('--clearenv'), true);
  const separator = args.indexOf('--');
  assert.equal(separator > 0, true);
  assert.deepEqual(args.slice(separator + 1), ['latex', '-no-shell-escape', 'diagram.tex']);
  assert.equal(args.includes('/root'), false);
  assert.equal(args.includes('/etc'), false);
  assert.equal(args.includes('/home'), false);
});

test('the legacy runtime probes dependencies through the bounded read-only path', async () => {
  const runtime = createLegacyBwrapRuntime({
    readConfig: () => ({ allowBackendExecution: true }),
    env: { ...process.env, DSH_SCHEMATIC_BWRAP: '/nonexistent/bwrap' },
  });
  await assert.rejects(
    runtime.renderRunner({ backend: 'circuitikz', source: 'x', timeoutMs: 1000 }),
    { code: 'RENDER_UNAVAILABLE' },
  );
});
