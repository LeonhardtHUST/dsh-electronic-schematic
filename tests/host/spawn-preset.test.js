import assert from 'node:assert/strict';
import test from 'node:test';
import { runSpawn } from '../../src/host/spawn.js';
import { apply as childPolicy } from '../../src/policies/child-policy.js';

// Local fakes only: no Host, provider, filesystem, or child process is started.
const ROUTE = { provider: 'p', model: 'vision' };
const PARENT = { provider: 'p', model: 'vision', reasoningEffort: null };
const AGENT = { id: 'agent-1', session: { header: { id: 'agent-1' } } };

function host({ presets, bound = 'schematic-reader-restricted', childExists = true } = {}) {
  const state = { starts: 0, disposals: 0 };
  const ctx = {
    agentPresets: presets,
    agents: childExists ? { get: () => ({ ctx: { scoped: true } }) } : { get: () => undefined },
    subagents: {
      getProvider: () => ({
        capabilities: { depthLimit: true, agentOptions: true, agentPreset: true },
      }),
      async startActivation() {
        state.starts += 1;
        return {
          childId: 'child-1',
          name: 'reader',
          result: Promise.resolve({ stopReason: 'completed', output: [] }),
          dispose: async () => {
            state.disposals += 1;
          },
        };
      },
    },
    on: () => () => {},
  };
  return { ctx, state, bound };
}

const registry = (ids, { bound } = {}) => ({
  inspectCompositions: () => ids.map((id) => ({ id, rows: [] })),
  composedPreset: () => bound,
});

async function start(ctx, presetId) {
  return runSpawn(ctx, {
    agent: AGENT,
    prompt: [{ type: 'text', text: 'task' }],
    route: ROUTE,
    parent: PARENT,
    presetId,
    label: 'schematic-reader',
  });
}

test('a configured preset never starts when the Host has no preset service', async () => {
  const { ctx, state } = host({ presets: undefined });
  await assert.rejects(start(ctx, 'schematic-reader-restricted'), {
    code: 'SPAWN_PRESET_UNAVAILABLE',
  });
  assert.equal(state.starts, 0);
});

test('an unregistered or broken preset refuses before any child exists', async () => {
  const absent = host({ presets: registry([]) });
  await assert.rejects(start(absent.ctx, 'schematic-reader-restricted'), {
    code: 'SPAWN_PRESET_UNAVAILABLE',
  });
  assert.equal(absent.state.starts, 0);

  const broken = host({
    presets: {
      inspectCompositions: () => [{ id: 'schematic-reader-restricted', broken: 'import failed' }],
      composedPreset: () => 'schematic-reader-restricted',
    },
  });
  await assert.rejects(start(broken.ctx, 'schematic-reader-restricted'), {
    code: 'SPAWN_PRESET_UNAVAILABLE',
  });
  assert.equal(broken.state.starts, 0);
});

test('a child that binds another or no preset is disposed instead of running', async () => {
  for (const bound of [undefined, 'standard']) {
    const { ctx, state } = host({
      presets: registry(['schematic-reader-restricted'], { bound }),
    });
    await assert.rejects(start(ctx, 'schematic-reader-restricted'), {
      code: 'SPAWN_PRESET_UNAVAILABLE',
    });
    assert.equal(state.starts, 1);
    assert.equal(state.disposals, 1);
  }
});

test('a child bound to the configured preset starts normally', async () => {
  const { ctx, state } = host({
    presets: registry(['schematic-reader-restricted'], { bound: 'schematic-reader-restricted' }),
  });
  const { result } = await start(ctx, 'schematic-reader-restricted');
  assert.equal(result.stopReason, 'completed');
  assert.equal(state.starts, 1);
  assert.equal(state.disposals, 0);
});

test('an unconfigured preset keeps the previous behaviour without a preset service', async () => {
  const { ctx, state } = host({ presets: undefined });
  const { result } = await start(ctx, null);
  assert.equal(result.stopReason, 'completed');
  assert.equal(state.starts, 1);
});

test('the shipped child policy denies every tool through the Host restriction API', () => {
  const restrictions = [];
  const effects = [];
  const ctx = {
    tools: {
      restrict(filter) {
        restrictions.push(filter);
        return () => {};
      },
    },
    effect(register) {
      effects.push(register);
      return () => {};
    },
  };
  childPolicy(ctx);
  assert.equal(effects.length, 1);
  assert.deepEqual(restrictions, []);
  effects[0]();
  assert.deepEqual(restrictions, [{ allow: [] }]);
  assert.equal(childPolicy.length, 1);
});
