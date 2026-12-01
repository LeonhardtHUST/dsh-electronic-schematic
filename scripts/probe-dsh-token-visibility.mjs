#!/usr/bin/env node
/** Observe rc.5's provider-neutral tool projection at a strictly local fake adapter. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { isAbsolute, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { installedSchematicEntry } from './installed-schematic-entry.mjs';

const VERSION = '0.2.2-rc.5';
const ROUTE = { provider: 'schematic-offline-visibility', model: 'canned-text' };
const SESSION = 'schematic-token-visibility-probe';
const TOOLS = new Map([
  ['off', []],
  ['auto', ['schematic_activate', 'schematic_status']],
  ['always', ['schematic', 'schematic_status']],
]);
const ORDINARY = [
  '请仅用一个词回复：春天。',
  '请将「明天见」改写得更礼貌，只给一句话。',
  '请将 bright morning 翻译成中文，只给译文。',
  '请给出「安静」的一个近义词。',
  '请按字母顺序排列：pear、apple、plum，只输出结果。',
  '请用一句话说出雨伞的用途。',
  '请将「这本书很好看」改为疑问句。',
  '请给「山间散步」拟一个四字小标题。',
  '请把「先洗手，再吃饭」改成两条简短的编号事项。',
  '请仅回复「测试结束」。',
];

const home = process.env.DSH_INSTALL_DIR;
assert.ok(home && isAbsolute(home), 'Set DSH_INSTALL_DIR to the locked CLI package');
const args = process.argv.slice(2);
const historyProbe = args[0] === '--system-history';
if (historyProbe) args.shift();
assert.ok(
  args.length === 0 || (args.length === 2 && args[0] === '--installed-from' && isAbsolute(args[1])),
);
const installedProfile = args[1];
const systemPromptUpdate = historyProbe ? 'in-history' : undefined;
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

async function probe(activation, toolUpdate) {
  const ctx = new Context();
  const fibers = [];
  const services = [];
  let handle, offAdapter, offEvents;
  let rebases = 0;
  const rows = [];
  const stops = [];
  let toolCalls = 0;
  let currentToolNames;
  try {
    async function mount(plugin, config = {}) {
      const fiber = ctx.plugin(plugin, config);
      fibers.push(fiber);
      await fiber.await();
    }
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
    ]) {
      const plugin = await runtime(name);
      await mount(
        plugin.default ?? plugin,
        name === 'system-prompt'
          ? { includeHarnessIdentity: false, includeRuntimeContext: false }
          : {},
      );
    }
    if (historyProbe) {
      // Without nonempty baseline text, clearing the prompt exercises a different DSH path.
      await mount({
        name: 'visibility-baseline-prompt',
        inject: ['systemPrompt'],
        apply(scope) {
          scope.effect(() =>
            scope.systemPrompt.section({
              name: 'visibility-probe:baseline',
              order: 100,
              text: () => 'Local ordinary-session marker.',
            }),
          );
        },
      });
    }
    // Status reads these services; inert placeholders cannot dispatch a child or route.
    for (const name of ['subagents', 'sessionController']) services.push(ctx.provide(name, {}));
    if (installedProfile) {
      // Required Host services not used in ordinary turns: deliberately no real model/attachment routes.
      for (const name of ['attachments', 'agentDefaultModel']) services.push(ctx.provide(name, {}));
      await mount(await installedSchematicEntry(installedProfile), { activation });
    } else {
      const { apply } = await import('../src/host/plugin.js');
      await mount(
        {
          name: 'schematic-visibility-local',
          inject: ['commands', 'tools', 'systemPrompt', 'llm', 'subagents', 'sessionController'],
          apply,
        },
        { activation },
      );
    }
    assert.equal(ctx.get('sessionPersistence'), undefined);
    class LocalAdapter extends llm.LlmAdapter {
      async resolveModel(provider, model) {
        assert.deepEqual({ provider, model }, ROUTE);
        return {
          provider,
          id: model,
          name: model,
          inputModalities: ['text'],
          ...(toolUpdate === undefined ? {} : { toolUpdate }),
          ...(systemPromptUpdate === undefined ? {} : { systemPromptUpdate }),
        };
      }
      async *stream(options) {
        assert.equal(options.sessionId, SESSION);
        const bodies = [
          options.system,
          ...options.messages.filter(({ role }) => role === 'system').map(({ content }) => content),
        ]
          .flat(Infinity)
          .map((block) => (typeof block === 'string' ? block : (block?.text ?? '')));
        const contents = options.messages.flatMap(({ content }) => content);
        assert.ok(
          contents.every(({ type }) => ['text', 'tool-addition', 'tool-removal'].includes(type)),
        );
        rows.push({
          declarations: options.tools?.map(({ name }) => name).sort() ?? [],
          deferred:
            options.tools
              ?.filter(({ deferLoading }) => deferLoading)
              .map(({ name }) => name)
              .sort() ?? [],
          heavy_prompt: bodies.some((body) => body.includes('A schematic workbench is active')),
          ...(historyProbe
            ? {
                latest_system_heavy_marker:
                  bodies
                    .findLast((body) => body.trim().length > 0)
                    ?.includes('A schematic workbench is active') ?? false,
                host_header_tools: currentToolNames,
              }
            : {}),
          reader_system_marker: bodies.some((body) =>
            body.includes('You are an electrical-schematic image reader and evidence recorder.'),
          ),
          heavy_removed_in_history: contents.some(
            ({ type, toolName }) => type === 'tool-removal' && toolName === 'schematic',
          ),
          input_tokens: null,
          cached_input_tokens: null,
          output_tokens: null,
        });
        const block = { type: 'text', text: 'Fixed local response.' };
        yield { type: 'block-start', index: 0, blockType: 'text' };
        yield { type: 'text-delta', index: 0, text: block.text };
        yield { type: 'block-end', index: 0, block };
        yield { type: 'finish', reason: { kind: 'stop' } };
      }
    }
    offAdapter = ctx.llm.registerAdapter([ROUTE.provider], new LocalAdapter());
    const prepared = await ctx.llm.prepareCall(ROUTE);
    assert.equal(prepared.toolUpdate, toolUpdate);
    assert.equal(prepared.systemPromptUpdate, systemPromptUpdate);
    handle = await ctx.agents.create({ sessionId: SESSION, agentOptions: ROUTE });
    const { agent } = handle;
    offEvents = ctx.on('session/event', (session, event) => {
      if (session !== agent.session) return;
      if (historyProbe && event.type === 'request/header') {
        currentToolNames = event.data.header.tools?.map(({ name }) => name).sort() ?? [];
        if (event.data.startsSeries === true || event.data.reason === 'series') rebases++;
      }
      if (event.type === 'turn/end') stops.push(event.data.reason.kind);
      if (event.type === 'tool/result') toolCalls++;
    });
    async function send(text) {
      const start = rows.length;
      const ended = stops.length;
      agent.followup(
        llm.createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } }),
      );
      await agent.whenIdle();
      assert.equal(rows.length, start + 1);
      assert.deepEqual(stops.slice(ended), ['completed']);
      assert.equal(toolCalls, 0);
      return rows.at(-1);
    }
    for (const text of ORDINARY) {
      const row = await send(text);
      assert.deepEqual(row.declarations, TOOLS.get(activation));
      assert.deepEqual(row.deferred, []);
      assert.equal(row.heavy_prompt, activation === 'always');
      if (historyProbe) {
        assert.equal(row.latest_system_heavy_marker, activation === 'always');
        assert.deepEqual(row.host_header_tools, TOOLS.get(activation));
      }
      assert.equal(row.reader_system_marker, false);
      assert.equal(row.heavy_removed_in_history, false);
    }
    const ordinary = { completed_turns: stops.length, adapter_calls: rows.length, ...rows[0] };
    assert.equal(ordinary.adapter_calls, 10);
    let postActivation;
    if (activation === 'auto') {
      const direct = await send('Please draw this schematic.');
      assert.ok(direct.declarations.includes('schematic'));
      assert.equal(direct.heavy_prompt, true);
      const beforeRelease = rebases;
      const released = await send('Please say good morning.');
      const status = await ctx.commands.execute(
        agent,
        '/schematic status',
        [],
        AbortSignal.timeout(10_000),
      );
      assert.equal(status?.result?.kind, 'success');
      const envelope = JSON.parse(status.result.text);
      assert.equal(envelope.ok, true, envelope.error?.message);
      assert.equal(envelope.data.activation, 'auto');
      assert.equal(envelope.data.active, false);
      const assertReleased = (row) => {
        if (historyProbe) {
          assert.deepEqual(row.host_header_tools, TOOLS.get('auto'));
          assert.equal(row.latest_system_heavy_marker, false);
        }
        assert.equal(row.heavy_prompt, false);
        assert.equal(row.heavy_removed_in_history, false);
        assert.deepEqual(row.declarations, TOOLS.get('auto'));
        assert.deepEqual(row.deferred, []);
      };
      assertReleased(released);
      postActivation = { direct, released, host_active_after_turn: false };
      if (historyProbe) {
        assert.equal(rebases - beforeRelease, 1);
        assertReleased(await send('Please say good evening.'));
        assert.equal(rebases - beforeRelease, 1);
        postActivation.request_series_on_release = 1;
        postActivation.request_series_on_following_turn = 0;
      }
    }
    return {
      activation,
      tool_update: toolUpdate ?? 'immediate',
      ordinary,
      ...(postActivation ? { post_activation: postActivation } : {}),
    };
  } finally {
    offEvents?.();
    await handle?.dispose();
    offAdapter?.();
    for (const fiber of fibers.reverse()) await fiber.dispose();
    for (const off of services.reverse()) off();
  }
}

const arms = [];
for (const flavor of [undefined, 'in-history', 'addition-only']) {
  for (const activation of TOOLS.keys()) arms.push(await probe(activation, flavor));
}
console.log(
  JSON.stringify(
    {
      schema_version: 'schematic-dsh-native-visibility-probe/1.0',
      scope: 'in-memory-post-projection-fake-adapter-no-provider-wire-or-usage',
      dsh: VERSION,
      ...(installedProfile ? { host_plugin: 'explicit-installed-profile' } : {}),
      ...(historyProbe
        ? { system_prompt_update: systemPromptUpdate, nonempty_baseline_prompt: true }
        : {}),
      skill_and_symbol_attribution: null,
      arms,
    },
    null,
    2,
  ),
);
