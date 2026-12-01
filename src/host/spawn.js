/**
 * Native in-process Spawn helper shared by the Reader and role jobs.
 *
 * It never invents provider policy: callers authorize the route against the
 * Session policy first, then this helper enforces provider capabilities,
 * cancellation, and result settlement.
 */
import { Buffer } from 'node:buffer';
import { parseUniqueJson } from '../core/json-text.js';
import { ProtocolError } from './protocol.js';
import { watchSpawnOutputUsage } from './spawn-usage.js';

// Absolute DSH depth: only the first delegation level may run a schematic job.
const SCHEMATIC_SPAWN_MAX_DEPTH = 1;

/** Resolve an optional Host service without requiring it in the plugin inject list. */
function service(ctx, name) {
  try {
    return typeof ctx?.get === 'function' ? ctx.get(name) : ctx?.[name];
  } catch {
    return undefined;
  }
}

export function childNeedsOptions(route, parent) {
  if (route.provider !== parent.provider || route.model !== parent.model) return true;
  // The same route inherits effort automatically; only an explicitly different
  // effort needs an override. Omission preserves the parent's adapter default.
  const requested = route.reasoning_effort ?? null;
  const inherited = parent.reasoningEffort ?? null;
  return requested !== null && requested !== inherited;
}

/**
 * Start one spawn child and await its terminal result.
 * @param {object} ctx Host context with `subagents`.
 * @param {{
 *   agent: object, signal?: AbortSignal, prompt: object[], route: object,
 *   parent: object, presetId?: string|null, label: string,
 *   unavailableCode?: string, unavailableMessage?: string,
 * }} options
 */
export async function runSpawn(ctx, options) {
  const {
    agent,
    signal,
    prompt,
    route,
    parent,
    presetId = null,
    label,
    unavailableCode = 'READER_UNAVAILABLE',
    unavailableMessage = 'the spawn subagent provider is not mounted',
  } = options;
  const requireLiveRequest = () => {
    if (signal?.aborted) throw new ProtocolError('ABORTED', 'operation was cancelled');
  };
  requireLiveRequest();
  const spawn =
    typeof ctx.subagents?.getProvider === 'function'
      ? ctx.subagents.getProvider('spawn')
      : undefined;
  if (!spawn) throw new ProtocolError(unavailableCode, unavailableMessage);
  if (spawn.capabilities?.depthLimit !== true) {
    throw new ProtocolError(
      unavailableCode,
      'the spawn provider cannot enforce a delegation depth limit',
    );
  }
  if (childNeedsOptions(route, parent) && !spawn.capabilities?.agentOptions) {
    throw new ProtocolError(
      unavailableCode,
      'the spawn provider cannot override child model options',
    );
  }
  if (presetId !== null && !spawn.capabilities?.agentPreset) {
    throw new ProtocolError(unavailableCode, 'the spawn provider cannot select an Agent Preset');
  }
  // A configured preset is a security boundary for the child: refuse to start when
  // the Host cannot prove the preset is registered, rather than silently inheriting
  // the parent's tool authority.
  const presets = service(ctx, 'agentPresets');
  const presetUnavailable = () =>
    new ProtocolError(
      'SPAWN_PRESET_UNAVAILABLE',
      `the configured child Agent Preset is not available: ${presetId}`,
    );
  if (presetId !== null) {
    if (typeof presets?.inspectCompositions !== 'function') throw presetUnavailable();
    let registered;
    try {
      registered = presets
        .inspectCompositions()
        .some((composition) => composition.id === presetId && composition.broken === undefined);
    } catch {
      throw presetUnavailable();
    }
    if (!registered) throw presetUnavailable();
  }
  const agentOptions = childNeedsOptions(route, parent)
    ? {
        provider: route.provider,
        model: route.model,
        ...(route.reasoning_effort === null || route.reasoning_effort === undefined
          ? {}
          : { reasoningEffort: route.reasoning_effort }),
      }
    : undefined;

  const usageWatch = watchSpawnOutputUsage(ctx, agent);
  let activation;
  try {
    activation = await ctx.subagents.startActivation({
      provider: 'spawn',
      label,
      prompt,
      parent: agent,
      signal,
      delivery: 'caller',
      maxDepth: SCHEMATIC_SPAWN_MAX_DEPTH,
      ...(usageWatch ? { childId: usageWatch.childId } : {}),
      ...(agentOptions === undefined ? {} : { agentOptions }),
      ...(presetId === null ? {} : { agentPreset: presetId }),
    });
  } catch (error) {
    usageWatch?.close();
    if (signal?.aborted) throw new ProtocolError('ABORTED', 'operation was cancelled');
    if (error?.name === 'SubagentDepthError') {
      throw new ProtocolError(
        'SPAWN_DEPTH_LIMIT',
        'schematic jobs cannot delegate from a child session',
      );
    }
    throw new ProtocolError(
      'READER_FAILED',
      `subagent could not start: ${error?.message ?? 'unknown error'}`,
    );
  }

  if (presetId !== null) {
    const child = service(ctx, 'agents')?.get?.(activation.childId);
    let applied;
    try {
      applied = child === undefined ? undefined : presets.composedPreset(child.ctx);
    } catch {
      applied = undefined;
    }
    if (applied !== presetId) {
      usageWatch?.close();
      await activation.dispose?.().catch(() => {});
      throw new ProtocolError(
        'SPAWN_PRESET_UNAVAILABLE',
        `the child did not bind the configured Agent Preset: ${presetId}`,
      );
    }
  }

  const onAbort = () => {
    if (typeof activation.dispose === 'function') activation.dispose().catch(() => {});
  };
  try {
    if (signal?.aborted) onAbort();
    else signal?.addEventListener?.('abort', onAbort, { once: true });
    const result = await activation.result;
    // Native disposal may preserve an already captured result. Cancellation
    // still belongs to the caller: never publish the captured result or usage.
    requireLiveRequest();
    return { result, usage: usageWatch?.read(activation.childId) };
  } catch (error) {
    if (signal?.aborted) throw new ProtocolError('ABORTED', 'operation was cancelled');
    throw new ProtocolError(
      'READER_FAILED',
      `subagent failed: ${error?.message ?? 'unknown error'}`,
    );
  } finally {
    signal?.removeEventListener?.('abort', onAbort);
    usageWatch?.close();
  }
}

const MAX_MODEL_REPLY_BYTES = 1024 * 1024;
const MAX_MODEL_REPLY_BLOCKS = 4096;

export function childText(result) {
  if (!Array.isArray(result?.output)) return '';
  const oversized = () =>
    new ProtocolError('MODEL_REPLY_TOO_LARGE', 'model reply exceeds parsing limits');
  if (result.output.length > MAX_MODEL_REPLY_BLOCKS) throw oversized();
  const parts = [];
  let bytes = 0;
  for (const block of result.output) {
    if (block?.type !== 'text' || typeof block.text !== 'string') continue;
    if (block.text.length > MAX_MODEL_REPLY_BYTES - bytes) throw oversized();
    bytes += Buffer.byteLength(block.text, 'utf8') + (parts.length ? 1 : 0);
    if (bytes > MAX_MODEL_REPLY_BYTES) throw oversized();
    parts.push(block.text);
  }
  return parts.join('\n').trim();
}

/** One object as raw JSON or alone in a single optionally JSON-tagged fence. */
export function parseModelJson(text) {
  const value = text.trim();
  const fence = /^```(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n```$/i.exec(value);
  try {
    const parsed = parseUniqueJson(fence?.[1] ?? value);
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed))
      throw new Error('not an object');
    return parsed;
  } catch {
    throw new ProtocolError(
      'READER_FAILED',
      'model output must be a single unambiguous JSON object',
    );
  }
}
