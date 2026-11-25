/**
 * Verify the built client artifact against the page ModuleLoader contract.
 *
 * Checks that dist/client.js is a classic script (no top-level import/export),
 * registers the lazy factory with the package id, and that the factory returns
 * the plugin object with the expected inject list and slot registrations.
 * Read-only: it never writes files and never starts a browser.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const file = new URL('../dist/client.js', import.meta.url);
const code = readFileSync(file, 'utf8');

assert.match(code, /__ModuleLoader__/, 'bundle must call window.__ModuleLoader__');
assert.doesNotMatch(code, /^\s*export\s/mu, 'bundle must not contain top-level export');
assert.doesNotMatch(code, /^\s*import\s/mu, 'bundle must not contain top-level import');

let registration;
const context = vm.createContext({
  window: {
    __ModuleLoader__: {
      load(value) {
        registration = value;
      },
    },
  },
  console,
});
vm.runInContext(code, context, { filename: 'dist/client.js' });

assert.equal(registration?.id, 'dsh-electronic-schematic');
assert.equal(typeof registration.factory, 'function');

const react = {
  createElement() {},
  useState: (value) => [value, () => {}],
  useEffect() {},
  useMemo: (factory) => factory(),
  useCallback: (callback) => callback,
  useRef: (value) => ({ current: value }),
};
const plugin = registration.factory((id) => {
  assert.equal(id, 'react');
  return react;
});
assert.equal(plugin.inject.join(','), 'slots,locale,remote,remote.commands');

const registrations = [];
const ctx = {
  effect(callback) {
    const dispose = callback();
    return typeof dispose === 'function' ? dispose : () => {};
  },
  locale: {
    register(namespace, dictionaries) {
      registrations.push({ kind: 'locale', namespace, dictionaries });
      return () => {};
    },
    bind(namespace) {
      return (key) => `${namespace}:${key}`;
    },
    subscribe() {
      return () => {};
    },
  },
  slots: {
    inject(_name, callback) {
      return callback();
    },
    register(options, component) {
      registrations.push({ kind: 'slot', options, component });
      return () => {};
    },
  },
  remote: {
    commands: {
      async execute() {
        return { ok: true, value: { result: { kind: 'success', text: '{"ok":true,"data":{}}' } } };
      },
    },
  },
};
plugin.apply(ctx);

const locale = registrations.find((entry) => entry.kind === 'locale');
assert.equal(locale?.namespace, 'schematic-workbench');
assert.deepEqual(Object.keys(locale.dictionaries).sort(), ['en', 'zh']);

const main = registrations.find((entry) => entry.kind === 'slot' && entry.options.name === 'main');
assert.equal(main?.options.key, 'schematic-workbench');

const panel = registrations.find(
  (entry) => entry.kind === 'slot' && entry.options.name === 'sidebar.panellist',
);
assert.equal(panel?.options.id, 'schematic-workbench');
assert.equal(panel?.options.order, 10);
assert.equal(panel?.options.label(), 'schematic-workbench:title');

console.log('client bundle OK');
console.log(`  size: ${Buffer.byteLength(code)} bytes`);
console.log(`  factory id: ${registration.id}`);
console.log(
  `  registrations: ${registrations.map((entry) => (entry.kind === 'locale' ? `locale:${entry.namespace}` : `slot:${entry.options.name}:${entry.options.key ?? entry.options.id}`)).join(', ')}`,
);
