import assert from 'node:assert/strict';
import test from 'node:test';
import { runSpawn } from '../../src/host/spawn.js';

const model = { provider: 'fixture', model: 'fixture' };
const childOutput = { stopReason: 'completed', output: [{ type: 'text', text: 'late result' }] };

function fixture(t, startActivation) {
  const controller = new AbortController();
  const listeners = new Set();
  const ctx = {
    on(name, callback) {
      assert.equal(name, 'session/event');
      listeners.add(callback);
      return () => listeners.delete(callback);
    },
    subagents: {
      getProvider: () => ({ capabilities: { depthLimit: true } }),
      startActivation,
    },
  };
  const run = () =>
    runSpawn(ctx, {
      agent: { session: { header: { id: 'parent-session' } } },
      signal: controller.signal,
      prompt: [],
      route: model,
      parent: model,
      label: 'fixture',
    });
  t.after(() => assert.equal(listeners.size, 0, 'always release the usage observer'));
  return { controller, run };
}

const canceled = { code: 'ABORTED', message: 'operation was cancelled' };

test('already-aborted Spawn never calls the provider', async (t) => {
  let calls = 0;
  const { controller, run } = fixture(t, () => {
    calls++;
    throw new Error('Unexpected dispatch');
  });
  controller.abort('fixture reason stays private');
  await assert.rejects(run(), canceled);
  assert.equal(calls, 0);
});

for (const kind of ['completion', 'rejection']) {
  test(`Spawn published after abort disposes the activation and consumes its late ${kind}`, async (t) => {
    const launch = Promise.withResolvers();
    const result = Promise.withResolvers();
    let disposed = 0;
    const { controller, run } = fixture(t, () => launch.promise);
    const pending = run();
    controller.abort();
    launch.resolve({
      result: result.promise,
      async dispose() {
        disposed++;
        if (kind === 'completion') result.resolve(childOutput);
        else result.reject(new Error('late rejection'));
      },
    });
    await assert.rejects(pending, canceled);
    assert.equal(disposed, 1);
  });
}

test('abort wins a completion race after the activation has returned', async (t) => {
  const result = Promise.withResolvers();
  const { controller, run } = fixture(t, async () => ({
    result: result.promise,
    async dispose() {
      disposed++;
    },
  }));
  let disposed = 0;
  const pending = run();
  // runSpawn's continuation registers onAbort before these awaited microtasks.
  await Promise.resolve();
  await Promise.resolve();
  result.resolve(childOutput);
  controller.abort();
  await assert.rejects(pending, canceled);
  assert.equal(disposed, 1);
});
