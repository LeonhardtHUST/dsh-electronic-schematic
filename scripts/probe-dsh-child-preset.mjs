#!/usr/bin/env node
/** Prove the shipped child policy mounts and that runSpawn enforces a configured preset. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, isAbsolute, join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runSpawn } from '../src/host/spawn.js';

const VERSION = '0.2.2-rc.5';
const ROUTE = { provider: 'schematic-preset-probe', model: 'canned-text' };
const SESSION = 'schematic-child-preset-probe';
const PRESET = 'schematic-sandboxed-reader';

const args = process.argv.slice(2);
assert.ok(
  args.length === 0 || (args.length === 2 && args[0] === '--installed-from' && isAbsolute(args[1])),
  'usage: probe-dsh-child-preset.mjs [--installed-from <profile>]',
);
const installedProfile = args[1];

const home = process.env.DSH_INSTALL_DIR;
assert.ok(home && isAbsolute(home), 'Set DSH_INSTALL_DIR to the locked CLI package');
const manifest = (path) => JSON.parse(readFileSync(path, 'utf8'));
const anchor = join(home, 'package.json');
assert.equal(manifest(anchor).name, '@deepseek-ai/dsh');
assert.equal(manifest(anchor).version, VERSION);
const require = createRequire(anchor);
const load = (name) => import(pathToFileURL(require.resolve(name)).href);
const { Context } = await load('@deepseek-ai/cordis');
async function runtime(name) {
  const id = `@deepseek-ai/dsh-${name}`;
  assert.equal(manifest(require.resolve(`${id}/package.json`)).version, VERSION);
  return load(id);
}

async function installedPolicy(profile) {
  const { realpathSync } = await import('node:fs');
  const root = realpathSync(profile);
  const profileRequire = createRequire(join(root, 'package.json'));
  const entry = realpathSync(
    profileRequire.resolve('dsh-electronic-schematic/policies/child-policy'),
  );
  assert.ok(
    entry.startsWith(join(root, 'node_modules') + sep),
    'policy must resolve inside the profile',
  );
  assert.equal(basename(entry), 'child-policy.js');
  return pathToFileURL(entry).href;
}

const ctx = new Context();
const fibers = [];
const services = [];
let handle;
let offAdapter;
let offPreset;
const childRequests = [];

async function mount(plugin, config = {}) {
  const fiber = ctx.plugin(plugin, config);
  fibers.push(fiber);
  await fiber.await();
}

try {
  const llm = await runtime('llm');
  for (const name of [
    'session',
    'session-projection',
    'agent',
    'system-prompt',
    'tools',
    'commands',
    'tool-executor-native',
    'llm',
    'agent-loop',
    'subagent',
  ]) {
    const plugin = await runtime(name);
    await mount(
      plugin.default ?? plugin,
      name === 'system-prompt'
        ? { includeHarnessIdentity: false, includeRuntimeContext: false }
        : {},
    );
  }
  // The subagent service requires workingDirectory and sessionProjections injects.
  await mount((await runtime('fs-local')).default ?? (await runtime('fs-local')));
  const wd = await runtime('working-directory');
  await mount(wd.default ?? wd, { defaultDirectory: process.cwd() });
  await mount(await runtime('subagent-spawn-in-process'));
  // The Loader package name carries no dsh- prefix.
  const loader = await load('@deepseek-ai/cordis-plugin-loader');
  assert.equal(
    manifest(require.resolve('@deepseek-ai/cordis-plugin-loader/package.json')).name,
    '@deepseek-ai/cordis-plugin-loader',
  );
  await mount(loader.default ?? loader);
  const registryModule = await runtime('agent-preset-registry');
  await mount(registryModule.default ?? registryModule, { default: PRESET });

  // The preset mounts the module the package actually exports to Host installs.
  const policyModule =
    installedProfile === undefined
      ? new URL('../src/policies/child-policy.js', import.meta.url).href
      : await installedPolicy(installedProfile);
  offPreset = await ctx.agentPresets.register({
    id: PRESET,
    plugins: [{ id: 'child-policy', name: policyModule }],
  });

  class LocalAdapter extends llm.LlmAdapter {
    async resolveModel(provider, model) {
      assert.deepEqual({ provider, model }, ROUTE);
      return { provider, id: model, name: model, inputModalities: ['text'] };
    }
    async *stream(options) {
      assert.notEqual(options.sessionId, SESSION);
      childRequests.push({
        tools: options.tools?.map(({ name }) => name).sort() ?? [],
        preset_bound: ctx.agentPresets.composedPreset(ctx.agents.get(options.sessionId).ctx),
      });
      const block = { type: 'text', text: 'Fixed child response.' };
      yield { type: 'block-start', index: 0, blockType: 'text' };
      yield { type: 'text-delta', index: 0, text: block.text };
      yield { type: 'block-end', index: 0, block };
      yield { type: 'finish', reason: { kind: 'stop' } };
    }
  }
  offAdapter = ctx.llm.registerAdapter([ROUTE.provider], new LocalAdapter());
  for (const name of ['attachments', 'sessionController']) services.push(ctx.provide(name, {}));
  handle = await ctx.agents.create({ sessionId: SESSION, agentOptions: ROUTE });
  const { agent } = handle;

  const sandboxed = await runSpawn(ctx, {
    agent,
    signal: AbortSignal.timeout(60_000),
    prompt: [{ type: 'text', text: 'SYNTHETIC-PRESET-JOB' }],
    route: ROUTE,
    parent: ROUTE,
    presetId: PRESET,
    label: 'schematic-reader',
  });
  assert.equal(sandboxed.result.stopReason, 'completed');
  assert.equal(childRequests.length, 1);
  assert.deepEqual(childRequests[0].tools, []);
  assert.equal(childRequests[0].preset_bound, PRESET);

  const before = childRequests.length;
  await assert.rejects(
    runSpawn(ctx, {
      agent,
      signal: AbortSignal.timeout(60_000),
      prompt: [{ type: 'text', text: 'SYNTHETIC-DENIED-JOB' }],
      route: ROUTE,
      parent: ROUTE,
      presetId: 'schematic-missing-preset',
      label: 'schematic-reader',
    }),
    { code: 'SPAWN_PRESET_UNAVAILABLE' },
  );
  assert.equal(childRequests.length, before, 'the refused job must not reach the adapter');

  console.log(
    JSON.stringify(
      {
        dsh: VERSION,
        scope: 'actual-agent-loop-in-process-spawn-local-fake-adapter',
        preset: PRESET,
        policy_module:
          installedProfile === undefined
            ? 'src/policies/child-policy.js'
            : 'installed-profile:dsh-electronic-schematic/policies/child-policy',
        child_tool_declarations: childRequests[0].tools,
        child_preset_bound: childRequests[0].preset_bound,
        unregistered_preset: 'SPAWN_PRESET_UNAVAILABLE-no-adapter-dispatch',
        adapter_calls: childRequests.length,
      },
      null,
      2,
    ),
  );
} finally {
  await handle?.dispose();
  offAdapter?.();
  await offPreset?.();
  for (const fiber of fibers.reverse()) await fiber.dispose();
  for (const off of services.reverse()) off();
}
