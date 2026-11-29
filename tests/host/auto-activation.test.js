import test from 'node:test';
import assert from 'node:assert/strict';
import { apply } from '../../src/host/plugin.js';

const DRAW = 'Please draw this schematic';
const CHAT = 'What is an RC filter?';
const text = (value) => ({ type: 'text', text: value });
const user = (value = DRAW, id = 'input-1') => ({
  id,
  role: 'user',
  source: { kind: 'user' },
  content: [text(value)],
});
const forbidden = () => assert.fail('routing must not read providers or Session history');
const makeAgent = () => ({
  id: 'shared-id',
  get model() {
    return forbidden();
  },
  session: { snapshotEvents: forbidden },
});

function host(config = {}) {
  const events = new Map();
  const tools = new Map();
  const commands = new Map();
  const sections = new Map();
  const noop = () => {};
  apply(
    {
      effect: (register) => register(),
      on(name, handler, { prepend } = {}) {
        const listeners = events.get(name) ?? [];
        if (prepend) listeners.unshift({ handler, prepend });
        else listeners.push({ handler, prepend });
        events.set(name, listeners);
        return noop;
      },
      tools: {
        register(definition, options) {
          tools.set(definition.name, { definition, options });
          return noop;
        },
      },
      commands: {
        register(definition) {
          commands.set(definition.name, definition);
          return noop;
        },
      },
      systemPrompt: {
        section(section) {
          sections.set(section.name, section);
          return noop;
        },
      },
      get llm() {
        return forbidden();
      },
      get sessionController() {
        return forbidden();
      },
    },
    config,
  );

  const heavy = tools.get('schematic');
  const prompt = sections.get('schematic:gate');
  assert.ok(heavy, 'schematic tool registered');
  assert.ok(prompt, 'schematic prompt section registered');

  function emit(name, ...args) {
    for (const { handler } of events.get(name) ?? []) handler(...args);
  }

  return {
    claim(agent, message, turn = 1) {
      emit('agent/inbox/claimed', { agent, message, turn });
    },
    end(agent, turn = 1) {
      emit('session/event', agent.session, { type: 'turn/end', data: { turn } });
    },
    status(agent, status) {
      emit('agent/status', { agent, status });
    },
    dispose(agent) {
      emit('agent/disposed', { agent });
    },
    async preStep(payload, decision = { kind: 'enter', messages: payload.messages }) {
      const listeners = events.get('agent/pre-step') ?? [];
      assert.equal(listeners.length, 1, 'one schematic pre-step listener');
      const [{ handler, prepend }] = listeners;
      assert.equal(prepend, true, 'pre-step must wrap the downstream waterfall');
      let calls = 0;
      const result = await handler(payload, async () => {
        calls += 1;
        return decision;
      });
      assert.equal(calls, 1, 'delegate to downstream exactly once');
      assert.equal(result, decision, 'preserve the final decision and its messages by identity');
    },
    visible(agent, signal) {
      return heavy.options.when({ agent, signal });
    },
    prompt(agent) {
      return prompt.text({ agent });
    },
    assertInactive(agent, signal) {
      assert.equal(this.visible(agent, signal), false, 'heavy tool is absent');
      assert.equal(this.prompt(agent), '', 'schematic prompt is absent');
    },
    async assertInactiveExecutor(agent, signal) {
      // Simulate dispatch through the first-step tool set already resolved before pre-step.
      const result = await heavy.definition.execute({ action: 'examples' }, { agent, signal });
      assert.equal(result.ok, false);
      assert.equal(result.error.code, 'SCHEMATIC_INACTIVE');
    },
    async command(action, agent, signal) {
      const response = await commands.get('schematic').handler({
        agent,
        signal,
        rawInput: JSON.stringify({ action }),
      });
      assert.equal(response.kind, 'success');
      return JSON.parse(response.text);
    },
  };
}

function turn(agent, messages, signal, coordinates = {}) {
  return { agent, messages, signal, turn: 1, step: 1, ...coordinates };
}

for (const request of [DRAW, '请绘制这张电路原理图']) {
  test(`auto exposes the first proposed step and continuation: ${request}`, async () => {
    const plugin = host();
    const agent = makeAgent();
    const other = makeAgent(); // distinct Agent object and Session, same public ID
    const { signal } = new AbortController();
    const input = user(request);
    plugin.assertInactive(agent, signal);
    plugin.claim(agent, input);
    assert.equal(plugin.visible(agent, signal), true, 'tools resolve before pre-step in rc.5');
    assert.match(
      plugin.prompt(agent),
      /schematic workbench/i,
      'prompt also assembles before pre-step',
    );
    await plugin.assertInactiveExecutor(agent, signal);
    await plugin.preStep(turn(agent, [input], signal));
    assert.match(plugin.prompt(agent), /schematic workbench/i);
    plugin.assertInactive(other, signal);
    await plugin.assertInactiveExecutor(other, signal);

    assert.equal(plugin.visible(agent, signal), true, 'continuation has no new input claim');
    await plugin.preStep(turn(agent, [], signal, { step: 2 }));
    assert.match(plugin.prompt(agent), /schematic workbench/i);
  });
}

for (const header of [
  { origin: 'subagent' },
  { parentSession: 'parent' },
  { delegationDepth: 1 },
]) {
  test(`delegated Session cannot obtain auto lease through a user-tagged input: ${Object.keys(header)[0]}`, async () => {
    const plugin = host();
    const agent = makeAgent();
    agent.session.header = Object.freeze(header);
    const { signal } = new AbortController();
    const input = user();
    plugin.claim(agent, input);
    plugin.assertInactive(agent, signal);
    await plugin.preStep(turn(agent, [input], signal));
    await plugin.assertInactiveExecutor(agent, signal);
    assert.equal((await plugin.command('activate', agent, signal)).ok, true);
    assert.equal(plugin.visible(agent, signal), true, 'explicit bypass remains a separate policy');
  });
}

test('an independent seeded Session still accepts direct intent', () => {
  const plugin = host();
  const agent = makeAgent();
  agent.session.header = Object.freeze({ isSeeded: true, delegationDepth: 0 });
  const { signal } = new AbortController();
  plugin.claim(agent, user());
  assert.equal(plugin.visible(agent, signal), true);
});

const { source: _source, ...noSource } = user();
for (const [label, input] of [
  ['plain chat', user(CHAT)],
  ['negated English', user("Please don't draw this schematic")],
  ['negated Chinese', user('请不要绘制这张电路原理图')],
  ['injected runtime context', { ...user(), source: { kind: 'runtime-context' } }],
  ['missing source', noSource],
  [
    'image without direct text',
    {
      ...user(),
      content: [{ type: 'image', attachment: { attachmentId: 'image-1', mediaType: 'image/png' } }],
    },
  ],
]) {
  test(`auto keeps the heavy tool and prompt hidden for ${label}`, async () => {
    const plugin = host();
    const agent = makeAgent();
    const { signal } = new AbortController();
    plugin.claim(agent, input);
    plugin.assertInactive(agent, signal);
    await plugin.preStep(turn(agent, [input], signal));
    plugin.assertInactive(agent, signal);
  });
}

for (const [label, original, decision, originallyVisible] of [
  ['discarded input', user(), { kind: 'enter', messages: [] }, true],
  ['downstream rejection', user(), { kind: 'reject' }, true],
  [
    'direct input rewritten to chat',
    user(),
    { kind: 'enter', messages: [user(CHAT)], startsRequestSeries: true },
    true,
  ],
  [
    'plain input rewritten to direct intent',
    user(CHAT),
    { kind: 'enter', messages: [user()] },
    false,
  ],
  [
    'direct input replaced by injected context',
    user(),
    { kind: 'enter', messages: [{ ...user(), source: { kind: 'runtime-context' } }] },
    true,
  ],
  [
    'direct input replaced by a different user message',
    user(),
    { kind: 'enter', messages: [user(DRAW, 'replacement')] },
    true,
  ],
]) {
  test(`auto fails closed for ${label}`, async () => {
    const plugin = host();
    const agent = makeAgent();
    const { signal } = new AbortController();
    plugin.claim(agent, original);
    assert.equal(plugin.visible(agent, signal), originallyVisible);
    await plugin.preStep(turn(agent, [original], signal), decision);
    plugin.assertInactive(agent, signal);
    await plugin.assertInactiveExecutor(agent, signal);
  });
}

for (const clear of ['abort', 'idle', 'turn end', 'new turn', 'dispose']) {
  test(`auto releases the workbench on ${clear}`, async () => {
    const plugin = host();
    const agent = makeAgent();
    const controller = new AbortController();
    const input = user();
    plugin.claim(agent, input);
    await plugin.preStep(turn(agent, [input], controller.signal));
    assert.equal(plugin.visible(agent, controller.signal), true);
    assert.match(plugin.prompt(agent), /schematic workbench/i);

    const next = new AbortController();
    if (clear === 'abort') controller.abort();
    if (clear === 'idle') {
      plugin.status(agent, 'running');
      assert.equal(plugin.visible(agent, controller.signal), true, 'running is not idle');
      plugin.status(agent, 'idle');
    }
    if (clear === 'turn end') {
      plugin.end(makeAgent());
      plugin.end(agent, 0);
      assert.equal(
        plugin.visible(agent, controller.signal),
        true,
        'only the same Session/turn clears',
      );
      plugin.end(agent);
    }
    if (clear === 'new turn') {
      const chat = user(CHAT, 'input-2');
      plugin.claim(agent, chat, 2);
      plugin.assertInactive(agent, next.signal);
      await plugin.preStep(turn(agent, [chat], next.signal, { turn: 2 }));
    }
    if (clear === 'dispose') plugin.dispose(agent);
    plugin.assertInactive(agent, next.signal);
    await plugin.assertInactiveExecutor(agent, next.signal);
  });
}

for (const activation of ['off', 'explicit']) {
  test(`${activation} mode does not auto-route direct input`, async () => {
    const plugin = host({ activation });
    const agent = makeAgent();
    const { signal } = new AbortController();
    const input = user();
    plugin.claim(agent, input);
    plugin.assertInactive(agent, signal);
    await plugin.preStep(turn(agent, [input], signal));
    plugin.assertInactive(agent, signal);
  });
}

for (const activation of ['auto', 'explicit']) {
  test(`/schematic activate remains persistent across turns in ${activation} mode`, async () => {
    const plugin = host({ activation });
    const agent = makeAgent();
    const controller = new AbortController();
    const input = user(CHAT);
    const activated = await plugin.command('activate', agent, controller.signal);
    assert.equal(activated.ok, true);
    assert.equal(activated.data.active, true);

    plugin.claim(agent, input);
    await plugin.preStep(turn(agent, [input], controller.signal));
    plugin.end(agent);
    plugin.status(agent, 'idle');
    controller.abort();
    const next = new AbortController();
    const chat = user(CHAT, 'input-2');
    plugin.claim(agent, chat, 2);
    await plugin.preStep(turn(agent, [chat], next.signal, { turn: 2 }));
    assert.equal(plugin.visible(agent, next.signal), true);
    assert.match(plugin.prompt(agent), /schematic workbench/i);

    const deactivated = await plugin.command('deactivate', agent, next.signal);
    assert.equal(deactivated.ok, true);
    plugin.assertInactive(agent, next.signal);
  });
}
