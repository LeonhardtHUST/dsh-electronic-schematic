import assert from 'node:assert/strict';
import test from 'node:test';
import { runSpawn } from '../../src/host/spawn.js';
import { watchSpawnOutputUsage } from '../../src/host/spawn-usage.js';

const agent = { session: { header: { id: 'parent-session' } } };
const model = { provider: 'fixture', model: 'fixture' };
function harness() {
  const callbacks = new Set();
  return {
    callbacks,
    ctx: {
      on(name, callback) {
        assert.equal(name, 'session/event');
        callbacks.add(callback);
        return () => callbacks.delete(callback);
      },
    },
    emit(id, outputTokens, parentSession = 'parent-session', type = 'assistant/message') {
      for (const callback of callbacks)
        callback(
          { header: { id, parentSession } },
          {
            type,
            data: { usage: { outputTokens, inputTokens: 90 }, message: 'must not enter usage' },
          },
        );
    },
  };
}

test('output counters isolate concurrent children and report partial observations as counts', () => {
  const host = harness();
  const a = watchSpawnOutputUsage(host.ctx, agent);
  const b = watchSpawnOutputUsage(host.ctx, agent);
  assert.notEqual(a.childId, b.childId);
  host.emit('parent-session', 100);
  host.emit(a.childId, 100, 'another-parent');
  host.emit(a.childId, 100, 'parent-session', 'tool/result');
  host.emit(a.childId, 0);
  host.emit(a.childId, 7);
  host.emit(a.childId, undefined);
  host.emit(a.childId, '9');
  host.emit(a.childId, -1);
  host.emit(b.childId, 90);
  assert.deepEqual(a.read(a.childId), {
    source: 'child_assistant_messages',
    output_tokens_observed: 7,
    assistant_messages_observed: 5,
    messages_reporting_output_tokens: 2,
  });
  assert.equal(a.read(b.childId), undefined);
  assert.equal(b.read(b.childId).output_tokens_observed, 90);
  a.close();
  b.close();
  assert.equal(host.callbacks.size, 0);
});

test('missing or overflowing counts are not reported as zero', () => {
  const host = harness();
  const watcher = watchSpawnOutputUsage(host.ctx, agent);
  host.emit(watcher.childId, undefined);
  assert.equal(watcher.read(watcher.childId), undefined);
  host.emit(watcher.childId, 0);
  assert.equal(watcher.read(watcher.childId).output_tokens_observed, 0);
  host.emit(watcher.childId, Number.MAX_SAFE_INTEGER);
  host.emit(watcher.childId, 1);
  assert.equal(watcher.read(watcher.childId), undefined);
  watcher.close();
});

for (const fail of [false, true]) {
  test(`Spawn installs usage observer before start and removes it after ${fail ? 'rejection' : 'receipt'}`, async () => {
    const host = harness();
    host.ctx.subagents = {
      getProvider: () => ({ capabilities: { depthLimit: true } }),
      async startActivation({ childId }) {
        assert.equal(host.callbacks.size, 1);
        host.emit(childId, 23);
        if (fail) throw new Error('synthetic rejection');
        return { childId, result: Promise.resolve({ stopReason: 'completed' }) };
      },
    };
    const promise = runSpawn(host.ctx, {
      agent,
      route: model,
      parent: model,
      label: 'probe',
      prompt: [],
    });
    if (fail) await assert.rejects(promise, { code: 'READER_FAILED' });
    else assert.equal((await promise).usage.output_tokens_observed, 23);
    assert.equal(host.callbacks.size, 0);
  });
}
