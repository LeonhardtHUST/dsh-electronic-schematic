#!/usr/bin/env node
/** T17 supplement: locked Loader and command runtime, memory-only synthetic Reader. */
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readSpec } from '../src/core/data.js';
import { loadConfigSchema } from '../src/host/config-schema.js';
import { apply } from '../src/host/plugin.js';

const VERSION = '0.2.2-rc.5';
const PROVIDER = 'schematic-config-probe';
const MODEL = 'synthetic-vision';
const parent = Object.freeze({ provider: PROVIDER, model: MODEL, reasoningEffort: 'high' });
const bytes =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jFysAAAAASUVORK5CYII=';
const upload = { type: 'image', mediaType: 'image/png', data: bytes };
const reference = Object.freeze({
  attachmentId: 'fixture-memory-image',
  mediaType: upload.mediaType,
  bytes: Buffer.from(bytes, 'base64').length,
  width: 1,
  height: 1,
});
const fixture = JSON.parse(readSpec('examples/rc-verified.ir.json'));
fixture.read_status = 'provisional';
const completion = () => ({
  stopReason: 'completed',
  output: [{ type: 'text', text: JSON.stringify(fixture) }],
});
const CONFIG_A = { readerMode: 'follow_main_session', maxImages: 2 };
const CONFIG_B = {
  readerMode: 'dsh_catalog',
  readerCatalogProvider: PROVIDER,
  readerCatalogModel: MODEL,
  readerThinking: 'explicit',
  readerEffort: 'low',
  maxImages: 1,
};

const anchor = process.env.DSH_INSTALL_DIR;
const args = process.argv.slice(2);
assert.ok(args.length === 0 || (args.length === 1 && args[0] === '--scratch-profile'));
const scratchProfile = args.length === 1;
assert.ok(anchor && isAbsolute(anchor));
const manifest = (path) => JSON.parse(readFileSync(path, 'utf8'));
const packagePath = join(anchor, 'package.json');
assert.equal(manifest(packagePath).name, '@deepseek-ai/dsh');
assert.equal(manifest(packagePath).version, VERSION);
const require = createRequire(packagePath);
const load = (name) => import(pathToFileURL(require.resolve(name)).href);
for (const name of [
  'commands',
  'attachment',
  ...(scratchProfile ? ['app-boot', 'config-editor'] : []),
])
  assert.equal(manifest(require.resolve(`@deepseek-ai/dsh-${name}/package.json`)).version, VERSION);
assert.equal(
  manifest(require.resolve('@deepseek-ai/cordis-plugin-loader/package.json')).version,
  '1.1.0',
);
const { Context } = await load('@deepseek-ai/cordis');
const { default: Loader } = await load('@deepseek-ai/cordis-plugin-loader');
const { CommandRuntime } = await load('@deepseek-ai/dsh-commands');
const { AttachmentStore } = await load('@deepseek-ai/dsh-attachment');
const ctx = new Context();
const releases = [];
const fibers = [];
async function mount(plugin) {
  const fiber = ctx.plugin(plugin);
  fibers.push(fiber);
  await fiber.await();
}
const initialStart = Promise.withResolvers();
const resultA = Promise.withResolvers();
const calls = [];
const events = [];
const pending = [];
let id;
let profile;
let boot;
let fixtureDirectory;
const ENTRY = 'schematic-fixture';
const syntheticRoot = realpathSync(tmpdir());
class MemoryImages extends AttachmentStore {
  imageLimits = { mediaTypes: ['image/png'], maxImagesPerMessage: 4, maxMessageImageBytes: 1024 };
  async validateImage({ data }) {
    assert.equal(Buffer.from(data).toString('base64'), bytes);
  }
  async saveImage() {
    return reference;
  }
  async readImage() {
    assert.fail('The probe must not load persistent attachments.');
  }
}
try {
  await mount(Loader);
  await mount(CommandRuntime);
  await mount(MemoryImages);
  releases.push(
    ctx.provide('sessionController', {
      modelCatalog: async () => ({
        default: parent,
        groups: [
          { id: PROVIDER, models: [{ id: MODEL, reasoning: { efforts: ['high', 'low'] } }] },
        ],
        failures: [],
      }),
    }),
  );
  releases.push(
    ctx.provide('llm', { resolveModelInfo: async () => ({ inputModalities: ['text', 'image'] }) }),
  );
  releases.push(ctx.provide('tools', {}), ctx.provide('systemPrompt', {}));
  releases.push(
    ctx.provide('subagents', {
      getProvider: (name) =>
        name === 'spawn' ? { capabilities: { agentOptions: true, depthLimit: true } } : undefined,
      async startActivation(spec) {
        calls.push({
          effort: spec.agentOptions?.reasoningEffort ?? parent.reasoningEffort,
          attached: spec.prompt.filter(({ type }) => type === 'image').length,
        });
        if (calls.length === 1) {
          initialStart.resolve();
          return { result: resultA.promise };
        }
        return { result: Promise.resolve(completion()) };
      },
    }),
  );
  const Config = await loadConfigSchema();
  assert.ok(Config);
  const loader = ctx.loader;
  let mounts = 0;
  loader.builtins[ENTRY] = {
    name: 'schematic-fixture',
    inject: [
      'commands',
      'tools',
      'systemPrompt',
      'attachments',
      'sessionController',
      'llm',
      'subagents',
    ],
    apply(context, config) {
      mounts++;
      apply(context, config);
    },
    Config,
  };
  async function bootScratch() {
    const entry = await boot.mountRootInclude(
      ctx,
      join(profile.dir, 'boot.json'),
      boot.readProfilePatches('dsh', profile),
    );
    assert.equal(entry?.id, 'include');
    id = entry.id;
    await loader.await();
  }
  async function removeEntry() {
    if (id === undefined) return;
    const fiber = loader.resolve(id)?.fiber;
    loader.remove(id);
    id = undefined;
    await fiber?.await();
  }
  if (scratchProfile) {
    boot = await load('@deepseek-ai/dsh-app-boot');
    fixtureDirectory = mkdtempSync(join(syntheticRoot, 'schematic-t17-'));
    const dir = join(fixtureDirectory, 'profile');
    const home = join(fixtureDirectory, 'home');
    mkdirSync(home);
    boot.initProfile(dir, []);
    profile = Object.freeze({
      name: 'synthetic-t17',
      dir,
      home,
      cwd: fixtureDirectory,
      patchPath: join(dir, boot.PROFILE_PATCH_FILENAME),
      installAnchor: packagePath,
      startedBundles: [],
      overlays: [],
      telemetryDisabledEnv: '1',
    });
    writeFileSync(join(dir, 'boot.json'), '[]\n', { flag: 'wx' });
    // Fixture seed only: after startup the ConfigEditor is the sole patch writer.
    writeFileSync(
      profile.patchPath,
      JSON.stringify([{ insert: [{ id: ENTRY, name: `cordis:${ENTRY}`, config: CONFIG_A }] }]),
    );
    releases.push(ctx.provide('profileContext', profile));
    await mount((await load('@deepseek-ai/dsh-config-editor')).default);
    await bootScratch();
    assert.equal(ctx.configEditor.entries().length, 1);
  } else {
    id = await loader.create({ name: `cordis:${ENTRY}`, config: CONFIG_A });
    await loader.await();
    assert.equal(ctx.get('configEditor'), undefined);
    assert.equal(ctx.get('profileContext'), undefined);
  }
  assert.equal(mounts, 1);
  const agent = {
    id: 'fixture-agent',
    ctx,
    model: { current: () => parent },
    session: { append: (type, data) => events.push({ type, data }), snapshotEvents: () => [] },
  };
  async function command(request, images = []) {
    const call = ctx.commands.execute(
      agent,
      `/schematic ${JSON.stringify(request)}`,
      images,
      AbortSignal.timeout(10_000),
    );
    pending.push(call);
    const output = await call;
    assert.ok(output);
    assert.equal(output.result.kind, 'success');
    return JSON.parse(output.result.text);
  }
  const settingsA = await command({ action: 'settings' });
  assert.equal(settingsA.data.config.maxImages, 2);
  const first = command({ action: 'reader' }, [upload, upload]);
  await Promise.race([
    initialStart.promise,
    first.then((result) => assert.fail(`First dispatch did not hold: ${result.error?.code}`)),
  ]);
  async function changeConfig(settings) {
    if (scratchProfile) {
      const response = await command({ action: 'save_settings', options: { settings } });
      assert.equal(response.ok, true, response.error?.message);
      assert.equal(response.data.saved, true);
      assert.equal(response.data.persistence, 'profile');
    } else {
      await loader.update(id, { config: settings });
    }
    await loader.await();
  }
  if (scratchProfile) {
    const before = readFileSync(profile.patchPath);
    const invalid = await command({
      action: 'save_settings',
      options: { settings: { maxImages: 99 } },
    });
    assert.equal(invalid.ok, false);
    assert.equal(invalid.error.code, 'INVALID_REQUEST');
    assert.deepEqual(readFileSync(profile.patchPath), before);
    assert.equal(mounts, 1);
  }
  await changeConfig(CONFIG_B);
  assert.equal(mounts, 2, 'Expected the installed Loader to reapply ordinary settings');
  const settingsB = await command({ action: 'settings' });
  assert.equal(settingsB.data.config.maxImages, 1);
  assert.equal(settingsB.data.config.readerEffort, 'low');
  assert.equal(settingsB.data.config.readerMode, 'dsh_catalog');
  const denied = await command({ action: 'reader' }, [upload, upload]);
  assert.equal(denied.ok, false);
  assert.equal(denied.error.code, 'INVALID_REQUEST');
  assert.equal(calls.length, 1);
  const second = await command({ action: 'reader' }, [upload]);
  assert.equal(second.ok, true, second.error?.message);
  assert.equal(second.data.job.route.reasoning_effort, 'low');
  assert.equal(second.data.ir.provenance.reader.selection_source, 'dsh_catalog');
  resultA.resolve(completion());
  const original = await first;
  assert.equal(original.ok, true, original.error?.message);
  assert.equal(original.data.job.route.reasoning_effort, 'high');
  assert.equal(original.data.ir.provenance.reader.selection_source, 'main_session');
  assert.notEqual(original.data.job.configHash, second.data.job.configHash);
  assert.deepEqual(calls, [
    { effort: 'high', attached: 2 },
    { effort: 'low', attached: 1 },
  ]);
  await changeConfig({ ...CONFIG_B, enabled: false });
  assert.equal(mounts, 3);
  const disabled = await command({ action: 'reader' }, [upload]);
  assert.equal(disabled.ok, false);
  assert.equal(disabled.error.code, 'SCHEMATIC_DISABLED');
  assert.equal(calls.length, 2);
  if (scratchProfile) {
    const persisted = boot.readProfilePatches('dsh', profile);
    const row = persisted.findLast((patch) => patch.id === ENTRY);
    assert.equal(row?.config.readerEffort, 'low');
    assert.equal(row?.config.enabled, false);
    assert.equal(row?.config.maxImages, 1);
    await removeEntry();
    await bootScratch();
    assert.equal(mounts, 4);
    const reopened = await command({ action: 'settings' });
    assert.equal(reopened.data.config.enabled, false);
    assert.equal(reopened.data.config.readerEffort, 'low');
    assert.equal(reopened.data.config.maxImages, 1);
  }
  const begin = events
    .filter(({ type }) => type === 'command/run')
    .map(({ data }) => data.commandId);
  const end = events
    .filter(({ type }) => type === 'command/done')
    .map(({ data }) => data.commandId);
  assert.equal(begin.length, scratchProfile ? 10 : 6);
  assert.deepEqual([...begin].sort(), [...end].sort());
  assert.equal(begin[1], end[scratchProfile ? 6 : 4], 'First Reader finishes after all B commands');
  console.log(
    JSON.stringify(
      {
        dsh: VERSION,
        scope: scratchProfile
          ? 'actual-config-editor-scratch-profile-synthetic-child'
          : 'actual-loader-remount-and-commands-synthetic-child-memory-only',
        ...(scratchProfile
          ? { saved_and_reloaded: true, invalid_save: 'no_patch_change_or_remount' }
          : {}),
        remounted: true,
        independent_config_digests: true,
        command_pairs: begin.length,
        disabled: 'new_reader_refused_before_spawn',
        a: { source: 'main_session', effort: 'high', images: 2, completed_last: true },
        b: { source: 'dsh_catalog', effort: 'low', images: 1, two_images: 'refused_before_spawn' },
      },
      null,
      2,
    ),
  );
} finally {
  resultA.resolve(completion());
  await Promise.allSettled(pending);
  if (id !== undefined) {
    const fiber = ctx.loader.resolve(id)?.fiber;
    ctx.loader.remove(id);
    await fiber?.await();
  }
  for (const release of releases.reverse()) release();
  for (const fiber of fibers.reverse()) await fiber.dispose();
  if (fixtureDirectory !== undefined) {
    const owned = realpathSync(fixtureDirectory);
    assert.equal(owned, fixtureDirectory);
    assert.equal(dirname(owned), syntheticRoot);
    assert.match(basename(owned), /^schematic-t17-[A-Za-z0-9]+$/);
    rmSync(owned, { recursive: true });
  }
}
