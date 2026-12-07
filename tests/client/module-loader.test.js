import assert from 'node:assert/strict';
import { test } from 'node:test';

function fakeReact() {
  return {
    createElement(type, props, ...children) {
      return { type, props: props ?? {}, children };
    },
    useState(initial) {
      return [typeof initial === 'function' ? initial() : initial, () => {}];
    },
    useEffect() {},
    useMemo(factory) {
      return factory();
    },
    useCallback(callback) {
      return callback;
    },
    useRef(initial) {
      return { current: initial };
    },
  };
}

function fakeCtx() {
  const effects = [];
  const locales = [];
  const slots = [];
  const ctx = {
    effect(callback, label) {
      effects.push(label);
      const dispose = callback();
      return typeof dispose === 'function' ? dispose : () => {};
    },
    locale: {
      register(namespace, dictionaries) {
        locales.push({ namespace, dictionaries });
        return () => {};
      },
      bind(namespace) {
        return (key) => `t:${namespace}:${key}`;
      },
      subscribe() {
        return () => {};
      },
    },
    slots: {
      inject(name, callback) {
        return callback();
      },
      register(options, component) {
        slots.push({ options, component });
        return () => {};
      },
    },
    remote: {
      commands: {
        async execute() {
          return {
            ok: true,
            value: { result: { kind: 'success', text: '{"ok":true,"data":{}}' } },
          };
        },
      },
    },
  };
  return { ctx, effects, locales, slots };
}

test('ModuleLoader 注册 lazy factory，id 为包名', async () => {
  let registration;
  globalThis.window = {
    __ModuleLoader__: {
      load(value) {
        registration = value;
      },
    },
  };
  const url = new URL('../../src/client/index.js', import.meta.url).href;
  await import(`${url}?loader-contract=${Date.now()}`);
  assert.equal(registration.id, 'dsh-electronic-schematic');
  assert.equal(typeof registration.factory, 'function');
  const requested = [];
  const plugin = registration.factory((id) => {
    requested.push(id);
    return fakeReact();
  });
  assert.deepEqual(requested, ['react']);
  assert.deepEqual(plugin.inject, ['slots', 'locale', 'remote', 'remote.commands']);
  assert.equal(typeof plugin.apply, 'function');
});

test('apply 注册双语 locale、main keyed 与 sidebar.panellist', async () => {
  let registration;
  globalThis.window = {
    __ModuleLoader__: {
      load(value) {
        registration = value;
      },
    },
  };
  const url = new URL('../../src/client/index.js', import.meta.url).href;
  await import(`${url}?apply-contract=${Date.now()}`);
  const plugin = registration.factory(() => fakeReact());
  const { ctx, effects, locales, slots } = fakeCtx();
  plugin.apply(ctx);

  assert.deepEqual(effects, ['dsh-electronic-schematic: locale dictionaries']);
  assert.equal(locales.length, 1);
  assert.equal(locales[0].namespace, 'schematic-workbench');
  const dictionaries = locales[0].dictionaries;
  assert.deepEqual(Object.keys(dictionaries).sort(), ['en', 'zh']);
  assert.deepEqual(
    Object.keys(dictionaries.zh).sort(),
    Object.keys(dictionaries.en).sort(),
    '中英文字典键必须一一对应',
  );
  assert.equal(dictionaries.zh.title, '原理图工作台');
  assert.equal(dictionaries.en.title, 'Schematic workbench');
  assert.match(dictionaries.zh.allowBackendExecution, /允许后端执行/u);
  assert.match(dictionaries.zh.backendExecutionWarning, /高风险/u);
  assert.match(dictionaries.en.allowBackendExecution, /Allow backend execution/u);
  assert.match(dictionaries.en.backendExecutionWarning, /High risk/u);
  assert.match(dictionaries.zh.executionConfirmTitle, /确认后端执行/u);
  assert.match(dictionaries.en.executionConfirmTitle, /Confirm backend execution/u);
  assert.match(dictionaries.zh.executionCanceled, /已取消执行/u);
  assert.match(dictionaries.en.executionCanceled, /Canceled/u);
  assert.match(dictionaries.zh['error.EXECUTION_GRANT_INVALID'], /授权/u);
  assert.match(dictionaries.en['error.EXECUTION_GRANT_INVALID'], /grant/u);

  assert.equal(slots.length, 2);
  const main = slots.find((slot) => slot.options.name === 'main');
  assert.equal(main.options.key, 'schematic-workbench');
  assert.equal(main.options.locale, 'schematic-workbench');
  assert.equal(typeof main.component, 'function');

  const panel = slots.find((slot) => slot.options.name === 'sidebar.panellist');
  assert.equal(panel.options.id, 'schematic-workbench');
  assert.equal(panel.options.order, 10);
  assert.equal(panel.options.locale, 'schematic-workbench');
  assert.equal(panel.options.label(), 't:schematic-workbench:title');
  assert.equal(typeof panel.component, 'function');
});
