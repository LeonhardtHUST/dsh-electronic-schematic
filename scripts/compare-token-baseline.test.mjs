import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { compare } from './compare-token-baseline.mjs';

const archive = new URL('../docs/evidence/t16-three-arm/observations.json', import.meta.url);
const fixture = () => JSON.parse(readFileSync(archive, 'utf8'));
const find = (d, mode, turn) => d.requests.find((r) => r.mode === mode && r.turn === turn);

test('historical observations reproduce reported raw totals without implying causal overhead', () => {
  const result = compare(fixture());
  assert.deepEqual(
    Object.values(result.arms).map((r) => r.requests),
    [10, 10, 10],
  );
  for (const arm of Object.values(result.arms)) {
    assert.equal(arm.comparable_run_shape, true);
    assert.equal(arm.tool_marker, 'observed');
    assert.equal(arm.schematic_prompt_marker, 'observed');
  }
  assert.equal(result.arms.auto.schematic_skill_absence, 'unobserved');
  assert.equal(result.arms.auto.symbol_inventory_absence, 'unobserved');
  assert.equal(result.arms.always.reader_prompt_absence, 'not-checked');
  const deltas = (mode) =>
    Object.values(result.comparisons[`${mode}_minus_idle`].metrics).map((r) => r.ten_turn_delta);
  assert.deepEqual(deltas('auto'), [1162, null, 44]);
  assert.deepEqual(deltas('always'), [4155, null, 104]);
  assert.deepEqual(result.comparisons.always_minus_idle.metrics.cached_input_tokens, {
    idle_missing_requests: 1,
    candidate_missing_requests: 1,
    ten_turn_delta: null,
    first_turn_delta: null,
  });
  assert.equal(Object.hasOwn(result, 'verdict'), false);
});

test('a missing turn, a settled retry, extra step or route change suppresses raw pair deltas', () => {
  const d = fixture();
  d.requests = d.requests.filter(({ mode, turn }) => mode !== 'auto' || turn !== 3);
  d.requests.push({ ...find(d, 'auto', 4), attempt: 2 });
  d.requests.push({ ...find(d, 'auto', 7), step: 2 });
  find(d, 'auto', 9).outcome = 'route-changed';
  const r = compare(d);
  assert.deepEqual(r.arms.auto.missing_turns, [3]);
  assert.deepEqual(r.arms.auto.non_baseline_turns, [4, 7, 9]);
  assert.equal(r.comparisons.auto_minus_idle.comparable_run_shape, false);
  assert.ok(
    Object.values(r.comparisons.auto_minus_idle.metrics).every(
      (f) => f.first_turn_delta === null && f.ten_turn_delta === null,
    ),
  );
  assert.equal(r.comparisons.always_minus_idle.metrics.output_tokens.ten_turn_delta, 104);
});

test('missing metrics do not become zero and different visibility defects stay visible', () => {
  const d = fixture();
  find(d, 'auto', 2).cached_input_tokens = null;
  find(d, 'auto', 3).measurement_source = 'host-observation';
  find(d, 'auto', 4).schematic_tools = null;
  find(d, 'auto', 5).schematic_tools = ['schematic'];
  find(d, 'idle', 1).cached_input_tokens = 0; // A synthetic measured zero, not a historical assertion.
  find(d, 'idle', 2).schematic_prompt_present = null;
  find(d, 'auto', 4).schematic_skill_present = true;
  const r = compare(d);
  assert.equal(r.arms.idle.schematic_prompt_marker, 'unobserved');
  assert.equal(r.arms.auto.tool_marker, 'unexpected');
  assert.equal(r.arms.auto.schematic_skill_absence, 'unexpected');
  const cached = r.comparisons.auto_minus_idle.metrics.cached_input_tokens;
  assert.equal(cached.candidate_missing_requests, 2);
  assert.equal(cached.ten_turn_delta, null);
  assert.equal(
    cached.first_turn_delta,
    find(d, 'auto', 1).cached_input_tokens - find(d, 'idle', 1).cached_input_tokens,
  );
  assert.equal(r.comparisons.auto_minus_idle.metrics.input_tokens.ten_turn_delta, null);
});

test('CLI accepts only sanitized observations and does not echo input paths on refusal', () => {
  const cli = fileURLToPath(new URL('./compare-token-baseline.mjs', import.meta.url));
  const run = (...args) =>
    spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', timeout: 20000 });
  const replay = run(fileURLToPath(archive));
  assert.equal(replay.status, 0, replay.stderr);
  assert.deepEqual(JSON.parse(replay.stdout), compare(fixture()));
  const rejected = run(fileURLToPath(archive), 'private-sentinel');
  assert.equal(rejected.status, 1);
  assert.equal(rejected.stdout, '');
  assert.equal(rejected.stderr, 'T16_COMPARISON_INPUT_INVALID\n');
});
