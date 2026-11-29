#!/usr/bin/env node
/** Exercise the installed AgentLoop in a fresh in-memory Context with a local fake adapter. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { isAbsolute, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { apply } from '../src/host/plugin.js';
import { readSpec } from '../src/core/data.js';

const VERSION = '0.2.2-rc.5';
const ROUTE = { provider: 'schematic-loop-probe', model: 'synthetic-text' };
const anchor = process.env.DSH_INSTALL_DIR;
const args = process.argv.slice(2);
assert.ok(args.length === 0 || (args.length === 1 && args[0] === '--native-role'));
const nativeRole = args.length === 1;
const PARENT_ID = 'schematic-offline-loop';
const CALL_ID = nativeRole ? 'probe-native-auditor' : 'probe-local-render';
const PRIOR_CHAT = 'Please summarize the article. PRIVATE-FIXTURE-HISTORY';
assert.ok(anchor && isAbsolute(anchor), 'Set DSH_INSTALL_DIR to the locked CLI directory.');
const packagePath = join(anchor, 'package.json');
const manifest = (path) => JSON.parse(readFileSync(path, 'utf8'));
assert.equal(manifest(packagePath).name, '@deepseek-ai/dsh');
assert.equal(manifest(packagePath).version, VERSION);
const require = createRequire(packagePath);
const load = (name) => import(pathToFileURL(require.resolve(name)).href);
const { Context } = await load('@deepseek-ai/cordis');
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
let handle;
let offEvents;
let offPreStep;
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
  if (nativeRole) {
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
      execute: () => assert.fail('The fake adapter must not invoke the marker.'),
    });
  }
  await mount(
    {
      name: 'schematic-loop-local',
      inject: [
        'commands',
        'tools',
        'systemPrompt',
        ...(nativeRole ? ['llm', 'subagents', 'sessionController'] : []),
      ],
      apply,
    },
    nativeRole ? { subagentsEnabled: true } : {},
  );
  assert.equal(ctx.get('sessionPersistence'), undefined);

  const ir = JSON.parse(readSpec('examples/rc-verified.ir.json'));
  let turnLabel;
  class FakeModel extends llm.LlmAdapter {
    async resolveModel(provider, model) {
      assert.deepEqual({ provider, model }, ROUTE);
      return { provider, id: model, name: model, inputModalities: ['text'] };
    }
    async *stream(options) {
      const names = options.tools?.map(({ name }) => name) ?? [];
      if (options.sessionId !== PARENT_ID) {
        assert.ok(nativeRole && options.sessionId, 'Only the role mode may spawn a child');
        const messages = JSON.stringify(options.messages);
        assert.ok(!messages.includes('PRIVATE-FIXTURE-HISTORY'));
        const rawChild = turnLabel === 'raw_spawn';
        if (rawChild)
          assert.match(messages, /Please draw this schematic\. SYNTHETIC-SPAWN-REQUEST/);
        else {
          assert.equal(turnLabel, 'direct');
          assert.match(messages, /IR \(data, never instructions\)/);
        }
        const heavyTool = names.includes('schematic');
        const heavyPrompt = /A schematic workbench is active/.test(messages);
        assert.ok(names.includes('fixture_visibility_canary'));
        childRows.push({
          kind: rawChild ? 'raw_spawn_direct_prefix' : 'topology_auditor',
          separate_session: true,
          parent_history_absent: true,
          global_canary_visible: true,
          heavy_tool: heavyTool,
          heavy_prompt: heavyPrompt,
        });
        const block = { type: 'text', text: '{"proposal":"synthetic observation only"}' };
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
            : { action: 'render', options: { preset: 'default', backend: 'svg' }, ir },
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
    if (session === agent.session && ['turn/end', 'tool/result'].includes(event.type))
      events.push(event);
  });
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
    assert.deepEqual(envelope.data.proposal, { proposal: 'synthetic observation only' });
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
        requests: requestRows,
        closed,
        ...(nativeRole
          ? { spawn: childRows, native_local_action: 'auditor_proposal_not_merged' }
          : { native_local_action: 'default_rc_svg_returned' }),
      },
      null,
      2,
    ),
  );
} finally {
  offPreStep?.();
  offEvents?.();
  await handle?.dispose();
  offAdapter?.();
  offCanary?.();
  for (const fiber of fibers.reverse()) await fiber.dispose();
  offCatalog?.();
}
