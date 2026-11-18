/**
 * Model-facing tools.
 *
 * Two tiny gates stay visible in ordinary turns. Everything heavy is registered
 * with a step-time `when` condition, so activation only takes effect on the
 * next model step (DSH resolves the condition once per proposed step).
 */
import { ACTIONS, ProtocolError } from './protocol.js';

const OUTPUT_SCHEMA = {
  type: 'object',
  properties: { ok: { type: 'boolean' } },
  required: ['ok'],
  additionalProperties: true,
};

const EMPTY_PARAMETERS = {
  type: 'object',
  properties: {},
  additionalProperties: false,
};

const HEAVY_ACTIONS = ACTIONS.filter(
  (action) => !['status', 'activate', 'deactivate'].includes(action),
);
const HEAVY_PARAMETERS = {
  type: 'object',
  properties: {
    action: { type: 'string', enum: HEAVY_ACTIONS },
    ir: { type: 'object', additionalProperties: true },
    options: { type: 'object', additionalProperties: true },
    prompt: { type: 'string' },
    role: {
      type: 'string',
      enum: ['crossing_verifier', 'topology_auditor', 'render_author', 'render_reviewer'],
    },
  },
  required: ['action'],
  additionalProperties: false,
};

function renderJson(_args, value) {
  return [{ type: 'text', text: JSON.stringify(value) }];
}

function definition(name, description, parameters, execute) {
  return {
    name,
    description,
    parameters,
    output: { schema: OUTPUT_SCHEMA, render: renderJson },
    execute,
  };
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function assertHeavyArgs(args) {
  if (!isRecord(args)) throw new ProtocolError('INVALID_REQUEST', 'arguments must be an object');
  const allowed = ['action', 'ir', 'options', 'prompt', 'role'];
  for (const key of Object.keys(args)) {
    if (!allowed.includes(key))
      throw new ProtocolError('INVALID_REQUEST', `unknown argument: ${key}`);
  }
  if (typeof args.action !== 'string' || !HEAVY_ACTIONS.includes(args.action)) {
    throw new ProtocolError('UNKNOWN_ACTION', `action must be one of: ${HEAVY_ACTIONS.join(', ')}`);
  }
  if (args.ir !== undefined && !isRecord(args.ir))
    throw new ProtocolError('INVALID_REQUEST', 'ir must be an object');
  if (args.options !== undefined && !isRecord(args.options))
    throw new ProtocolError('INVALID_REQUEST', 'options must be an object');
  if (args.prompt !== undefined && typeof args.prompt !== 'string')
    throw new ProtocolError('INVALID_REQUEST', 'prompt must be a string');
  if (args.role !== undefined && typeof args.role !== 'string')
    throw new ProtocolError('INVALID_REQUEST', 'role must be a string');
}

/**
 * Register the gate and conditional tools.
 * @param {object} ctx Host context.
 * @param {{ operate: Function, active: Set<string>, readConfig: () => object }} runtime
 */
export function registerTools(ctx, runtime) {
  const { operate, active, readConfig } = runtime;
  const enabled = () => readConfig().enabled !== false;
  const activationMode = () => readConfig().activation ?? 'auto';

  const statusTool = definition(
    'schematic_status',
    'Report the schematic workbench state, available actions, renderer and Reader capabilities.',
    EMPTY_PARAMETERS,
    async (_args, exec) =>
      operate({ action: 'status' }, { agent: exec.agent, signal: exec.signal }),
  );
  ctx.effect(() => ctx.tools.register(statusTool), 'schematic: status tool');

  const activateTool = definition(
    'schematic_activate',
    'Enable the schematic workbench for this Session. HTML/IR/render/netlist tools appear on the next model step.',
    EMPTY_PARAMETERS,
    async (_args, exec) =>
      operate({ action: 'activate' }, { agent: exec.agent, signal: exec.signal }),
  );
  ctx.effect(
    () => ctx.tools.register(activateTool, { when: () => enabled() }),
    'schematic: activate tool',
  );

  const deactivateTool = definition(
    'schematic_deactivate',
    'Disable the schematic workbench for this Session and remove its heavy tools.',
    EMPTY_PARAMETERS,
    async (_args, exec) =>
      operate({ action: 'deactivate' }, { agent: exec.agent, signal: exec.signal }),
  );
  ctx.effect(
    () =>
      ctx.tools.register(deactivateTool, {
        when: ({ agent }) => enabled() && Boolean(agent) && active.has(agent.id),
      }),
    'schematic: deactivate tool',
  );

  const heavyTool = definition(
    'schematic',
    'Run one schematic workbench action over an IR: validate, report, components_csv, erc, simulate, preset, power, catalog, route, netlist, render, render_execute, confirm_crossing, examples, reader, role, settings. Returns a JSON envelope.',
    HEAVY_PARAMETERS,
    async (args, exec) => {
      try {
        assertHeavyArgs(args);
      } catch (error) {
        return {
          ok: false,
          error: { code: error.code ?? 'INVALID_REQUEST', message: error.message },
        };
      }
      return operate(
        {
          action: args.action,
          ir: args.ir,
          options: args.options,
          prompt: args.prompt,
          role: args.role,
        },
        { agent: exec.agent, signal: exec.signal },
      );
    },
  );
  ctx.effect(
    () =>
      ctx.tools.register(heavyTool, {
        when: ({ agent }) =>
          enabled() && Boolean(agent) && (activationMode() === 'always' || active.has(agent.id)),
      }),
    'schematic: heavy tool',
  );
}

export { HEAVY_ACTIONS };
