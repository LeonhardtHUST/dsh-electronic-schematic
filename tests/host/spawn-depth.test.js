import assert from 'node:assert/strict';
import test from 'node:test';
import { runSpawn } from '../../src/host/spawn.js';

const parent = Object.freeze({ provider: 'fixture', model: 'fixture' });
const options = {
  route: parent,
  parent,
  agent: { id: 'fixture-parent' },
  signal: new AbortController().signal,
  prompt: [{ type: 'text', text: 'Synthetic job' }],
  label: 'fixture-job',
};

for (const [capabilities, unavailableCode] of [
  [{}, 'READER_UNAVAILABLE'],
  [{ depthLimit: false }, 'ROLE_UNAVAILABLE'],
]) {
  test(`${unavailableCode}: no Spawn call without depth-limit capability`, async () => {
    const ctx = {
      subagents: {
        getProvider: () => ({ capabilities }),
        startActivation: () => assert.fail('Must not dispatch without the native depth gate'),
      },
    };
    await assert.rejects(() => runSpawn(ctx, { ...options, unavailableCode }), {
      code: unavailableCode,
      message: 'the spawn provider cannot enforce a delegation depth limit',
    });
  });
}

test('shared Spawn helper supplies the host an absolute one-level cap', async () => {
  const result = { stopReason: 'completed', output: [] };
  let called = 0;
  const ctx = {
    subagents: {
      getProvider: () => ({ capabilities: { depthLimit: true } }),
      async startActivation(spec) {
        called++;
        assert.equal(spec.maxDepth, 1);
        assert.equal(spec.parent, options.agent);
        assert.equal(spec.signal, options.signal);
        return { result: Promise.resolve(result) };
      },
    },
  };
  assert.deepEqual(await runSpawn(ctx, options), { result, usage: undefined });
  assert.equal(called, 1);
});
