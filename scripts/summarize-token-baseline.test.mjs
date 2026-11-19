import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./summarize-token-baseline.mjs', import.meta.url));
const prefix = 'dsh-token-summary-test-';
const observation = (patch = {}) => ({
  mode: 'auto',
  turn: 1,
  step: 1,
  attempt: 1,
  outcome: 'ok',
  schematic_tools: ['schematic_status', 'schematic_activate'],
  schematic_prompt_present: false,
  reader_prompt_present: false,
  schematic_skill_present: false,
  symbol_inventory_present: false,
  input_tokens: 100,
  cached_input_tokens: 0,
  output_tokens: 3,
  schematic_tool_schema_tokens: 0,
  schematic_prompt_tokens: 0,
  measurement_source: 'mixed',
  missing_reason: null,
  ...patch,
});
const envelope = (requests) => ({ schema_version: 'schematic-token-observations/1.0', requests });
function run(t, data, extraArgs = []) {
  const root = realpathSync(tmpdir());
  const dir = realpathSync(mkdtempSync(join(root, prefix)));
  t.after(() => {
    assert.equal(dirname(dir), root);
    assert.ok(basename(dir).startsWith(prefix));
    rmSync(dir, { recursive: true });
  });
  const path = join(dir, 'observations.json');
  const bytes = Buffer.isBuffer(data) ? data : Buffer.from(JSON.stringify(data));
  writeFileSync(path, bytes, { flag: 'wx' });
  const result = spawnSync(process.execPath, [script, path, ...extraArgs], {
    encoding: 'utf8',
    timeout: 15000,
  });
  assert.ifError(result.error);
  assert.deepEqual(readFileSync(path), bytes);
  for (const sensitive of [dir, 'private-raw-prompt']) {
    assert.ok(!result.stdout.includes(sensitive));
    assert.ok(!result.stderr.includes(sensitive));
  }
  return result;
}

test('partial samples distinguish retry, first-per-step, observed zero and missing', (t) => {
  const result = run(
    t,
    envelope([
      observation({
        attempt: 2,
        outcome: 'route-changed',
        input_tokens: 140,
        cached_input_tokens: null,
        schematic_tools: ['schematic', 'schematic_deactivate'],
        schematic_prompt_tokens: null,
        missing_reason: 'multiple',
      }),
      observation({
        mode: 'always',
        schematic_tools: ['schematic'],
        schematic_prompt_present: true,
      }),
      observation({
        step: 2,
        outcome: 'compacted',
        input_tokens: 110,
        output_tokens: null,
        schematic_tools: null,
        missing_reason: 'multiple',
      }),
      observation({ outcome: 'error' }),
    ]),
  );
  assert.equal(result.status, 0, result.stderr);
  const summary = JSON.parse(result.stdout);
  assert.equal(summary.schema_version, 'schematic-token-summary/1.0');
  assert.equal(summary.scope, 'supplied-observations-only');
  const { auto, idle, always } = summary.modes;
  assert.equal(auto.requests, 3);
  assert.deepEqual(auto.observed_turns, [1]);
  assert.deepEqual(auto.missing_turns, [2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.equal(auto.first_attempts.requests, 2);
  assert.equal(auto.all_attempts.requests, 3);
  assert.deepEqual(auto.first_attempts.tokens.input_tokens, { known: 2, missing: 0, sum: 210 });
  assert.deepEqual(auto.all_attempts.tokens.input_tokens, { known: 3, missing: 0, sum: 350 });
  assert.deepEqual(auto.all_attempts.tokens.cached_input_tokens, { known: 2, missing: 1, sum: 0 });
  assert.deepEqual(auto.all_attempts.tokens.output_tokens, { known: 2, missing: 1, sum: 6 });
  assert.deepEqual(auto.visibility.heavy_tool_present, { present: 1, absent: 1, missing: 1 });
  assert.deepEqual(auto.visibility.reader_prompt_present, { present: 0, absent: 3, missing: 0 });
  assert.equal(auto.outcomes['route-changed'], 1);
  assert.equal(auto.outcomes.compacted, 1);
  assert.equal(idle.requests, 0);
  assert.deepEqual(idle.all_attempts.tokens.input_tokens, { known: 0, missing: 0, sum: null });
  assert.deepEqual(always.visibility.schematic_prompt_present, {
    present: 1,
    absent: 0,
    missing: 0,
  });
  assert.doesNotMatch(result.stdout, /"(?:pass|delta|status)"/i);
});

test('empty record set lists all turns missing, without treating them as measured zero', (t) => {
  const result = run(t, envelope([]));
  assert.equal(result.status, 0, result.stderr);
  for (const mode of Object.values(JSON.parse(result.stdout).modes)) {
    assert.equal(mode.requests, 0);
    assert.deepEqual(mode.observed_turns, []);
    assert.deepEqual(mode.missing_turns, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    assert.equal(mode.all_attempts.tokens.input_tokens.sum, null);
  }
});

test('observed request with no usage has a missing count, not a measured sum', (t) => {
  const result = run(
    t,
    envelope([observation({ input_tokens: null, missing_reason: 'provider-omitted' })]),
  );
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).modes.auto.all_attempts.tokens.input_tokens, {
    known: 0,
    missing: 1,
    sum: null,
  });
});

for (const [name, data] of [
  ['duplicate request identity', envelope([observation(), observation()])],
  ['retry without first attempt', envelope([observation({ attempt: 2 })])],
  ['attempt gap', envelope([observation(), observation({ attempt: 3 })])],
  ['turn outside set', envelope([observation({ turn: 11 })])],
  ['arbitrary outcome text', envelope([observation({ outcome: 'private-raw-prompt' })])],
  ['arbitrary tool text', envelope([observation({ schematic_tools: ['private-raw-prompt'] })])],
  [
    'duplicate tool names',
    envelope([observation({ schematic_tools: ['schematic', 'schematic'] })]),
  ],
  ['count out of range', envelope([observation({ input_tokens: 1_000_000_001 })])],
  ['string visibility', envelope([observation({ schematic_prompt_present: 'false' })])],
  ['missing count without reason', envelope([observation({ output_tokens: null })])],
  ['reason without missing fields', envelope([observation({ missing_reason: 'not-observed' })])],
  ['raw prompt field', envelope([observation({ raw_prompt: 'private-raw-prompt' })])],
  ['extra envelope data', { ...envelope([]), session_id: 'private-raw-prompt' }],
  ['wrong schema version', { ...envelope([]), schema_version: 'v0' }],
  ['JSON BOM', Buffer.from('\uFEFF' + JSON.stringify(envelope([])))],
  ['invalid UTF-8', Buffer.from([0xff])],
  ['overlong document', Buffer.alloc(1024 * 1024 + 1, 32)],
]) {
  test(`rejects ${name} without leaking input`, (t) => {
    const result = run(t, data);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.ok(result.stderr.trim());
  });
}

test('rejects extra CLI arguments', (t) => {
  const result = run(t, envelope([]), ['private-raw-prompt']);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
});
