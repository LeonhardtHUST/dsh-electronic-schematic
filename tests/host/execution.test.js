import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import test from 'node:test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { prepareSimulation } from '../../src/core/simulation.js';
import { createOperations } from '../../src/host/operations.js';
import {
  DEFAULT_CONFIG,
  normalizePluginConfig,
  publicSettings,
  saveSettings,
  validateSettingsPatch,
} from '../../src/host/config.js';
import { buildBwrapArgs, createExecutionRuntime } from '../../src/host/execution.js';
import { HEAVY_ACTIONS } from '../../src/host/tools.js';
import { renderSchematic } from '../../src/render/index.js';

const ir = JSON.parse(
  readFileSync(new URL('../fixtures/rlc-series-parallel.ir.json', import.meta.url), 'utf8'),
);
const available = (command) => {
  const result = spawnSync(command, ['--version'], { encoding: 'utf8', timeout: 5000 });
  return !result.error && result.status === 0;
};
const hasSandbox = ['bwrap', 'latex', 'dvisvgm'].every(available);
const hasSpice = ['bwrap', 'ngspice'].every(available);
const hasSystemSchemdraw =
  available('python3') &&
  spawnSync('python3', ['-c', 'import schemdraw'], { encoding: 'utf8', timeout: 10_000 }).status ===
    0;
const schemdrawPath =
  ['/tmp/schemdraw-023-target', process.env.DSH_SCHEMATIC_SCHEMDRAW_PATH].find(
    (path) => typeof path === 'string' && path !== '' && existsSync(path),
  ) ?? '';

test('backend execution is opt-in and refuses by default', async () => {
  const off = createExecutionRuntime({ readConfig: () => ({}) });
  assert.equal(await off.authorizeRender(), false);
  assert.equal(await off.authorizeSimulation(), false);
  await assert.rejects(off.renderRunner({ backend: 'circuitikz', source: 'x', timeoutMs: 1000 }), {
    code: 'SANDBOX_DENIED',
  });

  const on = createExecutionRuntime({ readConfig: () => ({ allowBackendExecution: true }) });
  assert.equal(await on.authorizeRender(), true);
  assert.equal(await on.authorizeSimulation(), true);
});

test('the model tool cannot save settings or run backends', () => {
  assert.equal(HEAVY_ACTIONS.includes('save_settings'), false);
  assert.equal(HEAVY_ACTIONS.includes('render_execute'), false);
  assert.equal(HEAVY_ACTIONS.includes('simulate_execute'), false);
  assert.equal(HEAVY_ACTIONS.includes('settings'), true);
});

test('the setting validates and defaults to false', () => {
  assert.equal(normalizePluginConfig({}).allowBackendExecution, false);
  assert.equal(normalizePluginConfig({ allowBackendExecution: true }).allowBackendExecution, true);
  assert.deepEqual(validateSettingsPatch({ allowBackendExecution: true }), {
    allowBackendExecution: true,
  });
  assert.throws(() => validateSettingsPatch({ allowBackendExecution: 'yes' }), {
    code: 'INVALID_REQUEST',
  });
});

test('the setting is visible and saved through the config editor', async () => {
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
  await saveSettings(ctx, { allowBackendExecution: true });
  assert.deepEqual(calls, [{ target: entry, next: { allowBackendExecution: true } }]);
});

test('the sandbox argv is fixed and has no shell or network', () => {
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

test('an already-aborted request never starts a backend', async () => {
  const runtime = createExecutionRuntime({
    readConfig: () => ({ allowBackendExecution: true }),
  });
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    runtime.renderRunner({
      backend: 'circuitikz',
      source: 'x',
      timeoutMs: 1000,
      signal: controller.signal,
    }),
    { name: 'AbortError' },
  );
});

test(
  'a linked artifact is rejected instead of followed',
  { skip: !hasSandbox || schemdrawPath === '' },
  async () => {
    const runtime = createExecutionRuntime({
      readConfig: () => ({ allowBackendExecution: true }),
      env: { ...process.env, DSH_SCHEMATIC_SCHEMDRAW_PATH: schemdrawPath },
    });
    await assert.rejects(
      runtime.renderRunner({
        backend: 'schemdraw',
        source: "from pathlib import Path\nPath('diagram.svg').symlink_to('/etc/passwd')\n",
        timeoutMs: 10_000,
      }),
      { code: 'RENDER_OUTPUT_MISSING' },
    );
  },
);

test('the sandbox drops capabilities and exposes only loopback', { skip: !hasSandbox }, () => {
  const work = mkdtempSync(join(tmpdir(), 'dsh-cap-test-'));
  try {
    const args = buildBwrapArgs({
      workdir: work,
      command: '/bin/sh',
      args: ['-c', 'grep CapEff /proc/self/status; cat /proc/net/dev'],
    });
    const result = spawnSync('bwrap', args, {
      encoding: 'utf8',
      env: { PATH: process.env.PATH },
    });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /CapEff:\s*0+/u);
    assert.match(result.stdout, /\blo\b/u);
    assert.doesNotMatch(result.stdout, /\beth0\b/u);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test('the runner fails closed when bubblewrap is missing', async () => {
  const runtime = createExecutionRuntime({
    readConfig: () => ({ allowBackendExecution: true }),
    env: { ...process.env, DSH_SCHEMATIC_BWRAP: '/nonexistent/bwrap' },
  });
  await assert.rejects(
    runtime.renderRunner({ backend: 'circuitikz', source: 'x', timeoutMs: 1000 }),
    { code: 'RENDER_UNAVAILABLE' },
  );
});

test(
  'the runner executes the current CircuitikZ source under bubblewrap',
  { skip: !hasSandbox, timeout: 120_000 },
  async () => {
    const source = renderSchematic(ir, { backend: 'circuitikz', preset: 'default' }).source;
    const runtime = createExecutionRuntime({
      readConfig: () => ({ allowBackendExecution: true }),
    });
    const result = await runtime.renderRunner({
      backend: 'circuitikz',
      source,
      timeoutMs: 60_000,
    });
    assert.equal(result.format, 'svg');
    assert.match(result.artifact.toString('utf8'), /<svg[\s>]/u);
    assert.equal(result.artifact.length > 1000, true);
  },
);

test(
  'render_execute is gated by the setting and runs end to end',
  { skip: !hasSandbox, timeout: 120_000 },
  async () => {
    const run = async (allowBackendExecution) => {
      const readConfig = () => ({ ...DEFAULT_CONFIG, allowBackendExecution });
      const operations = createOperations({
        ctx: {},
        readConfig,
        active: new Set(),
        ...createExecutionRuntime({ readConfig }),
      });
      return operations.operate(
        { action: 'render_execute', ir, options: { backend: 'circuitikz', timeoutMs: 60_000 } },
        { agent: { id: 'test-agent' } },
      );
    };
    const disabled = await run(false);
    assert.equal(disabled.ok, false);
    assert.equal(disabled.error.code, 'SANDBOX_DENIED');
    const enabled = await run(true);
    assert.equal(enabled.ok, true, enabled.error?.message);
    assert.equal(enabled.data.source_execution, 'executed');
    assert.equal(enabled.data.format, 'svg');
    assert.equal(enabled.data.bytes > 1000, true);
  },
);

test(
  'the system Schemdraw dependency runs through render_execute',
  { skip: !hasSandbox || !hasSystemSchemdraw, timeout: 120_000 },
  async () => {
    const readConfig = () => ({ ...DEFAULT_CONFIG, allowBackendExecution: true });
    const operations = createOperations({
      ctx: {},
      readConfig,
      active: new Set(),
      ...createExecutionRuntime({ readConfig }),
    });
    const result = await operations.operate(
      { action: 'render_execute', ir, options: { backend: 'schemdraw', timeoutMs: 60_000 } },
      { agent: { id: 'test-agent' } },
    );
    assert.equal(result.ok, true, result.error?.message);
    assert.equal(result.data.format, 'svg');
    assert.equal(result.data.bytes, 5262);
    assert.equal(
      result.data.sha256,
      '0cda9561b0b153a347e73d0e2d785bd04f3d8eaff2f3584113d96db9e763565c',
    );
    assert.match(result.data.version, /schemdraw/u);
  },
);

test(
  'the simulation runner returns the fixed RLC operating point',
  { skip: !hasSpice },
  async () => {
    const prepared = prepareSimulation(ir, { analysis: 'op' });
    const runtime = createExecutionRuntime({
      readConfig: () => ({ allowBackendExecution: true }),
    });
    const result = await runtime.simulationRunner({
      analysis: prepared.analysis,
      netlist: prepared.netlist,
      netlist_sha256: prepared.reproducibility.netlist_sha256,
    });
    assert.equal(result.status, 'completed');
    const values = Object.fromEntries(
      result.signals.map((signal) => [signal.name, signal.values[0]]),
    );
    assert.deepEqual(values, { 'v(vin)': 10, 'v(vout)': 0, 'i(v1)': -0.1, 'i(l1)': 0.1 });
  },
);
