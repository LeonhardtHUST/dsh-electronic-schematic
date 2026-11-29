/**
 * Model-facing tools.
 *
 * Two tiny gates stay visible in ordinary turns. Everything heavy is registered
 * with a step-time `when` condition, so activation only takes effect on the
 * next model step (DSH resolves the condition once per proposed step).
 */
import { ACTIONS, ProtocolError, fail } from './protocol.js';
import { activationState } from './activation.js';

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
  (action) =>
    ![
      'status',
      'activate',
      'deactivate',
      'simulate_execute',
      'render_execute',
      'confirm_crossing',
    ].includes(action),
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
 * @param {{ operate: Function, active: Set<string>, readConfig: () => object, autoActivation?: object }} runtime
 */
export function registerTools(ctx, runtime) {
  const { operate, active, readConfig, autoActivation } = runtime;
  const state = (agent, options) =>
    activationState(readConfig(), active, agent, autoActivation, options);
  const disabled = () => fail('SCHEMATIC_DISABLED', 'the schematic workbench is disabled');
  const unavailable = () =>
    fail(
      'SCHEMATIC_ACTIVATION_UNAVAILABLE',
      'this activation control is unavailable in the current state',
    );

  const statusTool = definition(
    'schematic_status',
    'Report the schematic workbench state, available actions, renderer and Reader capabilities.',
    EMPTY_PARAMETERS,
    async (_args, { agent, signal }) =>
      state(agent).enabled ? operate({ action: 'status' }, { agent, signal }) : disabled(),
  );
  ctx.effect(
    () => ctx.tools.register(statusTool, { when: ({ agent }) => state(agent).enabled }),
    'schematic: status tool',
  );

  const activateTool = definition(
    'schematic_activate',
    'Enable the schematic workbench. Its tools appear on the next model step.',
    EMPTY_PARAMETERS,
    async (_args, { agent, signal }) => {
      const current = state(agent);
      if (!current.enabled) return disabled();
      if (!current.canActivateFromModel) return unavailable();
      return operate({ action: 'activate' }, { agent, signal });
    },
  );
  ctx.effect(
    () =>
      ctx.tools.register(activateTool, { when: ({ agent }) => state(agent).canActivateFromModel }),
    'schematic: activate tool',
  );

  const deactivateTool = definition(
    'schematic_deactivate',
    'Release the temporarily enabled schematic workbench after the schematic task is done.',
    EMPTY_PARAMETERS,
    async (_args, { agent, signal }) => {
      const current = state(agent);
      if (!current.enabled) return disabled();
      if (!current.canDeactivateFromModel) return unavailable();
      return operate({ action: 'deactivate' }, { agent, signal });
    },
  );
  ctx.effect(
    () =>
      ctx.tools.register(deactivateTool, {
        when: ({ agent }) => state(agent).canDeactivateFromModel,
      }),
    'schematic: deactivate tool',
  );

  const heavyTool = definition(
    'schematic',
    'Run one schematic workbench action over an IR: validate, report, components_csv, erc, simulate (prepare only), preset, power, catalog, route, netlist, render, examples, reader, role, settings. Returns a JSON envelope.',
    HEAVY_PARAMETERS,
    async (args, exec) => {
      const current = state(exec.agent, { admittedOnly: true });
      if (!current.enabled) return disabled();
      if (!current.active)
        return fail('SCHEMATIC_INACTIVE', 'activate the schematic workbench first');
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
        when: ({ agent }) => state(agent).active,
      }),
    'schematic: heavy tool',
  );
  return heavyTool;
}

export { HEAVY_ACTIONS };
