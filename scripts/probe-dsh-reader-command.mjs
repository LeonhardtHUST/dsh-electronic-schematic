#!/usr/bin/env node
/** Installed command/admission contract, in a fresh local context with no network or profile. */
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { isAbsolute, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { apply } from '../src/host/plugin.js';

const VERSION = '0.2.2-rc.5';
const PROVIDER = 'schematic-command-probe';
const MODEL = 'synthetic-vision';
const MEDIA = 'image/png';
const DATA =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jFysAAAAASUVORK5CYII=';
const BYTES = new Uint8Array(Buffer.from(DATA, 'base64'));
const MARKER = 'synthetic-private-input-marker';
const UPLOAD = Object.freeze({ type: 'image', mediaType: MEDIA, data: DATA });
const REQUEST = { action: 'reader', prompt: MARKER };

async function main() {
  const anchor = process.env.DSH_INSTALL_DIR;
  assert.ok(anchor && isAbsolute(anchor), 'Set DSH_INSTALL_DIR to an installed CLI directory.');
  const manifestPath = join(anchor, 'package.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  assert.equal(manifest.name, '@deepseek-ai/dsh');
  assert.equal(manifest.version, VERSION, 'Use the locked DSH installation.');
  const require = createRequire(manifestPath);
  const load = (name) => import(pathToFileURL(require.resolve(name)).href);
  for (const name of ['@deepseek-ai/dsh-commands', '@deepseek-ai/dsh-attachment']) {
    const installed = JSON.parse(readFileSync(require.resolve(`${name}/package.json`), 'utf8'));
    assert.equal(installed.version, VERSION);
  }
  const { Context } = await load('@deepseek-ai/cordis');
  const { CommandRuntime } = await load('@deepseek-ai/dsh-commands');
  const { AttachmentStore } = await load('@deepseek-ai/dsh-attachment');
  const ctx = new Context();
  let validateCalls = 0;
  let saveCalls = 0;
  let spawnCalls = 0;
  let readCalls = 0;
  let lastReference;
  let onValidate;
  class MemoryStore extends AttachmentStore {
    imageLimits = { mediaTypes: [MEDIA], maxImagesPerMessage: 4, maxMessageImageBytes: 1024 };
    async validateImage(input) {
      validateCalls++;
      assert.deepEqual(input.data, BYTES);
      assert.equal(input.mediaType, MEDIA);
      await onValidate?.();
    }
    async saveImage({ data, mediaType }) {
      saveCalls++;
      lastReference = Object.freeze({
        attachmentId: createHash('sha256').update(data).digest('hex'),
        mediaType,
        bytes: data.byteLength,
        width: 1,
        height: 1,
      });
      return lastReference;
    }
    async readImage() {
      readCalls++;
      assert.fail('No stored image should be opened by this probe.');
    }
  }
  const attachments = new MemoryStore(ctx);
  const commands = new CommandRuntime(ctx);
  const disposers = [];
  // The command and byte admission services are DSH's. Routing, Session sink and execution are test doubles.
  apply(
    {
      commands,
      attachments,
      effect: (register) => disposers.push(register()),
      sessionController: {
        modelCatalog: async () => ({
          default: { provider: PROVIDER, model: MODEL },
          groups: [{ id: PROVIDER, name: PROVIDER, models: [{ id: MODEL, name: MODEL }] }],
          failures: [],
        }),
      },
      llm: { resolveModelInfo: async () => ({ inputModalities: ['text', 'image'] }) },
      subagents: {
        getProvider: (name) =>
          name === 'spawn' ? { capabilities: { depthLimit: true } } : undefined,
        async startActivation(spec) {
          spawnCalls++;
          const images = spec.prompt.filter(({ type }) => type === 'image');
          assert.deepEqual(images, [{ type: 'image', attachment: lastReference }]);
          return {
            result: Promise.resolve({
              stopReason: 'completed',
              output: [{ type: 'text', text: '{"no_diagram":true}' }],
            }),
          };
        },
      },
    },
    {},
  );

  const cases = {};
  function agent(id) {
    const events = [];
    return {
      id,
      ctx,
      events,
      model: { current: () => ({ provider: PROVIDER, model: MODEL }) },
      session: { append: (type, data) => events.push({ type, data }), snapshotEvents: () => [] },
    };
  }
  const owner = agent('fixture-owner');
  const other = agent('fixture-other');
  const lineOf = (request) => `/schematic ${JSON.stringify(request)}`;
  function pair(target, count) {
    assert.equal(target.events.length, count + 2);
    const [start, end] = target.events.slice(count);
    assert.equal(start.type, 'command/run');
    assert.equal(end.type, 'command/done');
    assert.equal(start.data.commandId, end.data.commandId);
    assert.equal(Object.hasOwn(start.data, 'args'), false);
    assert.equal(JSON.stringify([start, end]).includes(DATA), false);
    assert.equal(JSON.stringify([start, end]).includes(MARKER), false);
    return end.data;
  }
  async function execute(target, request, uploads = []) {
    const count = target.events.length;
    const outcome = await commands.execute(
      target,
      lineOf(request),
      uploads,
      new AbortController().signal,
    );
    assert.ok(outcome);
    assert.equal(pair(target, count).commandId, outcome.commandId);
    return outcome.result.kind === 'success' ? JSON.parse(outcome.result.text) : outcome.result;
  }
  const counters = () => [validateCalls, saveCalls, spawnCalls, readCalls];
  try {
    const result = await execute(owner, REQUEST, [UPLOAD]);
    assert.equal(result.ok, true);
    assert.equal(result.data.noDiagram, true);
    assert.deepEqual(counters(), [1, 1, 1, 0]);
    const previous = lastReference;
    cases.wire_upload = 'admitted_then_dispatched_to_fake_spawn';

    // Exercise the foreign reference before this actor admits a valid upload.
    for (const ref of [previous, { type: 'image', attachment: previous }]) {
      const refused = await execute(other, { ...REQUEST, options: { images: [UPLOAD, ref] } });
      assert.equal(refused.ok, false);
      assert.equal(refused.error.code, 'INVALID_REQUEST');
      assert.deepEqual(counters(), [1, 1, 1, 0]);
    }
    cases.cross_session_durable_id = 'no_store_read_new_write_or_spawn';

    const encoded = await execute(other, { ...REQUEST, options: { images: [UPLOAD] } });
    assert.equal(encoded.ok, true);
    assert.equal(encoded.data.noDiagram, true);
    assert.deepEqual(counters(), [2, 2, 2, 0]);
    cases.encoded_options = 'admitted_then_dispatched_to_fake_spawn';

    const mixed = await execute(other, { ...REQUEST, options: { images: [previous] } }, [UPLOAD]);
    assert.equal(mixed.ok, false);
    assert.equal(mixed.error.code, 'INVALID_REQUEST');
    assert.deepEqual(counters(), [3, 3, 2, 0]);
    cases.wire_upload_plus_durable_id = 'host_wire_admission_remains_no_spawn';

    const bad = await execute(other, REQUEST, [{ ...UPLOAD, data: 'not canonical' }]);
    assert.equal(bad.kind, 'error');
    assert.match(bad.text, /canonical base64/);
    assert.deepEqual(counters(), [3, 3, 2, 0]);
    cases.invalid_wire_encoding = 'rejected_by_dsh_before_plugin';

    const cancellation = new AbortController();
    const admitted = Promise.withResolvers();
    const waiting = Promise.withResolvers();
    onValidate = async () => {
      waiting.resolve();
      await admitted.promise;
    };
    const offset = other.events.length;
    const pending = commands.execute(other, lineOf(REQUEST), [UPLOAD], cancellation.signal);
    try {
      await Promise.race([
        waiting.promise,
        pending.then(() => assert.fail('Expected admission to wait.')),
      ]);
      cancellation.abort();
    } finally {
      admitted.resolve();
      onValidate = undefined;
    }
    await assert.rejects(pending, { name: 'AbortError' });
    assert.equal(pair(other, offset).kind, 'error');
    assert.deepEqual(counters(), [4, 4, 2, 0]);
    cases.cancel_during_admission = 'paired_error_no_spawn_existing_write_retained';
  } finally {
    for (const release of disposers.reverse()) release();
  }
  console.log(
    JSON.stringify(
      {
        dsh: VERSION,
        scope: 'isolated-command-service-memory-storage-fake-spawn',
        cases,
        pairedCommands: (owner.events.length + other.events.length) / 2,
        rawArgsRecorded: false,
        validateCalls,
        saveCalls,
        spawnCalls,
        readCalls,
      },
      null,
      2,
    ),
  );
}

if (process.argv.length !== 2) {
  console.error('Usage: vp exec node scripts/probe-dsh-reader-command.mjs');
  process.exitCode = 1;
} else {
  await main();
}
