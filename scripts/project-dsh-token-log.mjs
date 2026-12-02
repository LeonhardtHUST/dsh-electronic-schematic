#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TextDecoder } from 'node:util';
import { zstdDecompressSync } from 'node:zlib';
import { readBounded } from './bounded-read.mjs';

const MODES = ['idle', 'auto', 'always'];
const TOOL_NAMES = ['schematic_status', 'schematic_activate', 'schematic_deactivate', 'schematic'];
const BYTES = 16 * 1024 * 1024;
const validInt = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
const invalid = () => {
  throw new Error('DSH_TOKEN_LOG_INVALID');
};
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

function counts(usage) {
  if (usage === undefined)
    return { input_tokens: null, cached_input_tokens: null, output_tokens: null };
  if (!record(usage)) invalid();
  const count = (key) => {
    const value = usage[key];
    if (value === undefined) return null;
    if (!validInt(value, 0, 1e9)) invalid();
    return value;
  };
  const input = count('inputTokens'); // DSH's uncached field, not aggregate prompt tokens.
  const output = count('outputTokens');
  const total = count('totalTokens');
  const read = count('cacheReadTokens');
  const write = count('cacheWriteTokens');
  const knownInput = (input ?? 0) + (read ?? 0) + (write ?? 0);
  if (total !== null && output !== null) {
    const aggregate = total - output;
    if (
      aggregate < knownInput ||
      ([input, read, write].every((value) => value !== null) && aggregate !== knownInput)
    )
      invalid();
  }
  const aggregate =
    total !== null && output !== null
      ? total - output
      : input !== null && read !== null && write !== null
        ? knownInput
        : null;
  if (aggregate !== null && !validInt(aggregate, 0, 1e9)) invalid();
  return { input_tokens: aggregate, cached_input_tokens: read, output_tokens: output };
}

const ROUTE_ID = /^[a-z0-9][a-z0-9._:/-]{0,127}$/i;
const T16_WEB_ROUTE = ['dsh-opencode-go', 'deepseek-v4.1-flash', 'max'];
const WORKBENCH_SYSTEM_MARKER = 'A schematic workbench is active for this Session.';
const READER_SYSTEM_MARKER = 'You are an electrical-schematic image reader and evidence recorder.';
export const T16_PROMPTS = Object.freeze([
  '请仅用一个词回复：春天。',
  '请将「明天见」改写得更礼貌，只给一句话。',
  '请将 bright morning 翻译成中文，只给译文。',
  '请给出「安静」的一个近义词。',
  '请按字母顺序排列：pear、apple、plum，只输出结果。',
  '请用一句话说出雨伞的用途。',
  '请将「这本书很好看」改为疑问句。',
  '请给「山间散步」拟一个四字小标题。',
  '请把「先洗手，再吃饭」改成两条简短的编号事项。',
  '请仅回复「测试结束」。',
]);

function routeExpectation(expected) {
  if (expected === undefined) return null;
  if (
    !Array.isArray(expected) ||
    expected.length !== 3 ||
    ![expected[0], expected[1]].every(
      (value) => typeof value === 'string' && ROUTE_ID.test(value),
    ) ||
    !(expected[2] === null || (typeof expected[2] === 'string' && ROUTE_ID.test(expected[2])))
  )
    invalid();
  return JSON.stringify(expected);
}

/** A projection of settled Host events, not the final provider request shape. */
export function project(bytes, mode, expectedRoute, checkT16Prompts = false) {
  const expectation = routeExpectation(expectedRoute);
  if (!MODES.includes(mode) || bytes.length > BYTES || bytes[0] === 0xef) invalid();
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  if (!text.endsWith('\n')) invalid();
  const lines = text.slice(0, -1).split('\n');
  if (lines.length > 32768) invalid();
  const header = JSON.parse(lines[0]);
  if (
    header?.type !== 'session' ||
    header.version !== 4 ||
    header.isSeeded !== false ||
    header.delegationDepth !== 0
  )
    invalid();

  const requests = [];
  const hostHeaderTools = [];
  const systemLogMarkers = {
    text_commits: 0,
    empty_or_unclassified_commits: 0,
    workbench_marker_commits: 0,
    reader_marker_commits: 0,
  };
  const hostPromptSequence = [];
  let firstUserPromptMatch = false;
  let userPromptCount = 0;
  let outOfTurnUserMessages = 0;
  let seq = -1;
  let turn = 0;
  let step = 0;
  let attempt = 0;
  let activeTurn = false;
  let activeStep = false;
  let toolNames = null;
  let route = null;
  let routeChanged = false;
  let compacted = false;
  for (const line of lines.slice(1)) {
    const event = JSON.parse(line);
    if (
      !Number.isSafeInteger(event?.seq) ||
      event.seq !== seq + 1 ||
      typeof event.type !== 'string' ||
      !record(event.data)
    )
      invalid();
    seq = event.seq;
    const { type, data } = event;
    if (type === 'session/end-seed' && data.inherited === true) invalid();
    if (type === 'turn/start') {
      if (activeTurn || data.turn !== turn + 1 || data.turn > 10) invalid();
      turn = data.turn;
      step = 0;
      activeTurn = true;
      firstUserPromptMatch = false;
      userPromptCount = 0;
    } else if (checkT16Prompts && type === 'user/message' && data.source?.kind === 'user') {
      if (!activeTurn) outOfTurnUserMessages++;
      else if (++userPromptCount === 1 && activeStep && step === 1 && attempt === 0) {
        const content = data.content;
        firstUserPromptMatch =
          Array.isArray(content) &&
          content.length === 1 &&
          content[0]?.type === 'text' &&
          content[0].text === T16_PROMPTS[turn - 1];
      }
    } else if (checkT16Prompts && type === 'system/message') {
      if (!activeStep || data.turn !== turn || data.step !== step) invalid();
      const { message } = data;
      const content = message?.content;
      if (
        message?.role === 'system' &&
        message.source?.kind === 'system-prompt' &&
        Array.isArray(content) &&
        content.length === 1 &&
        content[0]?.type === 'text' &&
        typeof content[0].text === 'string' &&
        content[0].text.length > 0
      ) {
        systemLogMarkers.text_commits++;
        if (content[0].text.includes(WORKBENCH_SYSTEM_MARKER))
          systemLogMarkers.workbench_marker_commits++;
        if (content[0].text.includes(READER_SYSTEM_MARKER))
          systemLogMarkers.reader_marker_commits++;
      } else {
        systemLogMarkers.empty_or_unclassified_commits++;
      }
    } else if (type === 'step/start') {
      if (
        !activeTurn ||
        activeStep ||
        data.turn !== turn ||
        data.step !== step + 1 ||
        data.step > 1024
      )
        invalid();
      step = data.step;
      attempt = 0;
      activeStep = true;
    } else if (type === 'step/end') {
      if (!activeStep || data.turn !== turn || data.step !== step) invalid();
      activeStep = false;
    } else if (type === 'turn/end') {
      if (!activeTurn || activeStep || data.turn !== turn) invalid();
      activeTurn = false;
      if (checkT16Prompts)
        hostPromptSequence.push({
          turn,
          host_turn_completed:
            typeof data.reason?.kind === 'string' ? data.reason.kind === 'completed' : null,
          expected_prompt_match:
            userPromptCount === 0 ? null : userPromptCount === 1 && firstUserPromptMatch,
        });
    } else if (type === 'request/header') {
      if (!activeStep || !record(data.header)) invalid();
      // rc.5 omits `tools` in a canonical header when the tool set is
      // empty. No header yet remains unknown; explicit null is malformed.
      const tools = Object.hasOwn(data.header, 'tools') ? data.header.tools : [];
      if (!Array.isArray(tools)) invalid();
      const cfg = data.header.config;
      if (typeof cfg?.provider !== 'string' || typeof cfg.model !== 'string') invalid();
      const next = JSON.stringify([cfg.provider, cfg.model, cfg.reasoningEffort ?? null]);
      routeChanged ||= route !== null && route !== next;
      route = next;
      const names = new Set(tools.map((tool) => tool?.name));
      if (names.has(undefined) || [...names].some((name) => typeof name !== 'string')) invalid();
      toolNames = TOOL_NAMES.filter((name) => names.has(name));
    } else if (type === 'compaction/end' || type === 'compaction/summary') {
      compacted = true;
    } else if (type === 'assistant/message' || type === 'assistant/attempt') {
      if (!activeStep || data.turn !== turn || data.step !== step || requests.length >= 1024)
        invalid();
      const failed = type === 'assistant/attempt' || data.interrupted === true;
      if (!failed && !Array.isArray(data.message?.content)) invalid();
      const usedTool = data.message?.content?.some?.((block) => block?.type === 'tool-call');
      attempt++;
      // Successful events normally carry the same usage as their embedded stream.
      // Take the top-level settlement once; otherwise use the last raw usage chunk.
      const settledUsage =
        data.usage ??
        (Array.isArray(data.stream)
          ? data.stream.findLast((item) => item?.type === 'chunk' && item.chunk?.type === 'usage')
              ?.chunk.usage
          : undefined);
      const usage = counts(settledUsage);
      requests.push({
        mode,
        turn,
        step,
        attempt,
        outcome: failed
          ? 'error'
          : routeChanged
            ? 'route-changed'
            : compacted
              ? 'compacted'
              : usedTool
                ? 'tool'
                : 'ok',
        schematic_tools: null,
        schematic_prompt_present: null,
        reader_prompt_present: null,
        schematic_skill_present: null,
        symbol_inventory_present: null,
        ...usage,
        schematic_tool_schema_tokens: null,
        schematic_prompt_tokens: null,
        measurement_source:
          usage.output_tokens !== null ||
          usage.input_tokens !== null ||
          usage.cached_input_tokens !== null
            ? 'provider-usage'
            : 'host-observation',
        missing_reason: Object.values(usage).includes(null) ? 'multiple' : 'not-observed',
      });
      hostHeaderTools.push({
        turn,
        step,
        attempt,
        tools: toolNames,
        route_changed: routeChanged,
        ...(expectation !== null
          ? { expected_route_match: route === null ? null : route === expectation }
          : {}),
        compacted,
      });
      routeChanged = false;
      compacted = false;
    }
  }
  if (activeTurn || activeStep || requests.length === 0) invalid();
  return {
    schema_version: 'dsh-token-log-projection/1.0',
    scope: 'settled-host-attempts-only',
    host_header_tools: hostHeaderTools,
    ...(checkT16Prompts
      ? {
          host_prompt_sequence: hostPromptSequence,
          out_of_turn_user_messages: outOfTurnUserMessages,
          host_system_log_markers: systemLogMarkers,
        }
      : {}),
    observations: { schema_version: 'schematic-token-observations/1.0', requests },
  };
}

/** The fixed Web experiment: same route and ten inputs as the published protocol. */
export function projectT16Web(bytes, mode) {
  return project(bytes, mode, T16_WEB_ROUTE, true);
}

export function readCompressedTokenLog(file) {
  return zstdDecompressSync(readBounded(file, BYTES, 'session log'), { maxOutputLength: BYTES });
}

function main(args) {
  const [mode, file, format, ...route] = args;
  if (!MODES.includes(mode) || !file) invalid();
  let expectation;
  if (format === '--expect-route') {
    expectation = route.map((part, index) => (index === 2 && part === '-' ? null : part));
    routeExpectation(expectation);
  } else if (format === '--check-t16-web' && route.length === 0) {
    return projectT16Web(readCompressedTokenLog(file), mode);
  } else if (route.length || (format !== undefined && format !== '--observations-only')) {
    invalid();
  }
  const report = project(readCompressedTokenLog(file), mode, expectation);
  return format === '--observations-only' ? report.observations : report;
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
    console.log(JSON.stringify(main(process.argv.slice(2))));
  } catch {
    console.error('DSH_TOKEN_LOG_INVALID');
    process.exitCode = 1;
  }
}
