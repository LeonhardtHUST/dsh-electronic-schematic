/**
 * Host plugin wiring: one operation layer behind `/schematic`, the gate tools,
 * the conditional workbench tool, and a scoped prompt section.
 */
import { DEFAULT_CONFIG, normalizePluginConfig } from './config.js';
import { createExecutionRuntime } from './execution.js';
import { createOperations } from './operations.js';
import { parseCommandLine, fail, stringifyEnvelope } from './protocol.js';
import { registerTools } from './tools.js';
import { activationState } from './activation.js';
import { createAutoActivation } from './auto-activation.js';
import { createRequestSeriesBoundary } from './request-series.js';

const PROMPT_SECTION = [
  'A schematic workbench is active for this Session.',
  'Call the `schematic` tool with a JSON action (validate, report, components_csv, erc, simulate, preset, power, catalog, route, netlist, render, draw_text, examples, reader, role, settings).',
  'For explicit R/L/C/DC-V text, draw_text takes options.text: lines schematic-passive/1, circuit NAME, ref NET, then ID NET1 NET2 VALUE UNIT. Use Ohm/H/F/V base units and do not infer undeclared connections.',
  'Never claim a Reader result is verified; image-derived IR stays provisional until the user explicitly confirms it.',
  'Use `/schematic` with the same JSON request for direct UI actions.',
  'If `schematic_deactivate` is available, call it when the schematic task is finished.',
].join('\n');

function readEntryConfig(ctx, fallback) {
  const raw = ctx?.fiber?.entry?.options?.config;
  if (raw === undefined || raw === null) return fallback;
  try {
    return normalizePluginConfig(raw);
  } catch {
    return fallback;
  }
}

export const inject = [
  'commands',
  'tools',
  'systemPrompt',
  'llm',
  'sessionController',
  'agentDefaultModel',
  'attachments',
  'subagents',
];

export function apply(ctx, rawConfig) {
  let initial;
  try {
    initial = normalizePluginConfig(rawConfig);
  } catch (error) {
    if (ctx?.logger?.warn)
      ctx.logger.warn(
        'dsh-electronic-schematic: invalid config; using defaults: %s',
        error?.message,
      );
    initial = { ...DEFAULT_CONFIG };
  }
  const readConfig = () => readEntryConfig(ctx, initial);
  const active = new Set();
  const autoActivation = createAutoActivation(readConfig);
  // Execution is opt-in: the runtime refuses unless `allowBackendExecution`
  // is explicitly enabled in the settings, and delegates only fixed commands to
  // the independent runner over its Unix socket. It never spawns a backend or
  // falls back to direct execution on this path.
  const execution = createExecutionRuntime({ readConfig });
  const operations = createOperations({
    ctx,
    readConfig,
    active,
    autoActivation,
    ...execution,
  });

  const commands =
    ctx.commands ?? (typeof ctx.get === 'function' ? ctx.get('commands') : undefined);
  if (commands && typeof commands.register === 'function') {
    ctx.effect(
      () =>
        commands.register({
          name: 'schematic',
          description:
            'Validate, route, render, or read an electrical schematic IR. Accepts one JSON request.',
          // Raw JSON may contain inline image bytes, annotations, or a complete IR.
          // Keep the paired command events and typed result, not another copy of input.
          recordInput: false,
          input: {
            hint: '{"action":"status"}',
            attachments: true,
          },
          handler: async (invocation) => {
            let request;
            try {
              request = parseCommandLine(invocation.rawInput);
            } catch (error) {
              return {
                kind: 'success',
                text: stringifyEnvelope(fail(error.code ?? 'INVALID_JSON', error.message)),
              };
            }
            if (
              Array.isArray(invocation.attachments) &&
              invocation.attachments.length > 0 &&
              request.action !== 'reader' &&
              request.action !== 'role'
            ) {
              return {
                kind: 'success',
                text: stringifyEnvelope(
                  fail(
                    'INVALID_REQUEST',
                    'attachments are only accepted by reader and role actions',
                  ),
                ),
              };
            }
            const envelope = await operations.operate(request, {
              agent: invocation.agent,
              signal: invocation.signal,
              attachments: invocation.attachments,
            });
            return { kind: 'success', text: stringifyEnvelope(envelope) };
          },
        }),
      'schematic: command',
    );
  }

  const tools = ctx.tools ?? (typeof ctx.get === 'function' ? ctx.get('tools') : undefined);
  const heavyTool =
    typeof tools?.register === 'function'
      ? registerTools(ctx, { operate: operations.operate, active, readConfig, autoActivation })
      : undefined;

  const series =
    heavyTool && typeof tools.get === 'function' ? createRequestSeriesBoundary() : undefined;
  const systemPrompt =
    ctx.systemPrompt ?? (typeof ctx.get === 'function' ? ctx.get('systemPrompt') : undefined);
  if (systemPrompt && typeof systemPrompt.section === 'function') {
    ctx.effect(
      () =>
        systemPrompt.section({
          name: 'schematic:gate',
          order: 500,
          text: (context) => {
            if (!heavyTool) return '';
            // Use definition identity, not the schema name, which another plugin can shadow.
            if (series) {
              if (!context?.toolSet) return '';
              const admitted = tools.get('schematic', context.scope, context.toolSet) === heavyTool;
              series.observe(context, admitted);
              if (!admitted) return '';
            }
            if (!activationState(readConfig(), active, context?.agent, autoActivation).active)
              return '';
            return PROMPT_SECTION;
          },
        }),
      'schematic: prompt section',
    );
  }

  if (typeof ctx.on === 'function') {
    // In rc.5 claim precedes visibility and prompt assembly; pre-step follows
    // both. Revocation protects execution and later steps, not the frozen set.
    ctx.effect(
      () => ctx.on('agent/inbox/claimed', autoActivation.claimed),
      'schematic: route inbox',
    );
    ctx.effect(
      () =>
        ctx.on(
          'agent/pre-step',
          async (payload, next) => {
            const decision = await autoActivation.preStep(payload, next);
            return series ? series.afterStep(payload, decision) : decision;
          },
          { prepend: true },
        ),
      'schematic: verify admitted intent',
    );
    ctx.effect(
      () =>
        ctx.on('session/event', (session, event) => {
          autoActivation.sessionEvent(session, event);
          series?.sessionEvent(session, event);
        }),
      'schematic: release turn',
    );
    ctx.effect(() => ctx.on('agent/status', autoActivation.status), 'schematic: release idle');
    ctx.effect(
      () =>
        ctx.on('agent/disposed', (payload) => {
          const id = payload?.agent?.id ?? payload?.id;
          if (typeof id === 'string') active.delete(id);
          autoActivation.release(payload?.agent);
        }),
      'schematic: activation cleanup',
    );
  }

  return operations;
}
