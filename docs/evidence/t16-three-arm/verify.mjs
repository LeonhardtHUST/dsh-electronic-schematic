import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (name) => readFileSync(new URL(name, import.meta.url));
const json = (name) => JSON.parse(read(name));
const combined = json('observations.json');
const markers = json('markers.json');
const summary = json('summary.json');
assert.equal(combined.requests.length, 30);
assert.deepEqual([...new Set(combined.requests.map(({ mode }) => mode))].sort(), [
  'always',
  'auto',
  'idle',
]);
for (const mode of ['idle', 'auto', 'always']) {
  const rows = combined.requests.filter((row) => row.mode === mode);
  assert.equal(rows.length, 10);
  assert.deepEqual(
    rows.map(({ turn }) => turn),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  );
  assert.ok(rows.every(({ outcome }) => outcome === 'ok'));
  const expected = markers.arms[mode].observed_tools;
  assert.ok(
    rows.every(
      ({ schematic_tools }) => JSON.stringify(schematic_tools) === JSON.stringify(expected),
    ),
  );
}
const idle = summary.modes.idle;
const auto = summary.modes.auto;
const always = summary.modes.always;
assert.deepEqual([idle.requests, auto.requests, always.requests], [10, 10, 10]);
assert.deepEqual([idle.missing_turns, auto.missing_turns, always.missing_turns], [[], [], []]);
assert.equal(idle.visibility.heavy_tool_present.present, 0);
assert.equal(auto.visibility.heavy_tool_present.present, 0);
assert.equal(always.visibility.heavy_tool_present.present, 10);
assert.equal(auto.visibility.schematic_prompt_present.present, 0);
assert.equal(always.visibility.schematic_prompt_present.present, 10);
assert.equal(auto.visibility.reader_prompt_present.present, 0);
assert.equal(always.visibility.reader_prompt_present.present, 10);
const sums = (x) => ({
  input: x.first_attempts.tokens.input_tokens.sum,
  cached: x.first_attempts.tokens.cached_input_tokens.sum,
  output: x.first_attempts.tokens.output_tokens.sum,
});
assert.deepEqual(sums(idle), { input: 398281, cached: 357760, output: 161 });
assert.deepEqual(sums(auto), { input: 399443, cached: 359424, output: 205 });
assert.deepEqual(sums(always), { input: 402436, cached: 361472, output: 265 });
const delta = (a, b) => ({
  input: a.input - b.input,
  cached: a.cached - b.cached,
  output: a.output - b.output,
});
console.log(
  JSON.stringify(
    {
      schema_version: 't16-three-arm-check/1.0',
      scope: 'one-route one-session-per-arm ten-turns-host-snapshots',
      turns: { idle: 10, auto: 10, always: 10 },
      tools: {
        idle: markers.arms.idle.observed_tools,
        auto: markers.arms.auto.observed_tools,
        always: markers.arms.always.observed_tools,
      },
      prompt_markers: {
        idle: { schematic: false, reader: false },
        auto: { schematic: false, reader: false },
        always: { schematic: true, reader: true },
        skill_or_symbol: null,
      },
      token_sums: { idle: sums(idle), auto: sums(auto), always: sums(always) },
      raw_deltas: {
        auto_minus_idle: delta(sums(auto), sums(idle)),
        always_minus_idle: delta(sums(always), sums(idle)),
      },
      caveats: [
        'Host request/header tool snapshots, not proven final provider wire projection.',
        'Prompt markers derive from persisted system/message events; skill/symbol attribution is null.',
        'Raw sums grow with conversation history; deltas are not causal overhead.',
      ],
    },
    null,
    2,
  ),
);
