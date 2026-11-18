import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  resolveReader,
  resolveRole,
  asAgentOptions,
  ModelRouteError,
  validateRoutingConfig,
} from '../../src/core/index.js';
const fixture = () => ({
  config: readFileSync(
    new URL('../../spec/dsh-schematic-spec/registry/model-routing.yaml', import.meta.url),
    'utf8',
  ),
  catalog: JSON.parse(
    readFileSync(
      new URL('../../spec/dsh-schematic-spec/examples/model-catalog.fixture.json', import.meta.url),
      'utf8',
    ),
  ),
  main: { provider: 'dsh', model: 'session-vision', reasoningEffort: 'high' },
});
import YAML from 'yaml';
const get = () => {
  const f = fixture();
  return { ...f, config: YAML.parse(f.config) };
};
test('routing fixture validates and follows main session', () => {
  const { config, catalog, main } = get();
  assert.equal(validateRoutingConfig(config).valid, true);
  const route = resolveReader(config, { main, catalog });
  assert.deepEqual(
    [route.provider, route.model, route.reasoning_effort, route.selection_source],
    ['dsh', 'session-vision', 'high', 'main_session'],
  );
  assert.equal(asAgentOptions(route).reasoningEffort, 'high');
});
test('catalog, custom, fallback, image, and effort policies', () => {
  let { config, catalog, main } = get();
  config.reader_model = {
    ...config.reader_model,
    mode: 'dsh_catalog',
    catalog_route: { provider: 'gateway', model: 'vision-pro' },
    thinking: { mode: 'explicit', effort_id: 'max' },
  };
  assert.equal(resolveReader(config, { main, catalog }).reasoning_effort, 'max');
  config.reader_model = {
    ...config.reader_model,
    mode: 'custom',
    custom_route: { provider: 'gateway', model: 'vision-pro' },
    thinking: { mode: 'provider_default', effort_id: null },
  };
  assert.equal(
    resolveReader(config, { main, catalog }).selection_source,
    'custom_registered_route',
  );
  config.reader_model = {
    ...config.reader_model,
    mode: 'dsh_catalog',
    catalog_route: { provider: 'gateway', model: 'text-only' },
    missing_image_capability: 'explicit_fallback',
    fallback_route: { provider: 'gateway', model: 'vision-pro' },
  };
  assert.equal(resolveReader(config, { main, catalog }).selection_source, 'explicit_user_fallback');
});
test('routing fails closed on unknown model, image, effort, and bad fallback', () => {
  let { config, catalog, main } = get();
  config.reader_model = {
    ...config.reader_model,
    mode: 'custom',
    custom_route: { provider: 'x', model: 'z' },
  };
  assert.throws(() => resolveReader(config, { main, catalog }), /not uniquely/);
  config.reader_model = {
    ...config.reader_model,
    mode: 'dsh_catalog',
    catalog_route: { provider: 'gateway', model: 'text-only' },
  };
  assert.throws(() => resolveReader(config, { main, catalog }), /Image capability/);
  config.reader_model = {
    ...config.reader_model,
    catalog_route: { provider: 'gateway', model: 'vision-pro' },
    thinking: { mode: 'explicit', effort_id: 'xhigh' },
  };
  assert.throws(() => resolveReader(config, { main, catalog }), /not advertised/);
  config.reader_model = {
    ...config.reader_model,
    catalog_route: { provider: 'gateway', model: 'no-effort-vision' },
    thinking: { mode: 'inherit', effort_id: null },
  };
  assert.throws(() => resolveReader(config, { main, catalog }), /not advertised/);
  config.reader_model.on_missing_reasoning_effort = 'provider_default';
  assert.equal(
    resolveReader(config, { main, catalog }).reasoning_source,
    'provider_default_after_unsupported_effort',
  );
  config.reader_model.fallback_route = { provider: 'gateway', model: 'text-only' };
  config.reader_model.missing_image_capability = 'explicit_fallback';
  config.reader_model.catalog_route = { provider: 'gateway', model: 'text-only' };
  assert.throws(() => resolveReader(config, { main, catalog }), /Image capability/);
});
test('roles use reader/main and enforce image needs', () => {
  let { config, catalog, main } = get();
  config.reader_model = {
    ...config.reader_model,
    mode: 'dsh_catalog',
    catalog_route: { provider: 'gateway', model: 'vision-pro' },
    thinking: { mode: 'explicit', effort_id: 'max' },
  };
  assert.equal(resolveRole(config, 'reader', { main, catalog }).reasoning_effort, 'max');
  config.subagents.roles.crossing_verifier.model = {
    mode: 'dsh_catalog',
    provider: 'gateway',
    model: 'text-only',
  };
  assert.throws(
    () => resolveRole(config, 'crossing_verifier', { main, catalog }),
    /Image capability/,
  );
  config.subagents.roles.topology_auditor.model = {
    mode: 'dsh_catalog',
    provider: 'gateway',
    model: 'text-only',
  };
  assert.equal(resolveRole(config, 'topology_auditor', { main, catalog }).image_capable, false);
  config.subagents.roles.reader.enabled = false;
  assert.throws(() => resolveRole(config, 'reader', { main, catalog }), /disabled/);
  assert.throws(() => resolveRole(config, 'nope', { main, catalog }), /Unknown role/);
});
test('routing snapshots are immutable and never mutate config', () => {
  const { config, catalog, main } = get();
  const before = structuredClone(config);
  const first = resolveReader(config, { main, catalog });
  main.reasoningEffort = 'low';
  const second = resolveReader(config, { main, catalog });
  assert.equal(first.reasoning_effort, 'high');
  assert.equal(second.reasoning_effort, 'low');
  resolveRole(config, 'render_author', { main, catalog });
  assert.deepEqual(config, before);
  assert.throws(
    () => resolveReader(config, { main: { provider: 'dsh' }, catalog }),
    /Selection requires/,
  );
});
test('routing validates object prototype and catalog uniqueness', () => {
  const { config, catalog, main } = get();
  const bad = structuredClone(config);
  bad.__proto__ = { polluted: true };
  assert.equal(validateRoutingConfig(bad).valid, false);
  assert.throws(
    () => resolveReader(config, { main, catalog: [...catalog, catalog[0]] }),
    /not uniquely/,
  );
  assert.throws(
    () => resolveReader(config, { main, catalog: [{ provider: 'x', model: 'z' }] }),
    /not uniquely/,
  );
  assert.throws(
    () =>
      resolveReader(config, {
        main,
        catalog: [{ provider: 'x', model: 'z', modalities: 'image' }],
      }),
    /not uniquely/,
  );
});
test('route errors retain stable typed name', () =>
  assert.equal(new ModelRouteError('x').name, 'ModelRouteError'));
