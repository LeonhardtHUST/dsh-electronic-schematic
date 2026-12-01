#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TextDecoder } from 'node:util';
import { readBounded } from './bounded-read.mjs';

const MODES = ['idle', 'auto', 'always'];
const OUTCOMES = ['ok', 'error', 'tool', 'compacted', 'route-changed'];
const TOOLS = ['schematic_status', 'schematic_activate', 'schematic', 'schematic_deactivate'];
const FLAGS = [
  'schematic_prompt_present',
  'reader_prompt_present',
  'schematic_skill_present',
  'symbol_inventory_present',
];
const TOKENS = [
  'input_tokens',
  'cached_input_tokens',
  'output_tokens',
  'schematic_tool_schema_tokens',
  'schematic_prompt_tokens',
];
const SOURCES = ['host-observation', 'provider-usage', 'tokenizer-recount', 'mixed'];
const REASONS = ['not-observed', 'provider-omitted', 'not-attributable', 'multiple'];
const KEYS = [
  'mode',
  'turn',
  'step',
  'attempt',
  'outcome',
  'schematic_tools',
  ...FLAGS,
  ...TOKENS,
  'measurement_source',
  'missing_reason',
];
const fail = () => {
  throw Object.assign(new Error('Invalid observation input.'), {
    code: 'TOKEN_OBSERVATIONS_INVALID',
  });
};
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const exact = (value, keys) =>
  record(value) &&
  Object.keys(value).length === keys.length &&
  keys.every((key) => Object.hasOwn(value, key));
const integer = (value, low, high) => Number.isSafeInteger(value) && value >= low && value <= high;

export function validateObservations(data) {
  if (
    !exact(data, ['schema_version', 'requests']) ||
    data.schema_version !== 'schematic-token-observations/1.0' ||
    !Array.isArray(data.requests) ||
    data.requests.length > 1024
  )
    fail();
  const attempts = new Map();
  for (const row of data.requests) {
    if (
      !exact(row, KEYS) ||
      !MODES.includes(row.mode) ||
      !integer(row.turn, 1, 10) ||
      !integer(row.step, 1, 1024) ||
      !integer(row.attempt, 1, 1024) ||
      !OUTCOMES.includes(row.outcome) ||
      !SOURCES.includes(row.measurement_source)
    )
      fail();
    if (
      row.schematic_tools !== null &&
      (!Array.isArray(row.schematic_tools) ||
        row.schematic_tools.length > TOOLS.length ||
        new Set(row.schematic_tools).size !== row.schematic_tools.length ||
        row.schematic_tools.some((tool) => !TOOLS.includes(tool)))
    )
      fail();
    if (
      FLAGS.some((key) => row[key] !== null && typeof row[key] !== 'boolean') ||
      TOKENS.some((key) => row[key] !== null && !integer(row[key], 0, 1e9))
    )
      fail();
    const missing = ['schematic_tools', ...FLAGS, ...TOKENS].some((key) => row[key] === null);
    if (missing ? !REASONS.includes(row.missing_reason) : row.missing_reason !== null) fail();
    const group = `${row.mode}/${row.turn}/${row.step}`;
    if (!attempts.has(group)) attempts.set(group, new Set());
    const seen = attempts.get(group);
    if (seen.has(row.attempt)) fail();
    seen.add(row.attempt);
  }
  for (const seen of attempts.values()) {
    for (let i = 1; i <= seen.size; i++) if (!seen.has(i)) fail();
  }
  return data.requests;
}

function counts(rows) {
  return {
    requests: rows.length,
    tokens: Object.fromEntries(
      TOKENS.map((key) => {
        const values = rows.map((row) => row[key]).filter((value) => value !== null);
        return [
          key,
          {
            known: values.length,
            missing: rows.length - values.length,
            sum: values.length ? values.reduce((sum, value) => sum + value, 0) : null,
          },
        ];
      }),
    ),
  };
}
function summarize(rows) {
  const turns = [...new Set(rows.map(({ turn }) => turn))].sort((a, b) => a - b);
  const visibility = Object.fromEntries(
    ['heavy_tool_present', ...FLAGS].map((key) => {
      const values = rows.map((row) =>
        key === 'heavy_tool_present'
          ? row.schematic_tools === null
            ? null
            : row.schematic_tools.includes('schematic')
          : row[key],
      );
      return [
        key,
        {
          present: values.filter((value) => value === true).length,
          absent: values.filter((value) => value === false).length,
          missing: values.filter((value) => value === null).length,
        },
      ];
    }),
  );
  return {
    requests: rows.length,
    observed_turns: turns,
    missing_turns: Array.from({ length: 10 }, (_, i) => i + 1).filter(
      (turn) => !turns.includes(turn),
    ),
    first_attempts: counts(rows.filter(({ attempt }) => attempt === 1)),
    all_attempts: counts(rows),
    visibility,
    outcomes: Object.fromEntries(
      OUTCOMES.map((outcome) => [outcome, rows.filter((row) => row.outcome === outcome).length]),
    ),
  };
}

/** Summarizes supplied sanitized observations; performs no Host or model calls. */
export function main(args) {
  if (!Array.isArray(args) || args.length !== 1 || typeof args[0] !== 'string' || !args[0].length)
    fail();
  let rows;
  try {
    const json = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
      readBounded(args[0], 1024 * 1024, 'observations'),
    );
    if (json.startsWith('\uFEFF')) fail();
    rows = validateObservations(JSON.parse(json));
  } catch {
    fail();
  }
  return {
    schema_version: 'schematic-token-summary/1.0',
    scope: 'supplied-observations-only',
    modes: Object.fromEntries(
      MODES.map((mode) => [mode, summarize(rows.filter((row) => row.mode === mode))]),
    ),
  };
}
function direct() {
  try {
    return (
      !!process.argv[1] &&
      realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url))
    );
  } catch {
    return false;
  }
}
if (direct()) {
  try {
    process.stdout.write(`${JSON.stringify(main(process.argv.slice(2)))}\n`);
  } catch {
    process.stderr.write('summarize-token-baseline: TOKEN_OBSERVATIONS_INVALID\n');
    process.exitCode = 1;
  }
}
