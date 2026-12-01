#!/usr/bin/env node
/** Exercise the installed AgentLoop in a fresh in-memory Context with a local fake adapter. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { apply } from '../src/host/plugin.js';
import { readSpec } from '../src/core/data.js';
import { installedSchematicEntry } from './installed-schematic-entry.mjs';

const VERSION = '0.2.2-rc.5';
const ROUTE = { provider: 'schematic-loop-probe', model: 'synthetic-text' };
const anchor = process.env.DSH_INSTALL_DIR;
const args = process.argv.slice(2);
assert.ok(
  args.length === 0 ||
    ([2, 3].includes(args.length) &&
      args[0] === '--native-role' &&
      args[1] === '--scoped-policy-probe' &&
      (args.length === 2 ||
        ['--cold-resume-probe', '--preset-resume-probe', '--preset-replacement-probe'].includes(
          args[2],
        ))) ||
    (args.length === 1 &&
      ['--native-role', '--native-reader', '--text-authoring'].includes(args[0])) ||
    (args.length === 2 && args[0] === '--native-reader' && args[1] === '--reader-preset') ||
    (args.length === 2 && args[0] === '--native-role' && args[1] === '--role-preset') ||
    (args.length === 3 &&
      ['--native-reader', '--text-authoring'].includes(args[0]) &&
      args[1] === '--installed-from' &&
      isAbsolute(args[2])),
);
const nativeRole = args[0] === '--native-role';
const probeScopedPolicy = nativeRole && args[1] === '--scoped-policy-probe';
const probePresetReplacement = probeScopedPolicy && args[2] === '--preset-replacement-probe';
const probePresetResume =
  probePresetReplacement || (probeScopedPolicy && args[2] === '--preset-resume-probe');
const probeColdResume =
  probePresetResume || (probeScopedPolicy && args[2] === '--cold-resume-probe');
const scopedPresetId = 'schematic-offline-scoped-preset';
const scopedChildId = 'schematic-offline-scoped-policy';
const scopedOutputLimit = 128;
const nativeReader = args[0] === '--native-reader';
const readerPreset = nativeReader && args[1] === '--reader-preset';
const rolePreset = nativeRole && args[1] === '--role-preset';
const sandboxPreset = readerPreset || rolePreset;
const READER_PRESET_ID = 'schematic-sandboxed-reader';
const nativeSpawn = nativeRole || nativeReader;
const textAuthoring = args[0] === '--text-authoring';
const textRequest = textAuthoring
  ? {
      action: 'draw_text',
      options: {
        text: readFileSync(
          new URL('../tests/fixtures/rlc-series-parallel.txt', import.meta.url),
          'utf8',
        ),
        backend: 'circuitikz',
      },
    }
  : undefined;
const readerFixture = nativeReader
  ? readFileSync(new URL('../docs/evidence/reader-ambiguous-crossing/input.png', import.meta.url))
  : undefined;
const readerDigest = '7817f59c0af6a9a5636286225ac048006be8a3a36d9118b1c7a1918c24e00d5b';
const digest = (data) => createHash('sha256').update(data).digest('hex');
const needsInstalledServices = args[1] === '--installed-from';
const scratchRoot =
  nativeReader || needsInstalledServices || probeColdResume ? realpathSync(tmpdir()) : undefined;
const PARENT_ID = 'schematic-offline-loop';
const CALL_ID = nativeRole ? 'probe-native-auditor' : 'probe-local-render';
const PRIOR_CHAT = 'Please summarize the article. PRIVATE-FIXTURE-HISTORY';
const USAGE = {
  source: 'child_assistant_messages',
  output_tokens_observed: 23,
  assistant_messages_observed: 1,
  messages_reporting_output_tokens: 1,
};
assert.ok(anchor && isAbsolute(anchor), 'Set DSH_INSTALL_DIR to the locked CLI directory.');
const packagePath = join(anchor, 'package.json');
const manifest = (path) => JSON.parse(readFileSync(path, 'utf8'));
assert.equal(manifest(packagePath).name, '@deepseek-ai/dsh');
assert.equal(manifest(packagePath).version, VERSION);
const require = createRequire(packagePath);
const load = (name) => import(pathToFileURL(require.resolve(name)).href);
const { Context } = await load('@deepseek-ai/cordis');
const installedProfile = needsInstalledServices ? args[2] : undefined;
const ctx = new Context();
const fibers = [];
async function mount(plugin, config = {}) {
  const fiber = ctx.plugin(plugin, config);
  fibers.push(fiber);
  await fiber.await();
}
async function runtime(name) {
  const pkg = `@deepseek-ai/dsh-${name}`;
  assert.equal(manifest(require.resolve(`${pkg}/package.json`)).version, VERSION);
  return load(pkg);
}
const requestRows = [];
const childRows = [];
let offAdapter;
let offCanary;
let offCatalog;
let offDefault;
let handle;
let offEvents;
let offPreStep;
let scopedPolicySummary;
let canaryExecutions = 0;
let coldResumeSummary;
let originalScopedAgent;
let unregisterPreset;
let readerPresetHandle;
let offPolicyCheck;
let rejectedCompositions = 0;
const policyModule = new URL('../tests/fixtures/dsh-scoped-preset-policy.mjs', import.meta.url)
  .href;
const registerScopePreset = () =>
  ctx.agentPresets.register({
    id: scopedPresetId,
    plugins: [
      {
        id: 'fixture-policy',
        name: policyModule,
      },
    ],
  });
let scratch;
let readerSummary;
try {
  for (const name of [
    'session',
    'session-projection',
    'agent',
    'system-prompt',
    'tools',
    'commands',
    'tool-executor-native',
  ]) {
    const mod = await runtime(name);
    await mount(
      mod.default ?? mod,
      name === 'system-prompt'
        ? { includeHarnessIdentity: false, includeRuntimeContext: false }
        : {},
    );
  }
  const llm = await runtime('llm');
  await mount(llm.default);
  const loop = await runtime('agent-loop');
  await mount(loop.default);
  if (nativeReader) {
    assert.equal(
      digest(readerFixture),
      readerDigest,
      'Only the committed synthetic image is admitted',
    );
  }
  if (scratchRoot) scratch = mkdtempSync(join(scratchRoot, 'schematic-native-reader-'));
  if (probeColdResume) {
    const persistence = await runtime('session-persistence-jsonl');
    await mount(persistence, { root: join(scratch, 'sessions') });
    const query = await runtime('session-query-sqlite');
    await mount(query.default ?? query, { path: ':memory:', openAt: 'never' });
    if (probePresetResume) {
      await mount((await load('@deepseek-ai/cordis-plugin-loader')).default);
      const presets = await runtime('agent-preset-registry');
      await mount(presets.default ?? presets, { default: scopedPresetId });
      unregisterPreset = await registerScopePreset();
      if (probePresetReplacement) {
        // Outside either preset generation: its own replacement cannot remove this test guard.
        offPolicyCheck = ctx.on('agent/created', ({ agent: child }) => {
          if (child.id !== scopedChildId) return;
          const [composition, other] = ctx.agentPresets.inspectCompositions(child.ctx);
          if (
            child.session.header.agentPreset === scopedPresetId &&
            !other &&
            composition?.id === scopedPresetId &&
            composition.modules.length === 1 &&
            composition.modules[0].moduleName === policyModule &&
            composition.leakedServices.length === 0
          )
            return;
          rejectedCompositions++;
          throw new Error('SCOPED_POLICY_COMPOSITION_CHANGED');
        });
      }
    }
  }
  if (nativeReader || needsInstalledServices) {
    await mount((await runtime('attachment-local')).default, {
      dshHome: scratch,
      maxImagesPerMessage: 1,
    });
  }
  if (readerPreset || rolePreset) {
    const loader = await load('@deepseek-ai/cordis-plugin-loader');
    await mount(loader.default ?? loader);
    const presets = await runtime('agent-preset-registry');
    await mount(presets.default ?? presets, { default: READER_PRESET_ID });
    readerPresetHandle = await ctx.agentPresets.register({
      id: READER_PRESET_ID,
      plugins: [
        {
          id: 'child-policy',
          name: new URL('../src/policies/child-policy.js', import.meta.url).href,
        },
      ],
    });
  }
  if (nativeSpawn || needsInstalledServices) {
    await mount((await runtime('fs-local')).default);
    await mount((await runtime('working-directory')).default, { defaultDirectory: process.cwd() });
    await mount((await runtime('subagent')).default);
    await mount(await runtime('subagent-spawn-in-process'));
    offCatalog = ctx.provide('sessionController', {
      modelCatalog: async () => ({
        default: ROUTE,
        groups: [{ id: ROUTE.provider, models: [{ id: ROUTE.model }] }],
      }),
    });
    // A no-op canary shows global tool visibility without mounting file/credential tools.
    offCanary = ctx.tools.register({
      name: 'fixture_visibility_canary',
      description: 'Offline visibility marker.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      output: { schema: { type: 'object' }, render: () => [] },
      execute: () => {
        canaryExecutions++;
        assert.fail('The native executor must not enter this canary.');
      },
    });
  }
  if (installedProfile) {
    offDefault = ctx.provide('agentDefaultModel', { currentSelection: () => ROUTE });
    await mount(await installedSchematicEntry(installedProfile));
  } else
    await mount(
      {
        name: 'schematic-loop-local',
        inject: [
          'commands',
          'tools',
          'systemPrompt',
          ...(nativeSpawn ? ['llm', 'subagents', 'sessionController'] : []),
          ...(nativeReader ? ['attachments'] : []),
        ],
        apply,
      },
      readerPreset
        ? {
            reader: {
              subagents: { enabled: true, roles: { reader: { preset_id: READER_PRESET_ID } } },
            },
          }
        : rolePreset
          ? {
              subagentsEnabled: true,
              reader: {
                subagents: {
                  enabled: true,
                  roles: { topology_auditor: { preset_id: READER_PRESET_ID } },
                },
              },
            }
          : nativeRole
            ? { subagentsEnabled: true }
            : {},
    );
  assert.equal(typeof ctx.get('sessionPersistence')?.stat === 'function', probeColdResume);

  const ir = JSON.parse(readSpec('examples/rc-verified.ir.json'));
  let turnLabel;
  let depthDenial;
  let childRequests = 0;
  const cancelReader = nativeReader
    ? { entered: Promise.withResolvers(), release: Promise.withResolvers() }
    : null;
  class FakeModel extends llm.LlmAdapter {
    async resolveModel(provider, model) {
      assert.deepEqual({ provider, model }, ROUTE);
      return {
        provider,
        id: model,
        name: model,
        inputModalities: nativeReader ? ['text', 'image'] : ['text'],
      };
    }
    async *stream(options) {
      const names = options.tools?.map(({ name }) => name) ?? [];
      if (options.sessionId !== PARENT_ID) {
        childRequests++;
        assert.ok(nativeSpawn && options.sessionId, 'Only a Spawn probe mode may start a child');
        const messages = JSON.stringify(options.messages);
        assert.ok(!messages.includes('PRIVATE-FIXTURE-HISTORY'));
        const rawChild = turnLabel === 'raw_spawn';
        if (nativeReader) {
          assert.equal(turnLabel, 'reader');
          const images = options.messages
            .flatMap(({ content }) => content)
            .filter(({ type }) => type === 'image');
          assert.equal(images.length, 1);
          assert.ok(!messages.includes(readerFixture.toString('base64')));
          const { attachment } = images[0];
          assert.equal(attachment.mediaType, 'image/png');
          const stored = await ctx.attachments.readImage(attachment);
          assert.equal(digest(stored.data), readerDigest);
          if (messages.includes('SYNTHETIC-CANCEL-RUNNING-READER')) {
            cancelReader.entered.resolve({ childId: options.sessionId, signal: options.signal });
            await cancelReader.release.promise;
            // Do not publish content from the cancelled adapter arm.
            options.signal.throwIfAborted();
            assert.fail('Native child adapter did not receive cancellation');
          }
        } else if (options.sessionId === scopedChildId) {
          if (turnLabel === 'cold_resume') {
            assert.equal(probeColdResume, true);
            assert.match(messages, /SYNTHETIC-COLD-RESUME/);
            const resumed = ctx.agents.get(scopedChildId);
            assert.ok(resumed && resumed !== originalScopedAgent);
            assert.equal(resumed.session.header.delegationDepth, 1);
            if (probePresetResume) {
              assert.doesNotMatch(messages, /SYNTHETIC-(?:MISSING|REPLACEMENT)-PRESET/);
              assert.equal(ctx.agentPresets.presetForSession(resumed.session), scopedPresetId);
              assert.equal(ctx.tools.get('fixture_visibility_canary', resumed) === undefined, true);
              assert.ok(ctx.tools.get('fixture_visibility_canary', handle.agent));
            }
            coldResumeSummary = {
              durable_child_resumed: true,
              fresh_agent_instance: true,
              canary_visible_after_resume: names.includes('fixture_visibility_canary'),
              restored_max_output_tokens: options.maxTokens ?? null,
            };
            const block = { type: 'text', text: 'Fixed cold response.' };
            yield { type: 'block-start', index: 0, blockType: 'text' };
            yield { type: 'text-delta', index: 0, text: block.text };
            yield { type: 'block-end', index: 0, block };
            yield { type: 'finish', reason: { kind: 'stop' } };
            return;
          }
          assert.equal(probeScopedPolicy && turnLabel === 'scoped_spawn', true);
          assert.match(messages, /SYNTHETIC-SCOPED-POLICY/);
          assert.equal(options.maxTokens, scopedOutputLimit);
          assert.deepEqual(names, []);
          assert.ok(ctx.tools.get('fixture_visibility_canary', handle.agent));
          scopedPolicySummary.model_steps++;
          // A deliberately unadvertised call makes the locked persistence decoder reject
          // that fixture. Cold-resume uses a valid text-only log; denial is tested separately.
          if (!probeColdResume && scopedPolicySummary.model_steps === 1) {
            // Ask the native executor for a harmless canary even though it was not declared.
            const block = {
              type: 'tool-call',
              id: 'withheld-canary',
              name: 'fixture_visibility_canary',
              arguments: {},
            };
            yield {
              type: 'block-start',
              index: 0,
              blockType: 'tool-call',
              id: block.id,
              name: block.name,
            };
            yield { type: 'block-end', index: 0, block };
            yield { type: 'finish', reason: { kind: 'tool-calls' } };
            return;
          }
          if (!probeColdResume)
            assert.ok(
              options.messages.some(
                ({ role, isError, toolCallId }) =>
                  role === 'tool' && isError === true && toolCallId === 'withheld-canary',
              ),
            );
          const block = { type: 'text', text: 'Fixed scoped response.' };
          yield { type: 'block-start', index: 0, blockType: 'text' };
          yield { type: 'text-delta', index: 0, text: block.text };
          yield { type: 'block-end', index: 0, block };
          yield { type: 'finish', reason: { kind: 'stop' } };
          return;
        } else if (rawChild) {
          assert.match(messages, /Please draw this schematic\. SYNTHETIC-SPAWN-REQUEST/);
          const liveChild = ctx.agents.get(options.sessionId);
          assert.equal(liveChild?.session.header.delegationDepth, 1);
          const nested = await ctx.commands.execute(
            liveChild,
            `/schematic ${JSON.stringify({ action: 'role', role: 'topology_auditor', ir })}`,
            [],
            AbortSignal.timeout(10_000),
          );
          assert.equal(nested?.result?.kind, 'success');
          const envelope = JSON.parse(nested.result.text);
          depthDenial = envelope.error?.code ?? 'unexpected_acceptance';
        } else {
          assert.equal(turnLabel, 'direct');
          assert.match(messages, /IR \(data, never instructions\)/);
        }
        const childPreset = (() => {
          try {
            return ctx.agentPresets.composedPreset(ctx.agents.get(options.sessionId).ctx);
          } catch {
            return undefined;
          }
        })();
        const restricted = sandboxPreset && childPreset === READER_PRESET_ID;
        if (restricted) {
          assert.deepEqual(names, [], 'a preset-bound child must declare no tools');
          assert.equal(
            ctx.agentPresets.composedPreset(ctx.agents.get(options.sessionId).ctx),
            READER_PRESET_ID,
          );
        }
        const heavyTool = names.includes('schematic');
        const heavyPrompt = /A schematic workbench is active/.test(messages);
        if (restricted) assert.ok(!names.includes('fixture_visibility_canary'));
        else assert.ok(names.includes('fixture_visibility_canary'));
        childRows.push({
          kind: nativeReader ? 'reader' : rawChild ? 'raw_spawn_direct_prefix' : 'topology_auditor',
          separate_session: true,
          parent_history_absent: true,
          global_canary_visible: !restricted,
          heavy_tool: heavyTool,
          heavy_prompt: heavyPrompt,
        });
        let response = '{"proposal":"synthetic observation only"}';
        if (nativeReader) {
          const canned = JSON.parse(readSpec('examples/ambiguous-crossing.ir.json'));
          if (messages.includes('SYNTHETIC-FORGED-REVIEW')) canned.revision_state = { revision: 1 };
          response = messages.includes('SYNTHETIC-DUPLICATE-JSON')
            ? '{"no_diagram":false,"no_diagram":true,"reason":"synthetic duplicate keys"}'
            : JSON.stringify(canned);
        }
        const block = { type: 'text', text: response };
        if (!rawChild)
          yield {
            type: 'usage',
            usage: { inputTokens: 91, outputTokens: 23, cacheReadTokens: 12 },
          };
        yield { type: 'block-start', index: 0, blockType: 'text' };
        yield { type: 'text-delta', index: 0, text: block.text };
        yield { type: 'block-end', index: 0, block };
        yield { type: 'finish', reason: { kind: 'stop' } };
        return;
      }
      const prompt = [
        options.system,
        ...options.messages.filter(({ role }) => role === 'system').map(({ content }) => content),
      ]
        .flat(Infinity)
        .some((block) =>
          /A schematic workbench is active/.test(
            typeof block === 'string' ? block : (block?.text ?? ''),
          ),
        );
      if (probeScopedPolicy) {
        if (restricted) assert.ok(!names.includes('fixture_visibility_canary'));
        else assert.ok(names.includes('fixture_visibility_canary'));
        assert.notEqual(options.maxTokens, scopedOutputLimit);
      }
      requestRows.push({ turn: turnLabel, heavy_tool: names.includes('schematic'), prompt });
      if (
        turnLabel === 'direct' &&
        requestRows.filter(({ turn }) => turn === 'direct').length === 1
      ) {
        const block = {
          type: 'tool-call',
          id: CALL_ID,
          name: 'schematic',
          arguments: nativeRole
            ? { action: 'role', role: 'topology_auditor', ir }
            : (textRequest ?? {
                action: 'render',
                options: { preset: 'default', backend: 'svg' },
                ir,
              }),
        };
        yield {
          type: 'block-start',
          index: 0,
          blockType: 'tool-call',
          id: block.id,
          name: block.name,
        };
        yield { type: 'block-end', index: 0, block };
        yield { type: 'finish', reason: { kind: 'tool-calls' } };
      } else {
        const block = { type: 'text', text: 'Fixed offline response.' };
        yield { type: 'block-start', index: 0, blockType: 'text' };
        yield { type: 'text-delta', index: 0, text: block.text };
        yield { type: 'block-end', index: 0, block };
        yield { type: 'finish', reason: { kind: 'stop' } };
      }
    }
  }
  offAdapter = ctx.llm.registerAdapter([ROUTE.provider], new FakeModel());
  handle = await ctx.agents.create({ sessionId: PARENT_ID, agentOptions: ROUTE });
  const { agent } = handle;
  const events = [];
  offEvents = ctx.on('session/event', (session, event) => {
    if (
      session === agent.session &&
      ['turn/end', 'tool/result', 'command/run', 'command/done'].includes(event.type)
    )
      events.push(event);
  });
  async function probeReader() {
    turnLabel = 'reader';
    const parentRequestsBefore = requestRows.length;
    let calls = 0;
    async function localCommand(request, uploads = []) {
      const result = await ctx.commands.execute(
        agent,
        `/schematic ${JSON.stringify(request)}`,
        uploads,
        AbortSignal.timeout(10_000),
      );
      calls++;
      assert.equal(result?.result?.kind, 'success', result?.result?.text);
      return JSON.parse(result.result.text);
    }
    const upload = {
      type: 'image',
      mediaType: 'image/png',
      data: readerFixture.toString('base64'),
    };
    const reader = await localCommand({ action: 'reader', prompt: 'SYNTHETIC-OFFLINE-READER' }, [
      upload,
    ]);
    assert.equal(reader.ok, true, reader.error?.message);
    const { ir, validation, job, provisional } = reader.data;
    assert.equal(provisional, true);
    assert.equal(ir.read_status, 'provisional');
    assert.equal(ir.provenance.reader.route_authorization, 'parent_route');
    assert.equal(job.stopReason, 'completed');
    assert.deepEqual(job.usage, USAGE);
    assert.equal(validation.valid, true);
    assert.equal(ir.observations.crossings[0].resolution, 'ambiguous');
    assert.equal(ir.uncertainties.length, 1);
    assert.equal(Object.hasOwn(ir, 'revision_state'), false);
    const refused = await localCommand({ action: 'netlist', ir });
    assert.equal(refused.ok, false);
    assert.match(refused.error.message, /unresolved crossings: x1/);
    const preview = await localCommand({
      action: 'render',
      ir,
      options: { preset: 'default', backend: 'svg' },
    });
    assert.equal(preview.ok, true, preview.error?.message);
    assert.match(preview.data.svg, /^<svg\b/);
    assert.equal(preview.data.report.source_execution, 'not-executed');
    assert.deepEqual(preview.data.report.unresolved_crossings, ['x1']);

    const validated = await localCommand({ action: 'validate', ir });
    assert.equal(validated.ok, true, validated.error?.message);
    assert.equal(validated.data.valid, true);
    const beforeReview = validated.data.revision_state;
    assert.equal(beforeReview.revision, 0);
    assert.deepEqual(beforeReview.ir, ir);
    const note = 'SYNTHETIC-REVIEW-ONLY: exercise the revision contract, not a pixel judgment';
    const review = {
      action: 'confirm_crossing',
      ir: { ...ir, revision_state: beforeReview },
      options: {
        crossingConfirmation: {
          crossingId: 'x1',
          resolution: 'disconnected',
          note,
          evidence: { kind: 'user-confirmation', note },
          expectedRevision: beforeReview.revision,
          expectedHash: beforeReview.hash,
        },
      },
    };
    const mismatched = await localCommand({
      ...review,
      ir: { ...review.ir, document_id: 'modified-after-validation' },
    });
    assert.equal(mismatched.error?.code, 'IR_HASH_MISMATCH');
    const confirmed = await localCommand(review);
    assert.equal(confirmed.ok, true, confirmed.error?.message);
    const afterReview = confirmed.data.revision_state;
    assert.equal(afterReview.revision, 1);
    assert.notEqual(afterReview.hash, beforeReview.hash);
    assert.equal(afterReview.history[0].previousHash, beforeReview.hash);
    assert.deepEqual(afterReview.history[0].evidence, { kind: 'user-confirmation', note });
    const expected = structuredClone(ir);
    expected.observations.crossings[0].resolution = 'disconnected';
    expected.observations.crossings[0].user_confirmation = { kind: 'user-confirmation', note };
    expected.uncertainties[0].resolution_status = 'disconnected';
    assert.deepEqual(afterReview.ir, expected);
    const reviewedIr = { ...afterReview.ir, revision_state: afterReview };
    const redrawn = await localCommand({
      action: 'render',
      ir: reviewedIr,
      options: { preset: 'default', backend: 'svg' },
    });
    assert.equal(redrawn.ok, true, redrawn.error?.message);
    assert.deepEqual(redrawn.data.report.unresolved_crossings, []);
    assert.equal(redrawn.data.report.source_execution, 'not-executed');
    assert.match(redrawn.data.svg, /x1: disconnected/);
    assert.deepEqual(
      redrawn.data.report.components.map(({ id, terminals }) => ({ id, terminals })),
      preview.data.report.components.map(({ id, terminals }) => ({ id, terminals })),
    );
    const reviewedNetlist = await localCommand({ action: 'netlist', ir: reviewedIr });
    assert.equal(reviewedNetlist.ok, false);
    assert.match(reviewedNetlist.error.message, /verified\/author-confirmed connectivity/);

    const forged = await localCommand({ action: 'reader', prompt: 'SYNTHETIC-FORGED-REVIEW' }, [
      upload,
    ]);
    assert.equal(forged.ok, false);
    assert.equal(forged.error.code, 'READER_INVALID_IR');
    assert.match(forged.error.message, /cannot include human review/);
    const duplicate = await localCommand({ action: 'reader', prompt: 'SYNTHETIC-DUPLICATE-JSON' }, [
      upload,
    ]);
    assert.equal(duplicate.ok, false);
    assert.equal(duplicate.error.code, 'READER_FAILED');
    assert.equal(duplicate.error.message, 'model output must be a single unambiguous JSON object');

    const abort = new AbortController();
    let childId;
    const disposed = Promise.withResolvers();
    const offDisposal = ctx.on('agent/disposed', ({ agent: childAgent }) => {
      if (childAgent.id === childId) disposed.resolve();
    });
    let timer;
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Reader cancel probe timed out')), 10_000);
    });
    const cancelled = ctx.commands.execute(
      agent,
      '/schematic {"action":"reader","prompt":"SYNTHETIC-CANCEL-RUNNING-READER"}',
      [upload],
      abort.signal,
    );
    // Observe rejection before cancellation can race the adapter stream.
    const settled = cancelled.then(
      (value) => ({ value }),
      (error) => ({ error }),
    );
    calls++;
    try {
      const started = await Promise.race([
        deadline,
        cancelReader.entered.promise,
        settled.then(() => {
          assert.fail('Reader command settled before the adapter was entered');
        }),
      ]);
      childId = started.childId;
      const childAborted = Promise.withResolvers();
      started.signal.addEventListener('abort', childAborted.resolve, { once: true });
      abort.abort();
      await Promise.race([deadline, childAborted.promise]);
      cancelReader.release.resolve();
      await Promise.race([deadline, disposed.promise]);
      const closed = await Promise.race([deadline, settled]);
      assert.equal(closed.error?.name, 'AbortError');
      assert.equal(ctx.agents.get(childId), undefined);
      assert.equal(events.findLast(({ type }) => type === 'command/done')?.data.kind, 'error');
    } finally {
      clearTimeout(timer);
      offDisposal();
      abort.abort();
      cancelReader.release.resolve();
    }
    assert.equal(
      requestRows.length,
      parentRequestsBefore,
      'Local actions do not call a parent adapter',
    );
    assert.deepEqual(
      childRows.map(({ kind, heavy_tool, heavy_prompt }) => ({ kind, heavy_tool, heavy_prompt })),
      Array.from({ length: 3 }, () => ({ kind: 'reader', heavy_tool: false, heavy_prompt: false })),
    );
    const pairs = events.filter(({ type }) => type === 'command/run');
    assert.equal(pairs.length, calls);
    assert.ok(pairs.every(({ data }) => !Object.hasOwn(data, 'args')));
    const startLog = JSON.stringify(pairs);
    assert.doesNotMatch(
      startLog,
      /SYNTHETIC-(?:OFFLINE-READER|REVIEW-ONLY|FORGED-REVIEW|DUPLICATE-JSON|CANCEL-RUNNING-READER)/,
    );
    assert.ok(!startLog.includes(upload.data));
    assert.deepEqual(
      pairs.map(({ data }) => data.commandId),
      events.filter(({ type }) => type === 'command/done').map(({ data }) => data.commandId),
    );
    readerSummary = {
      attachment_bytes_verified: true,
      spawn: childRows[0],
      command_pairs: calls,
      provisional_crossing: 'ambiguous',
      netlist: 'refused',
      preview: 'default_svg',
      synthetic_review: {
        stale_hash: mismatched.error.code,
        revision: afterReview.revision,
        visual_observations_preserved: true,
        state: afterReview.ir.read_status,
        redraw: 'disconnected_default_svg',
        subsequent_netlist: 'refused',
      },
      forged_review: 'refused',
      ambiguous_json: 'refused',
      running_reader_cancel: 'child_aborted_and_unregistered',
      synthetic_usage_receipt: job.usage,
    };
  }
  offPreStep = ctx.on('agent/pre-step', async (payload, next) => {
    if (payload.agent === agent && turnLabel === 'rejected') return { kind: 'reject' };
    return next();
  });
  async function send(label, text, expected = 'completed') {
    turnLabel = label;
    agent.followup(
      llm.createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } }),
    );
    await agent.whenIdle();
    const end = events.findLast(({ type }) => type === 'turn/end');
    assert.equal(
      end?.data.reason.kind,
      expected,
      `Synthetic turn ${label}: ${JSON.stringify(end?.data.reason)}`,
    );
  }
  await send('ordinary', PRIOR_CHAT);
  let textCommand;
  if (textAuthoring) {
    const dispatched = requestRows.length;
    const start = events.length;
    const textRun = await ctx.commands.execute(
      agent,
      `/schematic ${JSON.stringify(textRequest)}`,
      [],
      AbortSignal.timeout(10_000),
    );
    assert.equal(textRun?.result?.kind, 'success');
    textCommand = JSON.parse(textRun.result.text);
    assert.equal(textCommand.ok, true, textCommand.error?.message);
    assert.equal(requestRows.length, dispatched, 'the text command must not call a model');
    const pair = events.slice(start).filter(({ type }) => type.startsWith('command/'));
    assert.deepEqual(
      pair.map(({ type }) => type),
      ['command/run', 'command/done'],
    );
    assert.equal(pair[0].data.commandId, pair[1].data.commandId);
    assert.equal(Object.hasOwn(pair[0].data, 'args'), false);
  }
  if (nativeReader) await probeReader();
  await send('direct', 'Please draw this schematic.');
  await send('after', 'Please summarize the article again.');
  await send('rejected', 'Please draw this schematic.', 'blocked');
  await send('after_rejection', 'Please summarize the article one final time.');
  if (nativeRole) {
    turnLabel = 'raw_spawn';
    const child = await ctx.subagents.startActivation({
      provider: 'spawn',
      parent: agent,
      delivery: 'caller',
      maxDepth: 1,
      signal: AbortSignal.timeout(10_000),
      label: 'synthetic-direct-prefix',
      prompt: [{ type: 'text', text: 'Please draw this schematic. SYNTHETIC-SPAWN-REQUEST' }],
    });
    try {
      const outcome = await child.result;
      assert.equal(
        outcome.stopReason,
        'completed',
        outcome.diagnostic ?? 'Raw Spawn did not complete',
      );
    } finally {
      await child.dispose();
    }
  }
  if (probeScopedPolicy) {
    turnLabel = 'scoped_spawn';
    let childScopeCount = 0;
    let releaseRestriction;
    const off = ctx.on('agent/created', ({ agent: child }) => {
      if (child.id !== scopedChildId) return;
      assert.equal(child.session.header.parentSession, agent.session.header.id);
      assert.equal(child.session.header.delegationDepth, 1);
      assert.equal(++childScopeCount, 1);
      originalScopedAgent = child;
      if (!probePresetResume)
        releaseRestriction = child.ctx.effect(() => child.ctx.tools.restrict({ allow: [] }));
      else assert.equal(child.session.header.agentPreset, scopedPresetId);
    });
    scopedPolicySummary = { per_request_max_output_tokens: scopedOutputLimit, model_steps: 0 };
    try {
      const activation = await ctx.subagents.startActivation({
        provider: 'spawn',
        parent: agent,
        delivery: 'caller',
        maxDepth: 1,
        signal: AbortSignal.timeout(10_000),
        childId: scopedChildId,
        ...(probePresetResume
          ? { agentPreset: scopedPresetId }
          : { agentOptions: { maxTokens: scopedOutputLimit } }),
        label: 'synthetic-scoped-policy',
        prompt: [{ type: 'text', text: 'SYNTHETIC-SCOPED-POLICY' }],
      });
      try {
        assert.equal(activation.childId, scopedChildId);
        const result = await activation.result;
        assert.equal(result.stopReason, 'completed', result.diagnostic);
        assert.equal(childScopeCount, 1);
        assert.equal(scopedPolicySummary.model_steps, probeColdResume ? 1 : 2);
        assert.equal(canaryExecutions, 0);
        scopedPolicySummary = {
          ...scopedPolicySummary,
          parent_canary_visible_during_child: true,
          unscoped_sibling_canary_visible: true,
          scoped_canary_visible: false,
          native_withheld_canary_call: probeColdResume
            ? 'not-attempted'
            : 'rejected-before-execution',
          total_budget_measured: false,
        };
      } finally {
        await activation.dispose();
      }
    } finally {
      off();
      await releaseRestriction?.();
    }
    assert.equal(ctx.agents.get(scopedChildId), undefined);
    assert.ok(ctx.tools.get('fixture_visibility_canary', agent));
    if (probeColdResume) {
      const signal = AbortSignal.timeout(10_000);
      assert.ok(await ctx.sessionPersistence.stat(scopedChildId, { signal }));
      if (probePresetResume) {
        await unregisterPreset();
        unregisterPreset = undefined;
        const beforehand = childRequests;
        await assert.rejects(
          ctx.subagents.sendMessage(
            agent,
            scopedChildId,
            [{ type: 'text', text: 'SYNTHETIC-MISSING-PRESET' }],
            { signal },
          ),
          { code: 'NOT_RESUMABLE' },
        );
        assert.equal(childRequests, beforehand);
        assert.equal(ctx.agents.get(scopedChildId), undefined);
        if (probePresetReplacement) {
          unregisterPreset = await ctx.agentPresets.register({ id: scopedPresetId, plugins: [] });
          const replacement = ctx.agentPresets
            .inspectCompositions()
            .find(({ id }) => id === scopedPresetId);
          assert.deepEqual(replacement?.modules, []);
          await assert.rejects(
            ctx.subagents.sendMessage(
              agent,
              scopedChildId,
              [{ type: 'text', text: 'SYNTHETIC-REPLACEMENT-PRESET' }],
              { signal },
            ),
            { code: 'NOT_RESUMABLE' },
          );
          assert.equal(rejectedCompositions, 1);
          assert.equal(childRequests, beforehand);
          assert.equal(ctx.agents.get(scopedChildId), undefined);
          await unregisterPreset();
          unregisterPreset = undefined;
        }
        unregisterPreset = await registerScopePreset();
      }
      const closed = Promise.withResolvers();
      const offClose = ctx.on('session/event', (session, event) => {
        if (session.header.id === scopedChildId && event.type === 'turn/end')
          closed.resolve(event.data.reason.kind);
      });
      turnLabel = 'cold_resume';
      try {
        await ctx.subagents.sendMessage(
          agent,
          scopedChildId,
          [{ type: 'text', text: 'SYNTHETIC-COLD-RESUME' }],
          { signal },
        );
        const stop = await new Promise((resolve, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason), { once: true });
          if (signal.aborted) reject(signal.reason);
          closed.promise.then(resolve, reject);
        });
        assert.equal(stop, 'completed');
        assert.deepEqual(coldResumeSummary, {
          durable_child_resumed: true,
          fresh_agent_instance: true,
          canary_visible_after_resume: !probePresetResume,
          restored_max_output_tokens: probePresetResume ? scopedOutputLimit : null,
        });
        if (probePresetResume)
          coldResumeSummary.missing_preset = 'NOT_RESUMABLE-no-adapter-dispatch';
        if (probePresetReplacement) {
          assert.equal(rejectedCompositions, 1);
          coldResumeSummary.same_id_empty_replacement = 'NOT_RESUMABLE-local-composition-guard';
          coldResumeSummary.replacement_adapter_dispatches = 0;
        }
      } finally {
        offClose();
      }
    }
  }
  assert.deepEqual(requestRows, [
    { turn: 'ordinary', heavy_tool: false, prompt: false },
    { turn: 'direct', heavy_tool: true, prompt: true },
    { turn: 'direct', heavy_tool: true, prompt: true },
    { turn: 'after', heavy_tool: false, prompt: false },
    { turn: 'after_rejection', heavy_tool: false, prompt: false },
  ]);
  const closed = events
    .filter(({ type }) => type === 'turn/end')
    .map(({ data }) => data.reason.kind);
  assert.deepEqual(closed, ['completed', 'completed', 'completed', 'blocked', 'completed']);
  const results = events.filter(({ type }) => type === 'tool/result');
  assert.equal(results.length, 1);
  const { message } = results[0].data;
  assert.equal(message.toolCallId, CALL_ID);
  assert.notEqual(message.isError, true);
  assert.equal(message.content.length, 1);
  assert.equal(message.content[0].type, 'text');
  const envelope = JSON.parse(message.content[0].text);
  assert.equal(envelope.ok, true, envelope.error?.message);
  if (nativeRole) {
    assert.equal(
      depthDenial,
      'SPAWN_DEPTH_LIMIT',
      'The native provider must refuse nested schematic delegation',
    );
    assert.equal(
      childRequests,
      probeScopedPolicy ? 4 : 2,
      'No grandchild request reached the adapter',
    );
    assert.deepEqual(
      childRows.map(({ kind }) => kind),
      ['topology_auditor', 'raw_spawn_direct_prefix'],
    );
    for (const { kind, heavy_tool, heavy_prompt } of childRows) {
      assert.deepEqual(
        { heavy_tool, heavy_prompt },
        { heavy_tool: false, heavy_prompt: false },
        `A direct prefix in a delegated request must not activate: ${kind}`,
      );
    }
    assert.equal(envelope.data.role, 'topology_auditor');
    assert.equal(envelope.data.provisional, true);
    assert.equal(envelope.data.notMerged, true);
    assert.equal(envelope.data.job.route.authorization, 'parent_route');
    assert.equal(envelope.data.job.stopReason, 'completed');
    assert.deepEqual(envelope.data.job.usage, USAGE);
    assert.deepEqual(envelope.data.proposal, { proposal: 'synthetic observation only' });
  } else if (textAuthoring) {
    const { job: commandJob, ...commandDrawing } = textCommand.data;
    const { job: toolJob, ...toolDrawing } = envelope.data;
    assert.notEqual(commandJob.id, toolJob.id);
    assert.equal(commandJob.configHash, toolJob.configHash);
    assert.deepEqual(toolDrawing, commandDrawing);
    assert.equal(toolDrawing.ir.source.kind, 'text');
    assert.equal(toolDrawing.ir.read_status, 'born-digital');
    assert.equal(toolDrawing.format, 'tex');
    assert.match(toolDrawing.source, /\\begin\{circuitikz\}/);
    assert.match(toolDrawing.svg, /^<svg\b/);
    assert.equal(toolDrawing.report.source_execution, 'not-executed');
  } else {
    assert.equal(envelope.data.format, 'svg');
    assert.equal(envelope.data.report.preset, 'default');
    assert.match(envelope.data.svg, /^<svg\b/);
    assert.equal(envelope.data.report.source_execution, 'not-executed');
  }
  console.log(
    JSON.stringify(
      {
        dsh: VERSION,
        scope: 'actual-agent-loop-native-executor-local-fake-adapter',
        host_entry: installedProfile ? 'isolated-profile-installed-package' : 'checkout-fixture',
        requests: requestRows,
        closed,
        ...(nativeRole
          ? {
              spawn: childRows,
              native_local_action: 'auditor_proposal_not_merged',
              nested_spawn: depthDenial,
              child_requests: childRequests,
              ...(probeScopedPolicy ? { scoped_policy_experiment: scopedPolicySummary } : {}),
              ...(probeColdResume ? { cold_resume_experiment: coldResumeSummary } : {}),
            }
          : textAuthoring
            ? {
                native_local_action: 'command_and_native_tool_text_drawing_match',
                topology_fingerprint: envelope.data.report.topology_fingerprint,
              }
            : { native_local_action: 'default_rc_svg_returned' }),
        ...(nativeReader ? { reader: readerSummary } : {}),
        ...(readerPreset ? { reader_preset: { id: READER_PRESET_ID, child_tools: [] } } : {}),
        ...(rolePreset ? { role_preset: { id: READER_PRESET_ID, child_tools: [] } } : {}),
      },
      null,
      2,
    ),
  );
} finally {
  offPreStep?.();
  offPolicyCheck?.();
  offEvents?.();
  await handle?.dispose();
  offAdapter?.();
  offCanary?.();
  await unregisterPreset?.();
  await readerPresetHandle?.();
  for (const fiber of fibers.reverse()) await fiber.dispose();
  offCatalog?.();
  offDefault?.();
  if (scratch !== undefined) {
    const owned = realpathSync(scratch);
    assert.equal(owned, scratch);
    assert.equal(dirname(owned), scratchRoot);
    assert.match(basename(owned), /^schematic-native-reader-[A-Za-z0-9]+$/);
    rmSync(owned, { recursive: true });
  }
}
