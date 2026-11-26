import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (name) => readFileSync(new URL(name, import.meta.url));
const json = (name) => JSON.parse(read(name));
const result = json('result.json');
const model = json('model.json');
const dispatch = json('dispatch.json');
assert.equal(result.ok, false);
assert.deepEqual(result.error, {
  code: 'ROUTE_ERROR',
  message: 'Image capability not declared for dsh-opencode-go/deepseek-v4-pro',
});
assert.deepEqual(model, {
  provider: 'dsh-opencode-go',
  model: 'deepseek-v4-pro',
  name: 'DeepSeek V4 Pro',
  modalities: ['text'],
  reasoning_efforts: ['high', 'max'],
});
assert.equal(dispatch.subagent_catalog_events, 0);
assert.deepEqual(dispatch.event_types_between, []);
console.log(
  JSON.stringify(
    {
      schema_version: 'reader-unsupported-model-check/1.0',
      route: { provider: model.provider, model: model.model },
      advertised_modalities: model.modalities,
      error_code: result.error.code,
      reader_subagent_spawned: false,
      dispatched_model: null,
      note: 'The Host rejected the text-only model before image admission/spawn; this proves fail-closed, not a fallback.',
    },
    null,
    2,
  ),
);
