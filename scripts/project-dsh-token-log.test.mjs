import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, realpathSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zstdCompressSync } from 'node:zlib';
import test from 'node:test';
import { project, T16_PROMPTS } from './project-dsh-token-log.mjs';

const privateMarker = 'private-payload-never-echo';
const session = {
  type: 'session',
  version: 4,
  isSeeded: false,
  delegationDepth: 0,
  id: privateMarker,
};
const event = (type, data) => ({ type, data });
const bytes = (events, head = session) =>
  Buffer.from(
    `${[head, ...events.map((e, seq) => ({ ...e, seq }))].map((e) => JSON.stringify(e)).join('\n')}\n`,
  );
const requestHeader = (model) =>
  event('request/header', {
    header: {
      config: { provider: privateMarker, model },
      tools: [
        { name: 'schematic_status' },
        { name: privateMarker, parameters: { payload: privateMarker } },
      ],
    },
  });
const completion = (turn, step, usage) =>
  event('assistant/message', {
    turn,
    step,
    message: { content: [{ type: 'text', text: privateMarker }] },
    usage,
  });
const cycle = (turn, entries, step = 1) => [
  event('turn/start', { turn }),
  event('step/start', { turn, step }),
  ...entries,
  event('step/end', { turn, step }),
  event('turn/end', { turn }),
];
const asChunk = (usage) => ({ type: 'chunk', chunk: { type: 'usage', usage } });

test('projects real-shaped settled retries without claiming provider wire visibility', () => {
  const result = project(
    bytes([
      ...cycle(1, [
        requestHeader('model-1'),
        event('assistant/attempt', {
          turn: 1,
          step: 1,
          stream: [
            asChunk({ inputTokens: 10, outputTokens: 2, totalTokens: 15, cacheReadTokens: 3 }),
          ],
        }),
        event('llm/retry-started', {}),
        {
          ...completion(1, 1, {
            inputTokens: 100,
            outputTokens: 10,
            cacheReadTokens: 4,
            cacheWriteTokens: 6,
            totalTokens: 120,
          }),
          data: {
            ...completion(1, 1, {
              inputTokens: 100,
              outputTokens: 10,
              cacheReadTokens: 4,
              cacheWriteTokens: 6,
              totalTokens: 120,
            }).data,
            stream: [asChunk({ inputTokens: 1, outputTokens: 1, totalTokens: 2 })],
          },
        },
      ]),
      ...cycle(2, [
        event('compaction/summary', {}),
        requestHeader('model-2'),
        completion(2, 1, { inputTokens: 999, outputTokens: 0 }),
      ]),
      ...cycle(3, [
        completion(3, 1, {
          inputTokens: 10,
          outputTokens: 0,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
        }),
      ]),
    ]),
    'auto',
  );
  const rows = result.observations.requests;
  assert.deepEqual(
    rows.map((r) => [
      r.turn,
      r.step,
      r.attempt,
      r.outcome,
      r.input_tokens,
      r.cached_input_tokens,
      r.output_tokens,
    ]),
    [
      [1, 1, 1, 'error', 13, 3, 2],
      [1, 1, 2, 'ok', 110, 4, 10],
      [2, 1, 1, 'route-changed', null, null, 0],
      [3, 1, 1, 'ok', 10, 0, 0],
    ],
  );
  assert.ok(rows.every((r) => r.schematic_tools === null && r.schematic_prompt_present === null));
  assert.deepEqual(result.host_header_tools[2], {
    turn: 2,
    step: 1,
    attempt: 1,
    tools: ['schematic_status'],
    route_changed: true,
    compacted: true,
  });
  assert.ok(!JSON.stringify(result).includes(privateMarker));
});

test('rc.5 headers distinguish an omitted empty tool set from no observed header', () => {
  const header = (properties = {}) =>
    event('request/header', {
      header: { config: { provider: privateMarker, model: 'same-model' }, ...properties },
    });
  const use = { inputTokens: 5, totalTokens: 6, outputTokens: 1 };
  const report = project(
    bytes([
      ...cycle(1, [completion(1, 1, use)]),
      ...cycle(2, [header({ tools: [{ name: 'schematic' }] }), completion(2, 1, use)]),
      ...cycle(3, [header(), completion(3, 1, use)]),
      ...cycle(4, [completion(4, 1, use)]),
      ...cycle(5, [header({ tools: [] }), completion(5, 1, use)]),
    ]),
    'idle',
  );
  assert.deepEqual(
    report.host_header_tools.map(({ tools }) => tools),
    [null, ['schematic'], [], [], []],
  );
  assert.ok(
    report.observations.requests.every(
      ({ schematic_tools, schematic_tool_schema_tokens }) =>
        schematic_tools === null && schematic_tool_schema_tokens === null,
    ),
  );
  assert.throws(() =>
    project(bytes(cycle(1, [header({ tools: null }), completion(1, 1, use)])), 'idle'),
  );
});

test('checks each settled attempt against the requested route without disclosing providers or models', () => {
  const target = ['open-provider', 'open-model', 'max'];
  const header = (provider, model, reasoningEffort) =>
    event('request/header', { header: { config: { provider, model, reasoningEffort } } });
  const result = project(
    bytes([
      ...cycle(1, [completion(1, 1)]),
      ...cycle(2, [header(...target), completion(2, 1)]),
      ...cycle(3, [completion(3, 1)]),
      ...cycle(4, [header(privateMarker, target[1], target[2]), completion(4, 1)]),
      ...cycle(5, [header(target[0], privateMarker, target[2]), completion(5, 1)]),
      ...cycle(6, [header(target[0], target[1], 'high'), completion(6, 1)]),
      ...cycle(7, [header(...target), completion(7, 1)]),
    ]),
    'auto',
    target,
  );
  assert.deepEqual(
    result.host_header_tools.map(({ expected_route_match }) => expected_route_match),
    [null, true, true, false, false, false, true],
  );
  assert.equal(result.observations.requests[6].outcome, 'route-changed');
  for (const secret of [privateMarker, ...target])
    assert.ok(!JSON.stringify(result).includes(secret));
});

test('T16 checks the documented prompt sequence without exporting another session’s text', () => {
  const protocol = readFileSync(new URL('../docs/TOKEN-BASELINE.md', import.meta.url), 'utf8');
  const list = [...protocol.matchAll(/^\d+\. (请[^\n]*)$/gm)].map(([, text]) =>
    text.replaceAll('`', ''),
  );
  assert.deepEqual(list, T16_PROMPTS);
  const user = (text, extra = [], kind = 'user') =>
    event('user/message', {
      role: 'user',
      source: { kind },
      content: [{ type: 'text', text }, ...extra],
    });
  const log = bytes([
    user(privateMarker),
    ...cycle(1, [
      user(T16_PROMPTS[0]),
      user(privateMarker, [], 'runtime-context'),
      completion(1, 1),
    ]),
    ...cycle(2, [user(privateMarker), completion(2, 1)]),
    ...cycle(3, [user(T16_PROMPTS[2], [{ type: 'image', name: privateMarker }]), completion(3, 1)]),
    ...cycle(4, [user(T16_PROMPTS[3]), user(privateMarker), completion(4, 1)]),
    ...cycle(5, [completion(5, 1)]),
    ...cycle(6, [completion(6, 1), user(T16_PROMPTS[5])]),
  ]);
  const result = project(log, 'auto', undefined, true);
  assert.deepEqual(
    result.host_prompt_sequence.map((row) => row.expected_prompt_match),
    [true, false, false, false, null, false],
  );
  assert.equal(result.out_of_turn_user_messages, 1);
  const output = JSON.stringify(result);
  assert.ok(!output.includes(privateMarker));
  for (const prompt of T16_PROMPTS) assert.ok(!output.includes(prompt));
  assert.equal(Object.hasOwn(project(log, 'auto'), 'host_prompt_sequence'), false);
});

test('Web diagnostics count persisted system marker commits without inventing request visibility', () => {
  const workbench = 'A schematic workbench is active for this Session.';
  const reader = 'You are an electrical-schematic image reader and evidence recorder.';
  const system = (turn, text, kind = 'system-prompt') =>
    event('system/message', {
      turn,
      step: 1,
      message: {
        role: 'system',
        source: { kind },
        content: text === null ? [] : [{ type: 'text', text }],
      },
    });
  const log = bytes([
    ...cycle(1, [system(1, `${privateMarker}\n${workbench}`), completion(1, 1)]),
    ...cycle(2, [completion(2, 1)]),
    ...cycle(3, [system(3, null), system(3, reader), completion(3, 1)]),
    ...cycle(4, [system(4, workbench, 'other'), completion(4, 1)]),
  ]);
  const result = project(log, 'always', undefined, true);
  assert.deepEqual(result.host_system_log_markers, {
    text_commits: 2,
    empty_or_unclassified_commits: 2,
    workbench_marker_commits: 1,
    reader_marker_commits: 1,
  });
  assert.ok(
    result.observations.requests.every(
      ({ schematic_prompt_present, reader_prompt_present }) =>
        schematic_prompt_present === null && reader_prompt_present === null,
    ),
  );
  const receipt = JSON.stringify(result);
  for (const text of [privateMarker, workbench, reader]) assert.ok(!receipt.includes(text));
  assert.equal(Object.hasOwn(project(log, 'always'), 'host_system_log_markers'), false);
  assert.throws(
    () =>
      project(bytes(cycle(1, [system(2, workbench), completion(1, 1)])), 'auto', undefined, true),
    /DSH_TOKEN_LOG_INVALID/,
  );
});

test('rejects a nonzero initial sequence and an interior omission even if turns still close', () => {
  const rows = bytes(cycle(1, [requestHeader('fixture'), completion(1, 1)]))
    .toString()
    .trimEnd()
    .split('\n');
  const firstGap = rows.map((line, index) =>
    index === 0 ? line : JSON.stringify({ ...JSON.parse(line), seq: index }),
  );
  const omittedHeader = rows.filter((_, index) => index !== 3);
  for (const lines of [firstGap, omittedHeader]) {
    assert.throws(
      () => project(Buffer.from(`${lines.join('\n')}\n`), 'auto'),
      /DSH_TOKEN_LOG_INVALID/,
    );
  }
});

test('rejects delegated, truncated and inconsistent input', () => {
  const events = cycle(1, [
    requestHeader('m'),
    completion(1, 1, { inputTokens: 2, outputTokens: 1, totalTokens: 3 }),
  ]);
  for (const log of [
    bytes(events, { ...session, delegationDepth: 1 }),
    bytes(events, { ...session, isSeeded: true }),
    bytes(events).subarray(0, -1),
    bytes(events.slice(0, -1)),
    bytes(cycle(1, [completion(1, 1, { inputTokens: 2, outputTokens: 1, totalTokens: 2 })])),
    bytes(
      cycle(1, [
        completion(1, 1, {
          inputTokens: 2,
          outputTokens: 1,
          totalTokens: 8,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
        }),
      ]),
    ),
    bytes(cycle(1, [completion(2, 1)])),
  ])
    assert.throws(() => project(log, 'auto'));
});

test('compressed CLI feeds the existing summarizer and refuses input without leaking it', (t) => {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'dsh-token-project-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const fn = join(dir, 'session.v4.jsonl.zstd');
  writeFileSync(
    fn,
    zstdCompressSync(
      bytes(
        Array.from({ length: 10 }, (_, i) =>
          cycle(i + 1, [
            completion(i + 1, 1, { inputTokens: 10, outputTokens: 1, totalTokens: 11 }),
          ]),
        ).flat(),
      ),
    ),
  );
  const run = (script, args) =>
    spawnSync(process.execPath, [fileURLToPath(new URL(script, import.meta.url)), ...args], {
      encoding: 'utf8',
      timeout: 20000,
    });
  const observed = run('./project-dsh-token-log.mjs', ['idle', fn, '--observations-only']);
  assert.equal(observed.status, 0, observed.stderr);
  assert.ok(!observed.stdout.includes(privateMarker));
  const checked = run('./project-dsh-token-log.mjs', [
    'idle',
    fn,
    '--expect-route',
    'some-provider',
    'some-model',
    'max',
  ]);
  assert.equal(checked.status, 0, checked.stderr);
  assert.ok(
    JSON.parse(checked.stdout).host_header_tools.every((row) => row.expected_route_match === null),
  );
  const web = run('./project-dsh-token-log.mjs', ['idle', fn, '--check-t16-web']);
  assert.equal(web.status, 0, web.stderr);
  assert.equal(JSON.parse(web.stdout).host_prompt_sequence.length, 10);
  assert.ok(
    JSON.parse(web.stdout).host_header_tools.every((row) => row.expected_route_match === null),
  );
  const incomplete = run('./project-dsh-token-log.mjs', [
    'idle',
    fn,
    '--expect-route',
    privateMarker,
  ]);
  assert.equal(incomplete.status, 1);
  assert.equal(incomplete.stderr, 'DSH_TOKEN_LOG_INVALID\n');
  assert.equal(incomplete.stdout, '');
  const output = join(dir, 'observations.json');
  writeFileSync(output, observed.stdout);
  const summary = run('./summarize-token-baseline.mjs', [output]);
  assert.equal(summary.status, 0, summary.stderr);
  assert.equal(JSON.parse(observed.stdout).requests.length, 10);
  writeFileSync(fn, zstdCompressSync(Buffer.from(`{${privateMarker}\n`)));
  const failure = run('./project-dsh-token-log.mjs', ['auto', fn]);
  assert.equal(failure.status, 1);
  assert.equal(failure.stdout, '');
  assert.equal(failure.stderr, 'DSH_TOKEN_LOG_INVALID\n');
});
