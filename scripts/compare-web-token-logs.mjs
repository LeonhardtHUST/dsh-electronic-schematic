#!/usr/bin/env node
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compare } from './compare-token-baseline.mjs';
import { projectT16Web, readCompressedTokenLog } from './project-dsh-token-log.mjs';

const MODES = ['idle', 'auto', 'always'];
const LIGHT_TOOLS = new Set(['schematic_status', 'schematic_activate']);

function matchesMode(tools, mode) {
  if (!tools) return false;
  if (mode === 'idle') return tools.length === 0;
  if (mode === 'auto') return tools.every((tool) => LIGHT_TOOLS.has(tool));
  return tools.includes('schematic');
}

/** Only log-derived facts; never equate the Host view with the provider wire or settings. */
export function compareWebLogs(logs) {
  if (!Array.isArray(logs) || logs.length !== MODES.length) throw new Error();
  const notes = logs.map((bytes, index) => {
    const mode = MODES[index];
    const projection = projectT16Web(bytes, mode);
    // Session IDs are compared in memory solely to reject a reused arm; never emit them.
    const header = JSON.parse(bytes.subarray(0, bytes.indexOf(10)).toString('utf8'));
    if (typeof header.id !== 'string' || !header.id || header.id.length > 256) throw new Error();
    return { mode, projection, header };
  });
  const distinctSessions = new Set(notes.map(({ header }) => header.id)).size === 3;
  const matchingCwd = notes.every(
    ({ header }) =>
      typeof header.cwd === 'string' && header.cwd !== '' && header.cwd === notes[0].header.cwd,
  );
  const matchingPreset = notes.every(
    ({ header }) => header.agentPreset === notes[0].header.agentPreset,
  );
  const compared = compare({
    schema_version: 'schematic-token-observations/1.0',
    requests: notes.flatMap(({ projection }) => projection.observations.requests),
  });
  const arms = Object.fromEntries(
    notes.map(({ mode, projection }) => {
      const attempts = projection.host_header_tools;
      const prompts = projection.host_prompt_sequence;
      return [
        mode,
        {
          settled_attempts: attempts.length,
          completed_turns: prompts.filter((turn) => turn.host_turn_completed === true).length,
          missing_turns: compared.arms[mode].missing_turns,
          non_baseline_turns: compared.arms[mode].non_baseline_turns,
          target_route_matches: attempts.filter((attempt) => attempt.expected_route_match === true)
            .length,
          target_prompt_matches: prompts.filter((turn) => turn.expected_prompt_match === true)
            .length,
          out_of_turn_user_messages: projection.out_of_turn_user_messages,
          host_system_log_markers: projection.host_system_log_markers,
          expected_host_tool_snapshots: attempts.filter(({ tools }) => matchesMode(tools, mode))
            .length,
        },
      ];
    }),
  );
  const eligible =
    distinctSessions &&
    matchingCwd &&
    matchingPreset &&
    MODES.every((mode) => {
      const arm = arms[mode];
      return (
        compared.arms[mode].comparable_run_shape &&
        arm.completed_turns === 10 &&
        arm.target_route_matches === 10 &&
        arm.target_prompt_matches === 10 &&
        arm.out_of_turn_user_messages === 0 &&
        arm.expected_host_tool_snapshots === 10
      );
    });
  return {
    schema_version: 't16-web-host-comparison/1.0',
    scope: 'settled-host-log-shape-and-raw-token-deltas-only',
    distinct_sessions: distinctSessions,
    matching_workspace_directory: matchingCwd,
    matching_recorded_agent_preset: matchingPreset,
    arms,
    comparable_host_logs: eligible,
    comparisons: eligible ? compared.comparisons : null,
    final_adapter_tool_and_prompt_visibility: null,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.length !== 5) throw new Error();
    const receipt = compareWebLogs(process.argv.slice(2).map(readCompressedTokenLog));
    console.log(JSON.stringify(receipt, null, 2));
    if (!receipt.comparable_host_logs) process.exitCode = 2;
  } catch {
    console.error('T16_WEB_LOGS_INVALID');
    process.exitCode = 1;
  }
}
