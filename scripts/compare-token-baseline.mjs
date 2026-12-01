#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { readUniqueJson } from './bounded-read.mjs';
import { validateObservations } from './summarize-token-baseline.mjs';

const MODES = ['idle', 'auto', 'always'];
const TURNS = Array.from({ length: 10 }, (_, i) => i + 1);
const METRICS = ['input_tokens', 'cached_input_tokens', 'output_tokens'];
const AUTO_TOOLS = new Set(['schematic_status', 'schematic_activate']);

function visibility(rows, matches) {
  if (rows.some(matches.unexpected)) return 'unexpected';
  return rows.length > 0 && rows.every(matches.expected) ? 'observed' : 'unobserved';
}

function arm(rows, mode) {
  const missing_turns = [];
  const non_baseline_turns = [];
  for (const turn of TURNS) {
    const at = rows.filter((row) => row.turn === turn);
    if (!at.length) missing_turns.push(turn);
    else if (at.length !== 1 || at[0].step !== 1 || at[0].attempt !== 1 || at[0].outcome !== 'ok')
      non_baseline_turns.push(turn);
  }
  const comparable_run_shape = missing_turns.length === 0 && non_baseline_turns.length === 0;
  const toolMatch = (tools) =>
    mode === 'idle'
      ? tools.length === 0
      : mode === 'auto'
        ? tools.every((name) => AUTO_TOOLS.has(name))
        : tools.includes('schematic');
  const promptExpected = mode === 'always';
  return {
    requests: rows.length,
    missing_turns,
    non_baseline_turns,
    comparable_run_shape,
    tool_marker: visibility(rows, {
      expected: ({ schematic_tools: tools }) => tools !== null && toolMatch(tools),
      unexpected: ({ schematic_tools: tools }) => tools !== null && !toolMatch(tools),
    }),
    schematic_prompt_marker: visibility(rows, {
      expected: (row) => row.schematic_prompt_present === promptExpected,
      unexpected: (row) =>
        row.schematic_prompt_present !== null && row.schematic_prompt_present !== promptExpected,
    }),
    // The positive control need not have a full Reader prompt to be useful.
    ...Object.fromEntries(
      ['reader_prompt', 'schematic_skill', 'symbol_inventory'].map((key) => [
        `${key}_absence`,
        promptExpected
          ? 'not-checked'
          : visibility(rows, {
              expected: (row) => row[`${key}_present`] === false,
              unexpected: (row) => row[`${key}_present`] === true,
            }),
      ]),
    ),
  };
}

function metricDebt(rows, field) {
  return rows.filter(
    (row) => row[field] === null || !['provider-usage', 'mixed'].includes(row.measurement_source),
  ).length;
}

function paired(base, candidate, baseArm, candidateArm) {
  const compatible = baseArm.comparable_run_shape && candidateArm.comparable_run_shape;
  const sum = (rows, field) => rows.reduce((total, row) => total + row[field], 0);
  const first = (rows) => rows.filter(({ turn }) => turn === 1);
  return {
    comparable_run_shape: compatible,
    metrics: Object.fromEntries(
      METRICS.map((field) => {
        const base_missing = metricDebt(base, field);
        const candidate_missing = metricDebt(candidate, field);
        return [
          field,
          {
            idle_missing_requests: base_missing,
            candidate_missing_requests: candidate_missing,
            ten_turn_delta:
              compatible && !base_missing && !candidate_missing
                ? sum(candidate, field) - sum(base, field)
                : null,
            first_turn_delta:
              compatible && !metricDebt(first(base), field) && !metricDebt(first(candidate), field)
                ? sum(first(candidate), field) - sum(first(base), field)
                : null,
          },
        ];
      }),
    ),
  };
}

/** Uses supplied evidence only. A matching shape does not establish matched routes or provider wire. */
export function compare(data) {
  const requests = validateObservations(data);
  const rows = Object.fromEntries(
    MODES.map((mode) => [mode, requests.filter((row) => row.mode === mode)]),
  );
  const arms = Object.fromEntries(MODES.map((mode) => [mode, arm(rows[mode], mode)]));
  return {
    schema_version: 't16-supplied-comparison/1.0',
    scope: 'supplied-markers-and-raw-provider-usage-deltas-only',
    arms,
    comparisons: Object.fromEntries(
      ['auto', 'always'].map((mode) => [
        `${mode}_minus_idle`,
        paired(rows.idle, rows[mode], arms.idle, arms[mode]),
      ]),
    ),
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.length !== 3) throw new Error();
    const receipt = compare(readUniqueJson(process.argv[2], 1024 * 1024, 'T16 observations'));
    console.log(JSON.stringify(receipt, null, 2));
  } catch {
    console.error('T16_COMPARISON_INPUT_INVALID');
    process.exitCode = 1;
  }
}
