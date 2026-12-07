import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createWorkbench } from '../../src/client/workbench.js';
import { zh } from '../../src/client/locales.js';

/**
 * Focused client harness: a fake Host that only records command requests.
 * These tests cover the client contract (confirm, then render with the grant);
 * they are not Host or runner integration tests.
 */

const IR = Object.freeze({ schema_version: '0.4.0', components: [] });
const GRANT = Object.freeze({
  token: 'a'.repeat(64),
  nonce: 'nonce-1',
  expires_at: 4102444800000, // 2100-01-01T00:00:00.000Z
  source_sha256: 'b'.repeat(64),
  topology_fingerprint: 'c'.repeat(64),
  backend: 'schemdraw',
  timeout_ms: 30000,
});
const EXPIRED_GRANT = Object.freeze({ ...GRANT, expires_at: 1000000000000 });

const DEFAULT_SESSIONS = {
  byId: { first: { title: 'First' }, second: { title: 'Second' } },
};

function t(key) {
  // Keep control labels as stable keys for the harness, but render the
  // execution/error copy users actually see.
  if (!key.startsWith('execution') && !key.startsWith('error.')) return key;
  return zh[key] ?? key;
}

function fakeCommands(respond = () => ({ ok: true, data: { grant: GRANT } })) {
  const calls = [];
  const pending = [];
  const commands = {
    execute(session, request, attachments) {
      calls.push({ session, request, attachments });
      const promise = Promise.resolve(respond(request, calls.length));
      pending.push(promise);
      return promise;
    },
  };
  return { commands, calls, pending };
}

function fakeReact() {
  let cursor = 0;
  let dirty = false;
  let effects = [];
  const hooks = [];
  const React = {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
    useState(initial) {
      const index = cursor++;
      if (!(index in hooks)) hooks[index] = initial;
      return [
        hooks[index],
        (action) => {
          const next = typeof action === 'function' ? action(hooks[index]) : action;
          if (!Object.is(hooks[index], next)) dirty = true;
          hooks[index] = next;
        },
      ];
    },
    useEffect(effect, deps) {
      const index = cursor++;
      const prev = hooks[index];
      if (!prev || deps.some((value, position) => !Object.is(value, prev[position]))) {
        hooks[index] = deps;
        effects.push(effect);
      }
    },
    useMemo: (callback) => callback(),
    useCallback(callback, deps) {
      const index = cursor++;
      const prev = hooks[index];
      if (!prev || deps.some((value, position) => !Object.is(value, prev.deps[position]))) {
        hooks[index] = { callback, deps };
      }
      return hooks[index].callback;
    },
    useRef(initial) {
      const index = cursor++;
      return (hooks[index] ??= { current: initial });
    },
  };
  return {
    React,
    reset() {
      cursor = 0;
      dirty = false;
      effects = [];
    },
    isDirty: () => dirty,
    takeEffects() {
      const run = effects;
      effects = [];
      return run;
    },
  };
}

function gatherText(value) {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(gatherText).join('');
  if (value !== null && typeof value === 'object' && value.type) {
    return gatherText(value.children);
  }
  return '';
}

function panel({ respond, sessions = DEFAULT_SESSIONS, commands } = {}) {
  const fake = commands === undefined ? fakeCommands(respond) : null;
  const transport = commands === undefined ? fake.commands : commands;
  const react = fakeReact();
  const Workbench = createWorkbench({ React: react.React, commands: transport }).Workbench;
  let tree;

  function render() {
    for (let i = 0; i < 12; i++) {
      react.reset();
      tree = Workbench({ useSessions: () => sessions, t });
      for (const effect of react.takeEffects()) effect();
      if (!react.isDirty()) return;
    }
    assert.fail('Workbench did not settle');
  }

  function* nodes(value) {
    if (Array.isArray(value)) {
      for (const item of value) yield* nodes(item);
    } else if (value !== null && typeof value === 'object' && value.type) {
      yield value;
      yield* nodes(value.children);
    }
  }

  function get(key, value) {
    return [...nodes(tree)].find((node) => node.props[key] === value);
  }

  function change(key, label, value) {
    const input = get(key, label);
    assert.ok(input, label);
    input.props.onChange({ target: { value } });
    render();
  }

  async function flush() {
    for (let i = 0; i < 6; i++) await new Promise((resolve) => setImmediate(resolve));
    if (fake !== null) {
      while (fake.pending.length > 0) await Promise.allSettled(fake.pending.splice(0));
    }
    for (let i = 0; i < 6; i++) await new Promise((resolve) => setImmediate(resolve));
    render();
  }

  function press(action) {
    const button = get('data-action', action);
    assert.ok(button, action);
    assert.notEqual(button.props.disabled, true, action);
    button.props.onClick();
    render();
    return button;
  }

  render();
  return {
    calls: fake?.calls ?? [],
    pending: fake?.pending ?? [],
    click: async (action) => {
      press(action);
      await flush();
    },
    press,
    flush,
    get,
    fill: (label, value) => change('aria-label', label, value),
    change,
    render,
  };
}

test('执行后端渲染先申请授权并展示绑定的后端、源码、拓扑与过期时间', async () => {
  const ui = panel();
  ui.fill('editor', JSON.stringify(IR));
  ui.change('id', 'ses-backend', 'schemdraw');
  assert.equal(ui.get('data-action', 'render_execute').props.disabled, false);

  await ui.click('render_execute');

  assert.deepEqual(
    ui.calls.map(({ request }) => request.action),
    ['confirm_execution'],
  );
  assert.deepEqual(ui.calls[0].request, {
    action: 'confirm_execution',
    ir: IR,
    options: { backend: 'schemdraw' },
  });
  assert.equal(ui.calls[0].session, 'first');

  const dialog = ui.get('data-execution', 'ready');
  assert.ok(dialog, 'grant dialog');
  const text = JSON.stringify(dialog);
  for (const fact of [
    GRANT.backend,
    GRANT.source_sha256,
    GRANT.topology_fingerprint,
    '2100-01-01T00:00:00.000Z',
  ]) {
    assert.ok(text.includes(fact), fact);
  }
  assert.equal(ui.get('data-action', 'execution_confirm').props.disabled, false);
  assert.notEqual(ui.get('data-action', 'execution_cancel').props.disabled, true);
  // The confirm step alone never executed the backend.
  assert.equal(ui.calls.length, 1);
});

test('确认执行把整块 grant 放进同一个 render_execute 请求，并冻结确认时的选择', async () => {
  const ui = panel();
  ui.fill('editor', JSON.stringify(IR));
  ui.change('id', 'ses-backend', 'schemdraw');
  await ui.click('render_execute');
  // Freeze the confirmed selection: changing the form must not change the grant request.
  ui.change('id', 'ses-backend', 'circuitikz');
  await ui.click('execution_confirm');

  assert.deepEqual(
    ui.calls.map(({ request }) => request.action),
    ['confirm_execution', 'render_execute'],
  );
  const renderRequest = ui.calls[1].request;
  assert.deepEqual(renderRequest.ir, IR);
  assert.deepEqual(renderRequest.options, { backend: 'schemdraw', grant: GRANT });
  assert.equal(Object.hasOwn(renderRequest.options, 'facts'), false);
  assert.equal(ui.get('data-execution', 'ready'), undefined);

  // A second run must ask for a fresh grant and must not reuse the used one.
  await ui.click('render_execute');
  assert.deepEqual(
    ui.calls.map(({ request }) => request.action),
    ['confirm_execution', 'render_execute', 'confirm_execution'],
  );
});

test('取消授权对话框显示明确文案且不发渲染请求', async () => {
  const ui = panel();
  ui.fill('editor', JSON.stringify(IR));
  await ui.click('render_execute');
  await ui.click('execution_cancel');

  assert.deepEqual(
    ui.calls.map(({ request }) => request.action),
    ['confirm_execution'],
  );
  assert.equal(ui.get('data-execution', 'ready'), undefined);
  const note = ui.get('data-execution-note', 'canceled');
  assert.ok(note);
  assert.equal(gatherText(note), zh.executionCanceled);
  await ui.flush();
  assert.equal(ui.calls.length, 1);
});

test('授权失败显示错误码与文案，并且不执行后端', async () => {
  const ui = panel({
    respond: () => ({
      ok: false,
      error: { code: 'RUNNER_UNAVAILABLE', message: 'runner socket is missing' },
    }),
  });
  ui.fill('editor', JSON.stringify(IR));
  await ui.click('render_execute');

  assert.deepEqual(
    ui.calls.map(({ request }) => request.action),
    ['confirm_execution'],
  );
  const dialog = ui.get('data-execution', 'error');
  assert.ok(dialog);
  const text = gatherText(dialog);
  assert.ok(text.includes(zh['error.RUNNER_UNAVAILABLE']), text);
  assert.ok(text.includes('RUNNER_UNAVAILABLE'), text);
  assert.equal(ui.get('data-action', 'execution_confirm'), undefined);
  assert.equal(ui.get('data-action', 'execution_renew').props.disabled, false);
});

test('confirm_execution 返回不含 grant 的结果时关闭执行路径', async () => {
  const ui = panel({ respond: () => ({ ok: true, data: {} }) });
  ui.fill('editor', JSON.stringify(IR));
  await ui.click('render_execute');

  const text = gatherText(ui.get('data-execution', 'error'));
  assert.ok(text.includes(zh['error.EXECUTION_GRANT_INVALID']), text);
  assert.deepEqual(
    ui.calls.map(({ request }) => request.action),
    ['confirm_execution'],
  );
});

test('过期授权显示提示、禁用确认按钮且只能重新申请', async () => {
  const ui = panel({ respond: () => ({ ok: true, data: { grant: EXPIRED_GRANT } }) });
  ui.fill('editor', JSON.stringify(IR));
  await ui.click('render_execute');

  const dialog = ui.get('data-execution', 'ready');
  assert.ok(gatherText(dialog).includes(zh.executionExpired));
  assert.equal(ui.get('data-action', 'execution_confirm').props.disabled, true);
  await ui.click('execution_renew');
  assert.deepEqual(
    ui.calls.map(({ request }) => request.action),
    ['confirm_execution', 'confirm_execution'],
  );
});

test('无会话或命令通道不可用时执行按钮保持禁用', () => {
  const empty = panel({ sessions: { byId: {} } });
  assert.equal(empty.get('data-action', 'render_execute').props.disabled, true);

  const noCommands = panel({ commands: {} });
  assert.equal(noCommands.get('data-action', 'render_execute').props.disabled, true);
});

test('取消等待中的授权后，迟到的 grant 不能打开对话框', async () => {
  const gate = Promise.withResolvers();
  const ui = panel({ respond: () => gate.promise });
  ui.fill('editor', JSON.stringify(IR));
  ui.press('render_execute');
  assert.ok(ui.get('data-execution', 'asking'));
  assert.equal(ui.calls.length, 1);
  ui.press('execution_cancel');
  assert.equal(ui.get('data-execution', 'asking'), undefined);

  gate.resolve({ ok: true, data: { grant: GRANT } });
  await ui.flush();
  assert.equal(ui.get('data-execution', 'ready'), undefined);
  assert.equal(ui.calls.length, 1);
});

test('等待授权时切换会话或编辑 IR 都会作废这次授权', async () => {
  const gate = Promise.withResolvers();
  const ui = panel({ respond: () => gate.promise });
  ui.fill('editor', JSON.stringify(IR));
  ui.press('render_execute');
  ui.fill('session', 'second');
  gate.resolve({ ok: true, data: { grant: GRANT } });
  await ui.flush();
  assert.equal(ui.get('data-execution', 'ready'), undefined);
  assert.equal(ui.calls.length, 1);

  const second = panel();
  second.fill('editor', JSON.stringify(IR));
  await second.click('render_execute');
  assert.ok(second.get('data-execution', 'ready'));
  second.fill('editor', JSON.stringify({ schema_version: '0.4.0' }));
  assert.equal(second.get('data-execution', 'ready'), undefined);
  assert.deepEqual(
    second.calls.map(({ request }) => request.action),
    ['confirm_execution'],
  );
});

test('授权后渲染失败仍按 Host 错误码显示文案', async () => {
  const ui = panel({
    respond: ({ action }) =>
      action === 'confirm_execution'
        ? { ok: true, data: { grant: GRANT } }
        : {
            ok: false,
            error: { code: 'RENDER_AUTH_EXPIRED', message: 'grant expired in the Host' },
          },
  });
  ui.fill('editor', JSON.stringify(IR));
  await ui.click('render_execute');
  await ui.click('execution_confirm');

  const alert = ui.get('role', 'alert');
  assert.ok(alert);
  const text = gatherText(alert);
  assert.ok(text.includes(zh['error.RENDER_AUTH_EXPIRED']), text);
  assert.ok(text.includes('RENDER_AUTH_EXPIRED'), text);
  assert.deepEqual(
    ui.calls.map(({ request }) => request.action),
    ['confirm_execution', 'render_execute'],
  );
});
