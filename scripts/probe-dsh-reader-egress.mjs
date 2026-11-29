#!/usr/bin/env node
/** Installation-specific offline probe. No profile, real provider, credentials or attachments. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { isAbsolute, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const VERSION = '0.2.2-rc.5';
const ROUTE = Object.freeze({ provider: 'schematic-egress-probe', model: 'synthetic-vision' });
const SESSION = 'schematic-egress-probe';
const SYSTEM = 'Return only a synthetic offline probe response.';
const TEXT_ONLY = 'synthetic-text';
const UNKNOWN_MODALITIES = 'synthetic-unknown';
const IMAGE = Object.freeze({
  type: 'image',
  attachment: Object.freeze({
    attachmentId: 'synthetic-not-stored',
    mediaType: 'image/png',
    bytes: 12,
    width: 1,
    height: 1,
  }),
});
const MESSAGES = Object.freeze([
  Object.freeze({
    role: 'user',
    content: Object.freeze([Object.freeze({ type: 'text', text: 'Synthetic task.' }), IMAGE]),
  }),
]);
const DENIED = Object.assign(new Error('Probe request did not match the admitted envelope'), {
  code: 'PROBE_REQUEST_DENIED',
});

async function main() {
  const anchor = process.env.DSH_INSTALL_DIR;
  assert.ok(anchor && isAbsolute(anchor), 'Set DSH_INSTALL_DIR to an installed CLI directory.');
  const packagePath = join(anchor, 'package.json');
  const manifest = JSON.parse(readFileSync(packagePath, 'utf8'));
  assert.equal(manifest.name, '@deepseek-ai/dsh');
  assert.equal(manifest.version, VERSION, 'This probe must run against the locked installation.');
  const require = createRequire(packagePath);
  const runtime = JSON.parse(
    readFileSync(require.resolve('@deepseek-ai/dsh-llm/package.json'), 'utf8'),
  );
  assert.equal(runtime.version, VERSION);
  const load = (name) => import(pathToFileURL(require.resolve(name)).href);
  const { Context } = await load('@deepseek-ai/cordis');
  const { LlmRuntime, LlmAdapter, isAgentLoopRequest } = await load('@deepseek-ai/dsh-llm');

  const ctx = new Context();
  const llm = new LlmRuntime(ctx);
  let adapterCalls = 0;
  let guardCalls = 0;
  let expected;
  async function* fixedResponse() {
    const block = { type: 'text', text: '{"no_diagram":true}' };
    yield { type: 'block-start', index: 0, blockType: 'text' };
    yield { type: 'text-delta', index: 0, text: block.text };
    yield { type: 'block-end', index: 0, block };
    yield { type: 'finish', reason: { kind: 'stop' } };
  }
  class Fake extends LlmAdapter {
    async resolveModel(provider, model) {
      const info = { provider, id: model, name: model };
      if (model === ROUTE.model) return { ...info, inputModalities: ['text', 'image'] };
      if (model === TEXT_ONLY) return { ...info, inputModalities: ['text'] };
      if (model === UNKNOWN_MODALITIES) return info;
      throw new Error('Unconfigured fake route.');
    }
    async *stream(options) {
      adapterCalls++;
      assert.deepEqual(options, expected);
      assert.ok(Object.isFrozen(options) && Object.isFrozen(options.messages));
      assert.equal(isAgentLoopRequest(options), false);
      yield* fixedResponse();
    }
  }
  const offAdapter = llm.registerAdapter([ROUTE.provider], new Fake());
  const offGuard = ctx.on('llm/stream', (options, next) => {
    guardCalls++;
    if (!isDeepStrictEqual(options, expected)) throw DENIED;
    return next();
  });
  const consume = async (source) => {
    const chunks = [];
    for await (const chunk of source) chunks.push(chunk);
    return chunks;
  };
  async function prepare() {
    const prepared = await llm.prepareCall({ ...ROUTE, maxTokens: 64 });
    assert.deepEqual(prepared.inputModalities, ['text', 'image']);
    expected = Object.freeze({
      ...prepared.config,
      sessionId: SESSION,
      system: SYSTEM,
      messages: MESSAGES,
    });
    return prepared;
  }
  const results = {};
  try {
    const accepted = await prepare();
    const chunks = await consume(accepted.stream(expected));
    assert.equal(adapterCalls, 1);
    assert.deepEqual(chunks.at(-1), { type: 'finish', reason: { kind: 'stop' } });
    assert.equal(chunks.at(-2).block.text, '{"no_diagram":true}');
    results.exact_envelope = 'adapter_called_once';

    const extra = {
      tools: { tools: [{ name: 'read_text', description: 'Synthetic.', parameters: {} }] },
      tool_history: { toolHistory: { tools: [], updates: [] } },
      developer_context: { messages: [{ role: 'developer', content: [] }, ...MESSAGES] },
      injected_system: { system: `${SYSTEM} Unexpected context.` },
      extra_image: { messages: [{ role: 'user', content: [...MESSAGES[0].content, IMAGE] }] },
      other_session: { sessionId: 'probe-other-session' },
    };
    for (const [name, mutation] of Object.entries(extra)) {
      const probe = await prepare();
      await assert.rejects(
        async () => consume(probe.stream(Object.freeze({ ...expected, ...mutation }))),
        { code: DENIED.code },
      );
      assert.equal(adapterCalls, 1);
      results[name] = 'blocked_before_adapter';
    }
    assert.equal(guardCalls, 7);

    await assert.rejects(async () => consume(accepted.stream(expected)), {
      code: 'INVALID_PREPARED_CALL',
    });
    const changed = await prepare();
    await assert.rejects(
      async () => consume(changed.stream({ ...expected, model: 'unexpected-model' })),
      { code: 'INVALID_PREPARED_CALL' },
    );
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(llm.prepareCall(ROUTE, controller.signal), { name: 'AbortError' });
    assert.equal(guardCalls, 7);
    assert.equal(adapterCalls, 1);
    results.repeated_handle = 'blocked_before_guard';
    results.route_drift = 'blocked_before_guard';
    results.cancelled_before_prepare = 'blocked_before_guard';

    for (const [model, modalities] of [
      [TEXT_ONLY, ['text']],
      [UNKNOWN_MODALITIES, undefined],
    ]) {
      const prospective = await llm.prepareCall({ ...ROUTE, model });
      assert.deepEqual(prospective.inputModalities, modalities);
      // A Reader caller must reject these before invoking stream(); prepareCall alone does not.
      assert.equal(prospective.inputModalities?.includes('image') === true, false);
      results[model] = 'missing_explicit_vision_capability';
    }
    assert.equal(guardCalls, 7);
    assert.equal(adapterCalls, 1);

    // A middleware can produce a valid-looking finish without reaching a provider.
    const bypass = ctx.on('llm/stream', () => fixedResponse());
    try {
      const shortCircuited = await prepare();
      assert.deepEqual(await consume(shortCircuited.stream(expected)), chunks);
      assert.equal(adapterCalls, 1);
      results.middleware_response = 'success_stream_without_adapter';
    } finally {
      bypass();
    }
  } finally {
    offGuard();
    offAdapter();
  }
  console.log(
    JSON.stringify(
      {
        dsh: VERSION,
        scope: 'isolated-llm-service-fake-adapter',
        adapterCalls,
        guardCalls,
        cases: results,
      },
      null,
      2,
    ),
  );
}

if (process.argv.length !== 2) {
  console.error('Usage: vp exec node scripts/probe-dsh-reader-egress.mjs');
  process.exitCode = 1;
} else {
  await main();
}
