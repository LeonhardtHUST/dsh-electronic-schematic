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
const simulationDenied = () =>
  new ProtocolError(
    'SIMULATION_AUTH_REQUIRED',
    'simulation requires a trusted runner and explicit authorization for this request',
  );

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
    (typeof error?.code === 'string' && error.code.startsWith('RENDER_'))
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
 * @param {{ ctx: object, readConfig: () => object, active: Set<string>, renderRunner?: Function, authorizeRender?: Function, simulationRunner?: Function, authorizeSimulation?: Function }} runtime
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
  const {
    ctx,
    readConfig,
    active,
    autoActivation,
    renderRunner,
    authorizeRender,
    simulationRunner,
    authorizeSimulation,
  } = runtime;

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
      const options = actionOptions(request, SIMULATION_OPTIONS);
      if (typeof simulationRunner !== 'function' || typeof authorizeSimulation !== 'function')
        throw simulationDenied();
      requireAgent({ agent });
      const checkCanceled = () => {
        if (signal?.aborted)
          throw new ProtocolError('SIMULATION_ABORTED', 'simulation was canceled');
      };
      checkCanceled();
      validateIRLifecycle(ir);
      const prepared = prepareSimulation(ir, options);
      if (!isSimulationExecutionEligible(prepared))
        throw new ProtocolError(
          'SIMULATION_STIMULUS_REQUIRED',
          'execution currently requires an explicit DC source and operating-point analysis; transient and AC excitation are not supported',
        );
      const fingerprint = topologyFingerprint(ir);
      const job = startJob(readConfig(), { action: 'simulate_execute' });
      let allowed = false;
      try {
        allowed = await authorizeSimulation(
          Object.freeze({
            agent,
            signal,
            analysis: prepared.analysis,
            netlist_sha256: prepared.reproducibility.netlist_sha256,
            topology_fingerprint: fingerprint,
          }),
        );
      } catch (error) {
        if (error?.name === 'AbortError' || error?.code === 'ABORT_ERR')
          throw new ProtocolError('SIMULATION_ABORTED', 'simulation was canceled');
        // A failed authorization check never grants access or exposes backend diagnostics.
      }
      checkCanceled();
      if (!activationState(readConfig(), active, agent).enabled)
        throw new ProtocolError('SCHEMATIC_DISABLED', 'the schematic workbench is disabled');
      if (allowed !== true) throw simulationDenied();
      const receipt = await executeSimulation(prepared, { runner: simulationRunner, signal });
      return {
        ...receipt,
        topology_fingerprint: fingerprint,
        job: { id: job.id, startedAt: job.startedAt, configHash: job.configHash },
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

    async render_execute(request, env) {
      const agent = requireAgent(env);
      const { signal } = env;
      requireReviewedState(request, issuedReviews);
      const ir = requireIr(request);
      const options = actionOptions(request, [...RENDER_OPTIONS, 'timeoutMs']);
      const job = startJob(readConfig(), { action: 'render_execute' });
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
      const denied = () =>
        new ProtocolError(
          'SANDBOX_DENIED',
          'backend execution requires a trusted runner and explicit authorization for this request',
        );
      if (typeof renderRunner !== 'function' || typeof authorizeRender !== 'function')
        throw denied();
      const checkDispatch = () => {
        if (signal?.aborted)
          throw new ProtocolError('RENDER_EXECUTION_ABORTED', 'rendering was canceled');
        if (!activationState(readConfig(), active, agent).enabled)
          throw new ProtocolError('SCHEMATIC_DISABLED', 'the schematic workbench is disabled');
      };
      checkDispatch();
      const generated = await renderSchematic(ir, effective);
      checkDispatch();
      const source = generated.source;
      if (typeof source !== 'string' || source.length === 0)
        throw new ProtocolError(
          'RENDER_EXECUTION_INVALID',
          'selected backend did not produce source',
        );
      let authorized;
      try {
        authorized = await authorizeRender(
          Object.freeze({
            agent,
            signal,
            backend,
            preset: generated.report.preset,
            timeoutMs,
            source_sha256: createHash('sha256').update(source, 'utf8').digest('hex'),
            topology_fingerprint: generated.report.topology_fingerprint,
          }),
        );
      } catch (error) {
        if (error?.name === 'AbortError' || error?.code === 'ABORT_ERR')
          throw new ProtocolError('RENDER_EXECUTION_ABORTED', 'rendering was canceled');
        // Missing or failed authorization is a refusal; do not return its diagnostics.
      }
      checkDispatch();
      if (authorized !== true) throw denied();
      const result = await executeGeneratedSource(
        { backend, source, timeoutMs },
        { runner: renderRunner, signal },
      );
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
        job: { id: job.id, startedAt: job.startedAt, configHash: job.configHash },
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
        ],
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
