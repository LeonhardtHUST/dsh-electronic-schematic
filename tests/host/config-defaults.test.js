import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizePluginConfig, routingConfig } from '../../src/host/config.js';

// The real Schemastery defaults were observed through a freshly installed Host entry.
const flat = Object.freeze({
  readerMode: 'follow_main_session',
  readerCatalogProvider: '',
  readerCatalogModel: '',
  readerCustomProvider: '',
  readerCustomModel: '',
  readerThinking: 'inherit',
  readerEffort: '',
  readerPreset: '',
  reader: null,
  subagentsEnabled: false,
});
const routing = (overrides) => routingConfig(normalizePluginConfig({ ...flat, ...overrides }));

test('empty installed flat defaults keep the default Reader and optional routes unset', () => {
  const result = routing();
  assert.equal(result.reader_model.mode, 'follow_main_session');
  assert.equal(result.reader_model.catalog_route, null);
  assert.equal(result.reader_model.custom_route, null);
  assert.equal(result.reader_model.thinking.effort_id, null);
  assert.equal(result.subagents.roles.reader.preset_id, null);
  assert.equal(result.subagents.enabled, false);
});

for (const [mode, key, prefix] of [
  ['dsh_catalog', 'catalog_route', 'readerCatalog'],
  ['custom', 'custom_route', 'readerCustom'],
]) {
  test(`flat defaults do not manufacture an explicit route in ${mode} mode`, () => {
    const malformed = (patch) => assert.throws(() => routing(patch), { code: 'CORE_ERROR' });
    malformed({ readerMode: mode });
    malformed({ readerMode: mode, [`${prefix}Provider`]: 'registered' });
    malformed({ readerMode: mode, [`${prefix}Model`]: 'vision' });
    const result = routing({
      readerMode: mode,
      [`${prefix}Provider`]: 'registered',
      [`${prefix}Model`]: 'vision',
    });
    assert.deepEqual(result.reader_model[key], { provider: 'registered', model: 'vision' });
  });
}

test('an explicit effort remains invalid when its flat field is empty', () => {
  assert.throws(() => routing({ readerThinking: 'explicit' }), { code: 'CORE_ERROR' });
  assert.equal(
    routing({ readerThinking: 'explicit', readerEffort: 'high' }).reader_model.thinking.effort_id,
    'high',
  );
});
