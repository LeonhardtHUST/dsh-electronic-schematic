/**
 * One Host operation layer.
 *
 * The `/schematic` command, the model tools, and (indirectly) the workbench UI
 * all call `operate`. Client-supplied catalogs and main routes are ignored: the
 * live DSH services are the only source of model facts.
 */
import { createHash } from 'node:crypto';
import { readSpec, requireRecord, validateRoutingConfig } from '../core/data.js';
import {
  LOGIC_CATEGORY,
  LOGIC_GATE_TYPES,
  LOGIC_STYLES,
  canonicalLogicType,
} from '../core/logic-styles.js';
import { analyzeIR } from '../core/topology.js';
import { HUMAN_REVIEW_FIELDS, crossingTargetOwners } from '../core/crossing-targets.js';
import {
  validateIRLifecycle,
  topologyFingerprint,
  createIRRevision,
  applyCrossingConfirmation,
  digestRecord,
  hashIR,
  validateIRRevision,
} from '../core/ir-lifecycle.js';
import { runERC } from '../core/erc.js';
import { exportComponentsCsv } from '../core/components-csv.js';
import { isSimulationExecutionEligible, prepareSimulation } from '../core/simulation.js';
import { executeSimulation } from '../core/simulation-runner.js';
import { resolvePreset, resolvePower, checkPowerIntegrity } from '../core/policies.js';
import { resolveReader, resolveRole, asAgentOptions } from '../core/routing.js';
import { exportSpice } from '../core/spice.js';
import { parsePassiveText } from '../core/passive-text.js';
import {
  loadCatalog,
  currentSelection,
  readSessionPolicy,
  authorizeRoute,
  publicCatalog,
} from './catalog.js';
import { renderSchematic, rendererAvailable } from './render.js';
import { executeGeneratedSource, validateExecutionOptions } from '../render/executor.js';
import { runReader } from './reader.js';
import { requireEnabledRole, runRole } from './roles.js';
import { ProtocolError, ACTIONS, ok, fail, requireRequest, actionOptions } from './protocol.js';
import { activationState } from './activation.js';
import {
  RENDER_GRANT_FIELDS,
  RUNNER_HEX_PATTERN,
  RUNNER_NONCE_PATTERN,
  SIMULATION_GRANT_FIELDS,
} from './runner-client.js';
import {
  adaptReaderConfig,
  configFromSettings,
  publicSettings,
  routingConfig,
  saveSettings,
  settingsPersistence,
  settingsView,
  startJob,
  validateSettingsPatch,
} from './config.js';

const OFF_ACTIONS = new Set(['status', 'settings', 'save_settings', 'deactivate']);
const SIMULATION_OPTIONS = ['analysis', 'step', 'stop', 'sweep', 'points', 'start'];

function effectiveImageLimit(configured, requested) {
  const hostCap = Number.isSafeInteger(configured) && configured > 0 ? configured : 4;
  if (requested === undefined) return hostCap;
  if (!Number.isSafeInteger(requested) || requested < 1)
    throw new ProtocolError('INVALID_REQUEST', 'maxImages must be a positive integer');
  return Math.min(hostCap, requested);
}
/** Stable codes for the two one-shot grant flows. */
const EXECUTION_CODES = Object.freeze({
  render: Object.freeze({
    missing: 'RENDER_AUTH_REQUIRED',
    invalid: 'RENDER_AUTH_INVALID',
    expired: 'RENDER_AUTH_EXPIRED',
    replay: 'RENDER_AUTH_REPLAY',
    source: 'RENDER_SOURCE_MISMATCH',
  }),
  simulate: Object.freeze({
    missing: 'SIMULATION_AUTH_REQUIRED',
    invalid: 'SIMULATION_AUTH_INVALID',
    expired: 'SIMULATION_AUTH_EXPIRED',
    replay: 'SIMULATION_AUTH_REPLAY',
    source: 'SIMULATION_NETLIST_MISMATCH',
  }),
});

const EXECUTION_TIMEOUT_MS = Object.freeze({ min: 100, max: 120_000, default: 30_000 });
const RUNNER_HEALTH_TIMEOUT_MS = 2000;

function executionTimeout(value) {
  const timeoutMs = value === undefined ? EXECUTION_TIMEOUT_MS.default : value;
  if (
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < EXECUTION_TIMEOUT_MS.min ||
    timeoutMs > EXECUTION_TIMEOUT_MS.max
  )
    throw new ProtocolError(
      'RENDER_EXECUTION_INVALID',
      `timeoutMs must be between ${EXECUTION_TIMEOUT_MS.min} and ${EXECUTION_TIMEOUT_MS.max}`,
    );
  return timeoutMs;
}

function sha256Hex(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function isAbort(error) {
  return error?.name === 'AbortError' || error?.code === 'ABORT_ERR';
}

/** Grant factories are Host wiring; a request cannot supply one. */
function requireRunnerClient(client) {
  if (
    !client ||
    typeof client.verifyGrant !== 'function' ||
    typeof client.issueGrant !== 'function' ||
    typeof client.health !== 'function'
  )
    throw new ProtocolError(
      'RUNNER_UNAVAILABLE',
      'the independent runner client is not wired; backend execution is unavailable',
    );
  return client;
}

function runnerFailure(error, fallback = 'RUNNER_UNAVAILABLE') {
  if (isAbort(error)) return error;
  const code =
    typeof error?.code === 'string' && error.code.startsWith('RUNNER_') ? error.code : fallback;
  return new ProtocolError(code, error?.message ?? 'runner request failed');
}

function requireGrant(options, kind) {
  const codes = EXECUTION_CODES[kind];
  const grant = options.grant;
  if (grant === undefined || grant === null)
    throw new ProtocolError(
      codes.missing,
      'this action requires the one-shot grant returned by confirm_execution',
    );
  if (typeof grant !== 'object' || Array.isArray(grant))
    throw new ProtocolError(
      codes.invalid,
      'options.grant must be the grant object returned by confirm_execution; a bare token is not accepted',
    );
  return grant;
}

/** Enforce the exact field set and value types of one grant kind. */
function validateGrantShape(grant, kind) {
  const codes = EXECUTION_CODES[kind];
  const invalid = (message) => new ProtocolError(codes.invalid, message);
  const expected = kind === 'render' ? RENDER_GRANT_FIELDS : SIMULATION_GRANT_FIELDS;
  const keys = Object.keys(grant);
  if (keys.length !== expected.length || !keys.every((key) => expected.includes(key)))
    throw invalid('grant fields do not match the execution contract');
  if (typeof grant.token !== 'string' || !RUNNER_HEX_PATTERN.test(grant.token))
    throw invalid('grant token is malformed');
  if (typeof grant.nonce !== 'string' || !RUNNER_NONCE_PATTERN.test(grant.nonce))
    throw invalid('grant nonce is malformed');
  if (!Number.isSafeInteger(grant.expires_at)) throw invalid('grant expiry is malformed');
  if (!Number.isSafeInteger(grant.timeout_ms)) throw invalid('grant timeout is malformed');
  try {
    executionTimeout(grant.timeout_ms);
  } catch {
    throw invalid('grant timeout is out of range');
  }
  if (
    typeof grant.topology_fingerprint !== 'string' ||
    !RUNNER_HEX_PATTERN.test(grant.topology_fingerprint)
  )
    throw invalid('grant topology fingerprint is malformed');
  if (kind === 'render') {
    if (grant.backend !== 'circuitikz' && grant.backend !== 'schemdraw')
      throw invalid('grant backend is not executable');
    if (typeof grant.source_sha256 !== 'string' || !RUNNER_HEX_PATTERN.test(grant.source_sha256))
      throw invalid('grant source hash is malformed');
  } else {
    if (grant.analysis !== 'op') throw invalid('grant analysis is malformed');
    if (typeof grant.netlist_sha256 !== 'string' || !RUNNER_HEX_PATTERN.test(grant.netlist_sha256))
      throw invalid('grant netlist hash is malformed');
  }
  return grant;
}

function assertGrantFresh(grant, kind, now = Date.now()) {
  if (grant.expires_at <= now)
    throw new ProtocolError(
      EXECUTION_CODES[kind].expired,
      'the execution grant has expired; confirm execution again',
    );
}

async function verifyGrantSignature(client, grant, kind) {
  let valid;
  try {
    valid = await client.verifyGrant(grant);
  } catch (error) {
    if (isAbort(error)) throw error;
    throw new ProtocolError('RUNNER_UNAVAILABLE', error?.message ?? 'runner client is unavailable');
  }
  if (valid !== true)
    throw new ProtocolError(
      EXECUTION_CODES[kind].invalid,
      'grant signature does not verify with the runner secret',
    );
}

async function requireRunnerHealth(client, signal, abortCode) {
  let health;
  try {
    health = await client.health({ signal, timeoutMs: RUNNER_HEALTH_TIMEOUT_MS });
  } catch (error) {
    if (isAbort(error))
      throw new ProtocolError(abortCode, 'execution was canceled before the runner answered');
    throw new ProtocolError('RUNNER_UNAVAILABLE', error?.message ?? 'runner health check failed');
  }
  if (health?.ok !== true)
    throw new ProtocolError('RUNNER_UNAVAILABLE', 'runner health check failed');
  return health;
}

function runnerFacts(health) {
  return {
    version: typeof health?.version === 'string' ? health.version : '',
    protocol: typeof health?.protocol === 'string' ? health.protocol : null,
  };
}

function jobView(job) {
  return { id: job.id, startedAt: job.startedAt, configHash: job.configHash };
}

function simulationOptions(options) {
  return Object.fromEntries(
    SIMULATION_OPTIONS.filter((key) => options[key] !== undefined).map((key) => [
      key,
      options[key],
    ]),
  );
}

function json(value) {
  // Every canonical result crosses the command/tool boundary as JSON data.
  return JSON.parse(JSON.stringify(value));
}

function errorCode(error) {
  if (error instanceof ProtocolError) return error;
  if (error?.name === 'AbortError') return new ProtocolError('ABORTED', 'operation was cancelled');
  if (error?.name === 'ModelRouteError') return new ProtocolError('ROUTE_ERROR', error.message);
  if (error?.name === 'IRLifecycleError')
    return new ProtocolError(error.code, error.message, error.details);
  if (error?.code === 'SYMBOL_UNVERIFIED')
    return new ProtocolError(error.code, error.message, error.details);
  if (error?.code === 'RENDER_UNAVAILABLE')
    return new ProtocolError('RENDER_UNAVAILABLE', error.message);
  if (
    (error?.name === 'SimulationConfigError' || error?.name === 'SimulationRunnerError') &&
    typeof error.code === 'string'
  )
    return new ProtocolError(error.code, error.message);
  if (
    error?.code === 'SANDBOX_DENIED' ||
    (typeof error?.code === 'string' &&
      (error.code.startsWith('RENDER_') || error.code.startsWith('RUNNER_')))
  ) {
    return new ProtocolError(error.code, error.message);
  }
  if (error?.code === 'ENOENT')
    return new ProtocolError('CORE_ERROR', 'a required specification file is missing');
  return new ProtocolError('CORE_ERROR', error?.message ?? String(error));
}

function requireAgent(env) {
  if (!env.agent) throw new ProtocolError('INVALID_REQUEST', 'this action requires a live Agent');
  return env.agent;
}

function requireIr(request) {
  if (!request.ir) throw new ProtocolError('INVALID_REQUEST', 'ir is required for this action');
  return request.ir;
}

const isImageDerived = (ir) =>
  ['photo', 'scan', 'screenshot'].includes(ir?.source?.kind) ||
  (ir?.provenance !== null &&
    typeof ir?.provenance === 'object' &&
    Object.hasOwn(ir.provenance, 'reader'));

const hasHumanReview = (ir) =>
  (Array.isArray(ir?.observations?.crossings)
    ? ir.observations.crossings.some((crossing) => Object.hasOwn(crossing, HUMAN_REVIEW_FIELDS[0]))
    : false) ||
  (Array.isArray(ir?.uncertainties)
    ? ir.uncertainties.some((item) => Object.hasOwn(item, HUMAN_REVIEW_FIELDS[1]))
    : false) ||
  // A Reader-sourced document may not verify its own crossing convention: the
  // Reader rejects that field, and a hand-made image IR claiming it could turn
  // a bare X into a connected net.
  (isImageDerived(ir) && ir?.interpretation?.convention_verified === true);

// Human review is written only by confirm_crossing, which returns the matching
// revision state. A bare IR can carry the same field names, so the export
// actions accept them only together with that state and its hash.
function requireReviewedState(request, issuedReviews) {
  const raw = requireIr(request);
  const { revision_state: state, ...ir } = raw;
  if (!hasHumanReview(ir)) return;
  const unverified = () =>
    new ProtocolError(
      'IR_CONFIRMATION_UNVERIFIED',
      'human review fields require the revision state returned by confirm_crossing',
    );
  if (!state) throw unverified();
  let validated;
  try {
    validated = validateIRRevision(state);
  } catch {
    throw unverified();
  }
  if (validated.hash !== hashIR(ir)) throw unverified();
  // Only records written by confirm_crossing in this process count; a client
  // cannot mint them, and validate cannot launder a forged state into one.
  if (
    !reviewRecords(ir).every((entry) => {
      const digest = reviewDigest(ir, entry);
      return digest !== null && issuedReviews.has(digest);
    })
  )
    throw unverified();
}

function safeRoute(route) {
  return {
    provider: route.provider,
    model: route.model,
    reasoning_effort: route.reasoning_effort ?? null,
    reasoning_source: route.reasoning_source,
    image_capable: route.image_capable,
    selection_source: route.selection_source,
  };
}

const POWER_CONTROLS = [
  'supply_pins',
  'supply_rails',
  'ground_references',
  'power_domain_labels',
  'reference_voltage_pins',
  'external_pullups',
  'hidden_power_annotation',
  'shared_power_unit',
];

/**
 * The renderer consumes a power context/options object, not a resolved display
 * object. Accept either from the UI and normalize to the renderer contract.
 */
function normalizePowerPresentation(value, defaultContext) {
  const diagramContext = defaultContext ?? 'textbook_concept';
  if (value === undefined || value === null) return { diagram_context: diagramContext };
  if (typeof value === 'string') return { diagram_context: value };
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new ProtocolError(
      'INVALID_REQUEST',
      'powerPresentation must be a context string or object',
    );
  }
  if (typeof value.diagram_context === 'string') return value;
  if (value.user_settings !== undefined || value.instance_overrides !== undefined) {
    return {
      diagram_context: diagramContext,
      ...(value.user_settings === undefined ? {} : { user_settings: value.user_settings }),
      ...(value.instance_overrides === undefined
        ? {}
        : { instance_overrides: value.instance_overrides }),
    };
  }
  const source = value.display && typeof value.display === 'object' ? value.display : value;
  const user = {};
  for (const key of POWER_CONTROLS) {
    if (source[key] !== undefined) user[key] = source[key];
  }
  return {
    diagram_context: diagramContext,
    ...(Object.keys(user).length === 0 ? {} : { user_settings: user }),
  };
}

const RENDER_OPTIONS = [
  'preset',
  'backend',
  'powerPresentation',
  'category_overrides',
  'component_overrides',
  'symbol_instance_overrides',
];

const CONFIRM_OPTIONS = [...RENDER_OPTIONS, ...SIMULATION_OPTIONS, 'timeoutMs', 'mode'];

function logicOverrides(ir, options) {
  const fields = ['system', 'standard', 'style'];
  const reject = () => {
    throw new ProtocolError(
      'INVALID_REQUEST',
      'render overrides require a supported AND/OR scope and complete candidate style',
    );
  };
  function record(value) {
    try {
      return requireRecord(value, 'logic overrides');
    } catch {
      return reject();
    }
  }
  const components = Array.isArray(ir.components) ? ir.components : [];
  const used = new Set(components.map((component) => canonicalLogicType(component?.type)));
  const result = {};
  for (const [key, allowed] of [
    ['category_overrides', LOGIC_GATE_TYPES.some((type) => used.has(type)) ? [LOGIC_CATEGORY] : []],
    ['component_overrides', LOGIC_GATE_TYPES.filter((type) => used.has(type))],
  ]) {
    if (options[key] === undefined) continue;
    result[key] = Object.fromEntries(
      Object.entries(record(options[key])).map(([scope, input]) => {
        if (!allowed.includes(scope)) return reject();
        const value = record(input);
        const choice = Object.values(LOGIC_STYLES).find(
          (candidate) =>
            Object.keys(value).length === fields.length &&
            fields.every((field) => candidate[field] === value[field]),
        );
        if (!choice) return reject();
        return [scope, choice];
      }),
    );
  }
  return result;
}

function strictPreset(preset) {
  try {
    return resolvePreset(preset).compliance === 'candidate-strict-requires-audit';
  } catch {
    return false;
  }
}

// A document-embedded request may choose a style, but it may not weaken the
// operator's configured strict preset. An explicit per-call option still wins.
function resolvedPreset(ir, options, config) {
  const configured = config.preset ?? 'default';
  if (options.preset !== undefined) return options.preset;
  const requested = ir.render_request?.preset ?? configured;
  return strictPreset(configured) && !strictPreset(requested) ? configured : requested;
}

function renderOptions(ir, options, config) {
  const overrides =
    options.category_overrides === undefined && options.component_overrides === undefined
      ? {}
      : logicOverrides(ir, options);
  return {
    preset: resolvedPreset(ir, options, config),
    backend: options.backend ?? ir.render_request?.backend ?? config.backend ?? 'auto',
    powerPresentation: normalizePowerPresentation(options.powerPresentation, config.diagramContext),
    ...(options.symbol_instance_overrides === undefined
      ? {}
      : { symbol_instance_overrides: options.symbol_instance_overrides }),
    ...overrides,
  };
}

/**
 * Build the operation facade. Execution and authorization callbacks are supplied by trusted Host wiring only.
 * @param {{ ctx: object, readConfig: () => object, active: Set<string>, renderRunner?: Function, simulationRunner?: Function, runnerClient?: object }} runtime
 */
/** Review records carried by an IR, typed and bound to this document and topology.
 * A bare or relocated copy of the same text has a different digest. */
function reviewRecords(ir) {
  const crossings = Array.isArray(ir?.observations?.crossings) ? ir.observations.crossings : [];
  const owners = crossingTargetOwners(crossings.map((crossing) => crossing?.id));
  const records = [];
  for (const crossing of crossings) {
    if (!Object.hasOwn(crossing, 'user_confirmation')) continue;
    records.push({
      kind: 'crossing',
      originId: crossing.id,
      crossingId: crossing.id,
      record: crossing,
    });
  }
  for (const uncertainty of Array.isArray(ir?.uncertainties) ? ir.uncertainties : []) {
    if (!Object.hasOwn(uncertainty, 'resolution_status')) continue;
    records.push({
      kind: 'uncertainty',
      originId: owners.get(uncertainty.target) ?? null,
      record: uncertainty,
    });
  }
  return records;
}

function reviewDigest(ir, entry) {
  // An IR that cannot even be fingerprinted cannot carry a review credential;
  // treat it as unauthorized instead of surfacing a core error.
  let fingerprint;
  try {
    fingerprint = topologyFingerprint(ir);
  } catch {
    return null;
  }
  return digestRecord({
    kind: entry.kind,
    document_id: ir?.document_id ?? null,
    topology_fingerprint: fingerprint,
    record: entry.record,
  });
}

export function createOperations(runtime) {
  // Digest -> crossing that authored it, so a replaced decision cannot linger.
  const issuedReviews = new Map();
  // Grants this process already dispatched: one-shot even if the runner dies.
  const usedGrants = new Set();
  const { ctx, readConfig, active, autoActivation, renderRunner, simulationRunner, runnerClient } =
    runtime;

  const runnerStatus = () => {
    if (runnerClient && typeof runnerClient.describe === 'function') {
      try {
        const description = runnerClient.describe();
        if (description && typeof description === 'object') return description;
      } catch {
        // A broken description is reported as unconfigured, never guessed.
      }
    }
    return {
      configured: false,
      socket_configured: false,
      socket_source: 'unset',
      secret_configured: false,
      protocol: null,
      grant_ttl_ms: null,
    };
  };

  const handlers = {
    async status(request, env) {
      const config = readConfig();
      const activation = activationState(config, active, env.agent, autoActivation);
      let configInfo = { valid: true, errors: [] };
      try {
        const routing = routingConfig(config, null);
        const validation = validateRoutingConfig(routing);
        configInfo = { valid: validation.valid, errors: validation.errors };
      } catch (error) {
        configInfo = { valid: false, errors: [error?.message ?? 'invalid config'] };
      }
      return {
        plugin: 'dsh-electronic-schematic',
        active: activation.active,
        activation: activation.mode,
        actions: [...ACTIONS],
        settings: settingsView(config),
        persistence: settingsPersistence(ctx),
        config: configInfo,
        capabilities: {
          spawn: Boolean(ctx.subagents?.getProvider?.('spawn')),
          catalog: Boolean(ctx.sessionController?.modelCatalog || ctx.llm?.listProviders),
          renderer: await rendererAvailable(),
          execution: {
            backend: 'independent-runner',
            allow_backend_execution: config.allowBackendExecution === true,
            runner: runnerStatus(),
          },
        },
      };
    },

    async activate(request, env) {
      const agent = requireAgent(env);
      const activation = activationState(readConfig(), active, agent);
      if (activation.mode !== 'always') active.add(agent.id);
      return { active: true, mode: activation.mode, tools: ['schematic'] };
    },

    async deactivate(request, env) {
      const agent = requireAgent(env);
      const activation = activationState(readConfig(), active, agent);
      active.delete(agent.id);
      autoActivation?.release(agent);
      return { active: activation.mode === 'always', mode: activation.mode };
    },

    async examples(request) {
      const options = actionOptions(request, ['name']);
      const names = options.name === undefined ? ['rc', 'ambiguous'] : [options.name];
      const files = {
        rc: 'examples/rc-verified.ir.json',
        ambiguous: 'examples/ambiguous-crossing.ir.json',
      };
      const examples = [];
      for (const name of names) {
        const file = files[name];
        if (!file) throw new ProtocolError('INVALID_REQUEST', `unknown example: ${name}`);
        examples.push({ name, ir: JSON.parse(readSpec(file)) });
      }
      return { examples };
    },

    async validate(request) {
      const { revision_state: previous, ...ir } = requireIr(request);
      const options = actionOptions(request, [
        'includePreset',
        'preset',
        'element',
        'includePower',
        'context',
        'overrides',
      ]);
      const result = analyzeIR(ir);
      try {
        validateIRLifecycle(ir);
        result.topology_fingerprint = topologyFingerprint(ir);
        result.ir = json(ir);
        const fresh = createIRRevision(ir);
        // Echo the client's earlier state only when it is itself valid: a
        // broken chain must not be laundered through validation and persisted.
        let echoed = fresh;
        if (previous !== null && typeof previous === 'object') {
          try {
            const candidate = validateIRRevision({ ...previous, ir });
            if (candidate.hash === fresh.hash) echoed = candidate;
          } catch {
            echoed = fresh;
          }
        }
        result.revision_state = echoed;
      } catch (error) {
        result.valid = false;
        result.errors = [...new Set([...result.errors, error.message])];
        result.lifecycle_error = error.code ?? 'IR_INVALID';
      }
      if (options.includePreset === true) {
        result.preset = resolvePreset(options.preset ?? 'default', { element: options.element });
      }
      if (options.includePower === true) {
        result.power = resolvePower(options.context ?? 'textbook_concept', options.overrides ?? {});
      }
      return result;
    },

    async report(request) {
      requireReviewedState(request, issuedReviews);
      const ir = requireIr(request);
      const validation = analyzeIR(ir);
      const lifecycle = (() => {
        try {
          return { valid: true, fingerprint: topologyFingerprint(ir) };
        } catch (error) {
          return { valid: false, code: error.code ?? 'IR_INVALID', message: error.message };
        }
      })();
      const components = ir.components.map((component) => ({
        id: component.id,
        type: component.type,
        value: component.value ?? component.spice_value ?? null,
        terminals: { ...component.terminals },
        power_terminals: { ...component.power_terminals },
        symbol_origin: component.symbol_origin ?? null,
      }));
      return {
        report_version: 'dsh-schematic-report/1.0',
        validation,
        lifecycle,
        read_status: ir.read_status,
        components,
        nets: ir.nets,
        observations: { crossings: validation.crossings, uncertain: ir.uncertainties ?? [] },
        outputs: { source_execution: 'not-executed', standard_verification: 'not-verified' },
      };
    },

    async components_csv(request) {
      requireReviewedState(request, issuedReviews);
      actionOptions(request, []);
      return { csv: exportComponentsCsv(requireIr(request)) };
    },

    async erc(request) {
      requireReviewedState(request, issuedReviews);
      const ir = requireIr(request);
      const options = actionOptions(request, ['context']);
      return runERC(ir, { diagram_context: options.context ?? 'engineering_schematic' });
    },

    async simulate(request) {
      requireReviewedState(request, issuedReviews);
      return prepareSimulation(requireIr(request), actionOptions(request, SIMULATION_OPTIONS));
    },

    async simulate_execute(request, { agent, signal }) {
      requireReviewedState(request, issuedReviews);
      const ir = requireIr(request);
      const options = actionOptions(request, [...SIMULATION_OPTIONS, 'timeoutMs', 'grant']);
      requireAgent({ agent });
      const client = requireRunnerClient(runnerClient);
      if (typeof simulationRunner !== 'function')
        throw new ProtocolError(
          'RUNNER_UNAVAILABLE',
          'the independent runner is not wired; simulation execution is unavailable',
        );
      const checkCanceled = () => {
        if (signal?.aborted)
          throw new ProtocolError('SIMULATION_ABORTED', 'simulation was canceled');
      };
      checkCanceled();
      validateIRLifecycle(ir);
      const prepared = prepareSimulation(ir, simulationOptions(options));
      if (!isSimulationExecutionEligible(prepared))
        throw new ProtocolError(
          'SIMULATION_STIMULUS_REQUIRED',
          'execution currently requires an explicit DC source and operating-point analysis; transient and AC excitation are not supported',
        );
      const fingerprint = topologyFingerprint(ir);
      const job = startJob(readConfig(), { action: 'simulate_execute' });
      if (job.config.allowBackendExecution !== true)
        throw new ProtocolError('SANDBOX_DENIED', 'backend execution is disabled in settings');
      const grant = validateGrantShape(requireGrant(options, 'simulate'), 'simulate');
      if (grant.analysis !== prepared.analysis.analysis)
        throw new ProtocolError(
          EXECUTION_CODES.simulate.invalid,
          'grant analysis does not match the requested analysis',
        );
      if (grant.netlist_sha256 !== prepared.reproducibility.netlist_sha256)
        throw new ProtocolError(
          EXECUTION_CODES.simulate.source,
          'grant was issued for a different netlist than this request generates',
        );
      if (grant.topology_fingerprint !== fingerprint)
        throw new ProtocolError(
          EXECUTION_CODES.simulate.source,
          'grant was issued for a different topology than this request',
        );
      if (
        options.timeoutMs !== undefined &&
        executionTimeout(options.timeoutMs) !== grant.timeout_ms
      )
        throw new ProtocolError(
          EXECUTION_CODES.simulate.invalid,
          'grant timeout does not match the requested timeout',
        );
      const timeoutMs = grant.timeout_ms;
      await verifyGrantSignature(client, grant, 'simulate');
      assertGrantFresh(grant, 'simulate');
      if (usedGrants.has(grant.nonce))
        throw new ProtocolError(
          EXECUTION_CODES.simulate.replay,
          'this execution grant was already used; confirm execution again',
        );
      usedGrants.add(grant.nonce);
      checkCanceled();
      await requireRunnerHealth(client, signal, 'SIMULATION_ABORTED');
      checkCanceled();
      let runnerFailureError = null;
      let receipt;
      try {
        receipt = await executeSimulation(prepared, {
          signal,
          runner: async (payload) => {
            try {
              return await simulationRunner({
                analysis: payload.analysis?.analysis,
                netlist: payload.netlist,
                netlist_sha256: payload.netlist_sha256,
                timeoutMs,
                grant,
                signal: payload.signal,
              });
            } catch (error) {
              runnerFailureError = error;
              throw error;
            }
          },
        });
      } catch (error) {
        if (signal?.aborted)
          throw new ProtocolError('SIMULATION_ABORTED', 'simulation was canceled');
        if (runnerFailureError !== null) throw runnerFailure(runnerFailureError);
        throw error;
      }
      return {
        ...receipt,
        topology_fingerprint: fingerprint,
        job: jobView(job),
      };
    },

    async preset(request) {
      const options = actionOptions(request, [
        'preset',
        'element',
        'component_overrides',
        'category_overrides',
      ]);
      return resolvePreset(options.preset ?? 'default', options);
    },

    async power(request) {
      const options = actionOptions(request, [
        'context',
        'overrides',
        'device_class',
        'device_kind',
        'user_settings',
        'instance_overrides',
      ]);
      const context = options.context ?? {
        diagram_context: readConfig().diagramContext ?? 'textbook_concept',
        ...(options.device_class === undefined ? {} : { device_class: options.device_class }),
        ...(options.device_kind === undefined ? {} : { device_kind: options.device_kind }),
      };
      const overrides = options.overrides ?? {
        ...(options.user_settings === undefined ? {} : { user_settings: options.user_settings }),
        ...(options.instance_overrides === undefined
          ? {}
          : { instance_overrides: options.instance_overrides }),
      };
      const result = resolvePower(context, overrides);
      const ir = request.ir;
      if (ir) {
        result.integrity = checkPowerIntegrity(ir, {
          diagram_context: typeof context === 'string' ? context : context.diagram_context,
        });
      }
      return result;
    },

    async catalog(request, env) {
      const options = actionOptions(request, ['provider']);
      const catalog = await loadCatalog(ctx, { signal: env.signal });
      const data = publicCatalog(catalog);
      if (typeof options.provider === 'string') {
        data.models = data.models.filter((model) => model.provider === options.provider);
      }
      return data;
    },

    async route(request, env) {
      const options = actionOptions(request, ['config', 'role']);
      const agent = requireAgent(env);
      const config = readConfig();
      const routing = routingConfig(config, options.config);
      const catalog = await loadCatalog(ctx, { signal: env.signal });
      const main = currentSelection(agent, catalog);
      if (!main)
        throw new ProtocolError('CATALOG_UNAVAILABLE', 'no current model selection is available');
      const role = options.role;
      if (role !== undefined && typeof role !== 'string')
        throw new ProtocolError('INVALID_REQUEST', 'role must be a string');
      const route =
        role === undefined
          ? resolveReader(routing, { main, catalog: catalog.models })
          : resolveRole(routing, role, { main, catalog: catalog.models });
      const policy = readSessionPolicy(agent);
      const authorization = authorizeRoute({ route, parent: main, policy });
      return {
        route: safeRoute(route),
        agentOptions: asAgentOptions(route),
        main,
        policy: { allowed: authorization.allowed, source: authorization.source },
      };
    },

    async netlist(request) {
      requireReviewedState(request, issuedReviews);
      const ir = requireIr(request);
      const job = startJob(readConfig(), { action: 'netlist' });
      validateIRLifecycle(ir);
      return {
        netlist: exportSpice(ir),
        job: { id: job.id, startedAt: job.startedAt, configHash: job.configHash },
      };
    },

    async render(request) {
      requireReviewedState(request, issuedReviews);
      const ir = requireIr(request);
      const options = actionOptions(request, RENDER_OPTIONS);
      const job = startJob(readConfig(), { action: 'render' });
      const data = await renderSchematic(ir, renderOptions(ir, options, job.config));
      return { ...data, job: { id: job.id, startedAt: job.startedAt, configHash: job.configHash } };
    },

    async draw_text(request, env) {
      const { text, backend = 'svg' } = actionOptions(request, ['text', 'backend']);
      if (env.attachments?.length || !['svg', 'circuitikz', 'schemdraw'].includes(backend))
        throw new ProtocolError(
          'INVALID_REQUEST',
          'draw_text requires a supported preview backend and no attachments',
        );
      let ir;
      try {
        ir = parsePassiveText(text);
      } catch {
        throw new ProtocolError(
          'PASSIVE_TEXT_UNSUPPORTED',
          'provide explicit schematic-passive/1 declarations',
        );
      }
      const job = startJob(readConfig(), { action: 'draw_text' });
      const config = readConfig();
      const result = await renderSchematic(ir, { preset: resolvedPreset(ir, {}, config), backend });
      return {
        ...result,
        ir,
        job: { id: job.id, startedAt: job.startedAt, configHash: job.configHash },
      };
    },

    async confirm_crossing(request) {
      const { revision_state: state, ...ir } = requireIr(request);
      const options = actionOptions(request, ['crossingConfirmation']);
      const confirmation = options.crossingConfirmation;
      // Apply to the current editable document, not the embedded snapshot of its prior contents.
      const next = applyCrossingConfirmation(
        state ? { ...state, ir } : createIRRevision(ir),
        confirmation,
      );
      // Register only what this confirmation wrote, and replace any earlier
      // decision for the same crossing so a superseded edge cannot be exported.
      const written = reviewRecords(next.ir).filter(
        (entry) => entry.originId === confirmation.crossingId,
      );
      for (const [digest, originId] of issuedReviews) {
        if (originId === confirmation.crossingId) issuedReviews.delete(digest);
      }
      for (const entry of written) issuedReviews.set(reviewDigest(next.ir, entry), entry.originId);
      return { ...next, revision_state: next };
    },

    /**
     * User action: bind one run of the current source to a one-shot grant.
     * It never executes the backend; the client must show these facts and then
     * call render_execute/simulate_execute with the returned grant object.
     */
    async confirm_execution(request, env) {
      requireReviewedState(request, issuedReviews);
      const ir = requireIr(request);
      const options = actionOptions(request, CONFIRM_OPTIONS);
      const mode = options.mode ?? 'render';
      if (mode !== 'render' && mode !== 'simulate')
        throw new ProtocolError('INVALID_REQUEST', 'mode must be render or simulate');
      const job = startJob(readConfig(), { action: 'confirm_execution', mode });
      if (job.config.allowBackendExecution !== true)
        throw new ProtocolError('SANDBOX_DENIED', 'backend execution is disabled in settings');
      const client = requireRunnerClient(runnerClient);
      if (mode === 'simulate') {
        const prepared = prepareSimulation(ir, simulationOptions(options));
        if (!isSimulationExecutionEligible(prepared))
          throw new ProtocolError(
            'SIMULATION_STIMULUS_REQUIRED',
            'execution currently requires an explicit DC source and operating-point analysis; transient and AC excitation are not supported',
          );
        const timeoutMs = executionTimeout(options.timeoutMs);
        const fingerprint = topologyFingerprint(ir);
        const health = await requireRunnerHealth(client, env.signal, 'SIMULATION_ABORTED');
        let grant;
        try {
          grant = await client.issueGrant({
            analysis: prepared.analysis.analysis,
            netlist_sha256: prepared.reproducibility.netlist_sha256,
            topology_fingerprint: fingerprint,
            timeout_ms: timeoutMs,
          });
        } catch (error) {
          throw runnerFailure(error);
        }
        return {
          mode: 'simulate',
          grant,
          analysis: prepared.analysis.analysis,
          netlist_sha256: prepared.reproducibility.netlist_sha256,
          topology_fingerprint: fingerprint,
          expires_at: grant.expires_at,
          timeout_ms: timeoutMs,
          runner: runnerFacts(health),
          job: jobView(job),
        };
      }
      const effective = renderOptions(ir, options, job.config);
      if (effective.backend !== 'circuitikz' && effective.backend !== 'schemdraw')
        throw new ProtocolError(
          'INVALID_REQUEST',
          'select circuitikz or schemdraw before requesting backend execution',
        );
      const { backend, timeoutMs } = validateExecutionOptions({
        backend: effective.backend,
        timeoutMs: options.timeoutMs,
      });
      const generated = await renderSchematic(ir, effective);
      const source = generated.source;
      if (typeof source !== 'string' || source.length === 0)
        throw new ProtocolError(
          'RENDER_EXECUTION_INVALID',
          'selected backend did not produce source',
        );
      const source_sha256 = sha256Hex(source);
      const topology_fingerprint = generated.report.topology_fingerprint;
      const health = await requireRunnerHealth(client, env.signal, 'RENDER_EXECUTION_ABORTED');
      let grant;
      try {
        grant = await client.issueGrant({
          backend,
          source_sha256,
          topology_fingerprint,
          timeout_ms: timeoutMs,
        });
      } catch (error) {
        throw runnerFailure(error);
      }
      return {
        mode: 'render',
        grant,
        backend,
        source_sha256,
        topology_fingerprint,
        expires_at: grant.expires_at,
        timeout_ms: timeoutMs,
        source_format: generated.format,
        preset: generated.report.preset,
        runner: runnerFacts(health),
        job: jobView(job),
      };
    },

    async render_execute(request, env) {
      const agent = requireAgent(env);
      const { signal } = env;
      requireReviewedState(request, issuedReviews);
      const ir = requireIr(request);
      const options = actionOptions(request, [...RENDER_OPTIONS, 'timeoutMs', 'grant']);
      const job = startJob(readConfig(), { action: 'render_execute' });
      const checkDispatch = () => {
        if (signal?.aborted)
          throw new ProtocolError('RENDER_EXECUTION_ABORTED', 'rendering was canceled');
        if (!activationState(readConfig(), active, agent).enabled)
          throw new ProtocolError('SCHEMATIC_DISABLED', 'the schematic workbench is disabled');
        if (job.config.allowBackendExecution !== true)
          throw new ProtocolError('SANDBOX_DENIED', 'backend execution is disabled in settings');
      };
      checkDispatch();
      const effective = renderOptions(ir, options, job.config);
      if (effective.backend !== 'circuitikz' && effective.backend !== 'schemdraw')
        throw new ProtocolError(
          'INVALID_REQUEST',
          'select circuitikz or schemdraw before requesting backend execution',
        );
      const { backend, timeoutMs: requestedTimeoutMs } = validateExecutionOptions({
        backend: effective.backend,
        timeoutMs: options.timeoutMs,
      });
      const grant = validateGrantShape(requireGrant(options, 'render'), 'render');
      if (grant.backend !== backend)
        throw new ProtocolError(
          EXECUTION_CODES.render.invalid,
          'grant backend does not match the requested backend',
        );
      if (options.timeoutMs !== undefined && requestedTimeoutMs !== grant.timeout_ms)
        throw new ProtocolError(
          EXECUTION_CODES.render.invalid,
          'grant timeout does not match the requested timeout',
        );
      const timeoutMs = grant.timeout_ms;
      const client = requireRunnerClient(runnerClient);
      if (typeof renderRunner !== 'function')
        throw new ProtocolError(
          'RUNNER_UNAVAILABLE',
          'the independent runner is not wired; backend execution is unavailable',
        );
      await verifyGrantSignature(client, grant, 'render');
      assertGrantFresh(grant, 'render');
      if (usedGrants.has(grant.nonce))
        throw new ProtocolError(
          EXECUTION_CODES.render.replay,
          'this execution grant was already used; confirm execution again',
        );
      // Reserve before any await: concurrent requests must see the nonce used.
      usedGrants.add(grant.nonce);
      checkDispatch();
      const generated = await renderSchematic(ir, effective);
      checkDispatch();
      const source = generated.source;
      if (typeof source !== 'string' || source.length === 0)
        throw new ProtocolError(
          'RENDER_EXECUTION_INVALID',
          'selected backend did not produce source',
        );
      const source_sha256 = sha256Hex(source);
      if (source_sha256 !== grant.source_sha256)
        throw new ProtocolError(
          EXECUTION_CODES.render.source,
          'the grant was issued for different source bytes than this request generates',
        );
      if (generated.report.topology_fingerprint !== grant.topology_fingerprint)
        throw new ProtocolError(
          EXECUTION_CODES.render.source,
          'the grant was issued for a different topology than this request',
        );
      // Already reserved before the first await; a failed run must not free it.
      await requireRunnerHealth(client, signal, 'RENDER_EXECUTION_ABORTED');
      let runnerFailureError = null;
      let result;
      try {
        result = await executeGeneratedSource(
          { backend, source, timeoutMs },
          {
            signal,
            runner: async (payload) => {
              try {
                return await renderRunner({ ...payload, grant });
              } catch (error) {
                runnerFailureError = error;
                throw error;
              }
            },
          },
        );
      } catch (error) {
        if (signal?.aborted)
          throw new ProtocolError('RENDER_EXECUTION_ABORTED', 'rendering was canceled');
        if (runnerFailureError !== null) throw runnerFailure(runnerFailureError);
        throw error;
      }
      return {
        ...result,
        source: generated.source,
        source_format: generated.format,
        report: {
          ...generated.report,
          source_execution: result.source_execution,
          backend_version: result.version,
          artifact_format: result.format,
        },
        request_agent: agent.id,
        job: jobView(job),
      };
    },

    async reader(request, env) {
      const agent = requireAgent(env);
      const options = actionOptions(request, [
        'config',
        'goal',
        'images',
        'image_paths',
        'maxImages',
      ]);
      const config = readConfig();
      const routing = routingConfig(config, adaptReaderConfig(options.config));
      const job = startJob(config, { action: 'reader' });
      return runReader(ctx, request, {
        agent,
        signal: env.signal,
        attachments: env.attachments,
        routing,
        maxImages: effectiveImageLimit(config.maxImages, options.maxImages),
        job,
        assertReaderAllowed: () => {
          const current = readConfig();
          if (!activationState(current, active, agent).enabled)
            throw new ProtocolError('SCHEMATIC_DISABLED', 'the schematic workbench is disabled');
          if (routingConfig(current).subagents?.roles?.reader?.enabled === false)
            throw new ProtocolError('READER_UNAVAILABLE', 'Reader role is disabled');
        },
      });
    },

    async role(request, env) {
      const agent = requireAgent(env);
      const options = actionOptions(request, [
        'config',
        'role',
        'goal',
        'images',
        'ir',
        'maxImages',
      ]);
      const roleName = typeof request.role === 'string' ? request.role : options.role;
      if (typeof roleName !== 'string')
        throw new ProtocolError('INVALID_REQUEST', 'role is required');
      const config = readConfig();
      const routing = routingConfig(config, adaptReaderConfig(options.config));
      const job = startJob(config, { action: 'role', role: roleName });
      return runRole(ctx, {
        agent,
        signal: env.signal,
        attachments: env.attachments,
        routing,
        maxImages: effectiveImageLimit(config.maxImages, options.maxImages),
        job,
        role: roleName,
        assertRoleAllowed: () => {
          const current = readConfig();
          if (!activationState(current, active, agent).enabled)
            throw new ProtocolError('SCHEMATIC_DISABLED', 'the schematic workbench is disabled');
          requireEnabledRole(routingConfig(current), roleName);
        },
        goal: request.prompt ?? options.goal,
        ir: request.ir ?? options.ir,
        images: options.images,
      });
    },

    async settings() {
      const config = readConfig();
      const persistence = settingsPersistence(ctx);
      return {
        persistence,
        writable: persistence === 'profile',
        config: publicSettings(config),
        fields: [
          'enabled',
          'activation',
          'preset',
          'backend',
          'diagramContext',
          'maxImages',
          'readerMode',
          'readerCatalogProvider',
          'readerCatalogModel',
          'readerCustomProvider',
          'readerCustomModel',
          'readerThinking',
          'readerEffort',
          'readerPreset',
          'subagentsEnabled',
          'allowBackendExecution',
          'runnerSocket',
        ],
        execution: {
          backend: 'independent-runner',
          allow_backend_execution: config.allowBackendExecution === true,
          runner: runnerStatus(),
          note: 'Backend execution requires allowBackendExecution, a healthy independent runner, and a one-shot user grant per request.',
        },
        note:
          persistence === 'profile'
            ? 'Saving writes the active profile patch through the installed config editor.'
            : 'No config editor is mounted; changes remain job-local and are not saved.',
      };
    },

    async save_settings(request) {
      const options = actionOptions(request, ['settings', 'config']);
      const patch = validateSettingsPatch(options.settings ?? options.config);
      const saved = await saveSettings(ctx, patch);
      return {
        saved: true,
        persistence: 'profile',
        config: publicSettings(configFromSettings(readConfig(), saved)),
      };
    },
  };

  /**
   * Execute one request. Unknown actions and invalid requests answer `ok:false`.
   * @param {unknown} raw request object.
   * @param {{ agent?: object, signal?: AbortSignal, attachments?: unknown[] }} env
   */
  async function operate(raw, env = {}) {
    try {
      const request = requireRequest(raw);
      if (
        request.action === 'role' &&
        request.role === undefined &&
        request.options?.role === undefined
      ) {
        throw new ProtocolError('INVALID_REQUEST', 'role is required');
      }
      if (
        !OFF_ACTIONS.has(request.action) &&
        !activationState(readConfig(), active, env.agent).enabled
      )
        throw new ProtocolError('SCHEMATIC_DISABLED', 'the schematic workbench is disabled');
      if (!Object.hasOwn(handlers, request.action)) {
        throw new ProtocolError('UNKNOWN_ACTION', `unknown action: ${request.action}`);
      }
      // Central gate: every action that reads an IR must prove review fields
      // except the three that legitimately read, write or accept them. Role
      // handlers read `options.ir` as well as the top-level field.
      const gateIr = request.ir ?? request.options?.ir;
      if (!['validate', 'confirm_crossing', 'reader'].includes(request.action) && gateIr) {
        requireReviewedState({ ...request, ir: gateIr }, issuedReviews);
      }
      const data = await handlers[request.action](request, env);
      return ok(json(data));
    } catch (error) {
      const mapped = errorCode(error);
      return fail(mapped.code, mapped.message, mapped.details);
    }
  }

  return { operate, handlers };
}
