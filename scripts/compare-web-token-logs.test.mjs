import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { zstdCompressSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { compareWebLogs } from './compare-web-token-logs.mjs';
import { T16_PROMPTS } from './project-dsh-token-log.mjs';

const privateValue = 'sensitive-unrelated-fixture';
const modes = ['idle', 'auto', 'always'];
const tools = [[], ['schematic_activate', 'schematic_status'], ['schematic', 'schematic_status']];
function arm(
  mode,
  { id = mode, cwd = `/tmp/${privateValue}`, preset = 'standard', bad = '' } = {},
) {
  const index = modes.indexOf(mode);
  const events = [];
  const add = (type, data) => events.push({ seq: events.length, type, data });
  for (let turn = 1; turn <= (bad === 'incomplete' ? 9 : 10); turn++) {
    const step = 1;
    add('turn/start', { turn });
    add('step/start', { turn, step });
    if (turn === 1)
      add('system/message', {
        turn,
        step,
        message: {
          role: 'system',
          source: { kind: 'system-prompt' },
          content: [
            {
              type: 'text',
              text:
                mode === 'always'
                  ? 'A schematic workbench is active for this Session.'
                  : privateValue,
            },
          ],
        },
      });
    add('user/message', {
      source: { kind: 'user' },
      content: [{ type: 'text', text: bad === 'prompt' ? privateValue : T16_PROMPTS[turn - 1] }],
    });
    if (turn === 1)
      add('request/header', {
        header: {
          config: {
            provider: 'dsh-opencode-go',
            model: 'deepseek-v4.1-flash',
            reasoningEffort: bad === 'route' ? 'high' : 'max',
          },
          tools: (bad === 'tools' ? [] : tools[index]).map((name) => ({ name })),
        },
      });
    add('assistant/message', {
      turn,
      step,
      message: { content: [{ type: 'text', text: privateValue }] },
      usage: {
        outputTokens: 2,
        totalTokens: 102 + index,
        ...(bad === 'no-cache' ? {} : { cacheReadTokens: 1 }),
      },
    });
    add('step/end', { turn, step });
    add('turn/end', { turn, reason: { kind: bad === 'aborted' ? 'aborted' : 'completed' } });
  }
  const header = {
    type: 'session',
    version: 4,
    isSeeded: false,
    delegationDepth: 0,
    id: `${privateValue}-${id}`,
    cwd,
    agentPreset: preset,
  };
  return Buffer.from([header, ...events].map((value) => JSON.stringify(value)).join('\n') + '\n');
}

test('three matched settled Host logs disclose only derived evidence and raw deltas', () => {
  const result = compareWebLogs([arm('idle'), arm('auto', { bad: 'no-cache' }), arm('always')]);
  assert.equal(result.comparable_host_logs, true);
  assert.equal(result.arms.auto.target_route_matches, 10);
  assert.equal(result.arms.always.expected_host_tool_snapshots, 10);
  assert.equal(result.arms.always.host_system_log_markers.workbench_marker_commits, 1);
  assert.equal(result.arms.auto.host_system_log_markers.workbench_marker_commits, 0);
  assert.equal(result.comparisons.always_minus_idle.metrics.input_tokens.ten_turn_delta, 20);
  assert.equal(result.comparisons.auto_minus_idle.metrics.cached_input_tokens.ten_turn_delta, null);
  assert.equal(result.final_adapter_tool_and_prompt_visibility, null);
  const text = JSON.stringify(result);
  for (const value of [privateValue, 'dsh-opencode-go', ...T16_PROMPTS])
    assert.ok(!text.includes(value));
});

for (const issue of [
  'reuse',
  'cwd',
  'preset',
  'prompt',
  'route',
  'tools',
  'incomplete',
  'aborted',
]) {
  test(`withholds deltas for a ${issue} mismatch`, () => {
    const idle = arm('idle');
    const auto =
      issue === 'reuse'
        ? idle
        : arm(
            'auto',
            issue === 'cwd'
              ? { cwd: '/different' }
              : issue === 'preset'
                ? { preset: 'custom' }
                : { bad: issue },
          );
    const always = arm('always', issue === 'tools' ? { bad: issue } : {});
    const result = compareWebLogs([idle, auto, always]);
    assert.equal(result.comparable_host_logs, false);
    assert.equal(result.comparisons, null);
  });
}

test('CLI accepts distinct compressed logs and returns exit 2 without deltas for a reused arm', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 't16-web-logs-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const files = modes.map((mode) => {
    const path = join(dir, `${mode}.zstd`);
    writeFileSync(path, zstdCompressSync(arm(mode)));
    return path;
  });
  const tool = fileURLToPath(new URL('./compare-web-token-logs.mjs', import.meta.url));
  const run = (paths) =>
    spawnSync(process.execPath, [tool, ...paths], { encoding: 'utf8', timeout: 5000 });
  const ok = run(files);
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(JSON.parse(ok.stdout).comparable_host_logs, true);
  const reused = run([files[0], files[0], files[2]]);
  assert.equal(reused.status, 2, reused.stderr);
  assert.equal(JSON.parse(reused.stdout).comparisons, null);
  assert.ok(!reused.stdout.includes(dir));
});

test('CLI refuses invalid inputs without echoing paths or arguments', () => {
  const tool = fileURLToPath(new URL('./compare-web-token-logs.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [tool, privateValue, privateValue, privateValue], {
    encoding: 'utf8',
  });
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr, 'T16_WEB_LOGS_INVALID\n');
});
