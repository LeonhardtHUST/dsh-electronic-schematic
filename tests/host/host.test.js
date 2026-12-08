import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { apply } from '../../src/host/plugin.js';
import { createOperations } from '../../src/host/operations.js';
import { createIRRevision } from '../../src/core/ir-lifecycle.js';
import { clearCatalogCache } from '../../src/host/catalog.js';
import { readSpec } from '../../src/core/data.js';
import { stringifyEnvelope } from '../../src/host/protocol.js';
import { issueGrant } from '../../src/host/runner-client.js';
import { TEST_SECRET, createFakeRunnerClient } from './runner-fixtures.js';

const RC = JSON.parse(readSpec('examples/rc-verified.ir.json'));
// Use the same circuit for routing mocks, without asserting a verified convention.
const MOCK_READER_RC = {
  ...RC,
  read_status: 'provisional',
  source: { kind: 'photo' },
  interpretation: { ...RC.interpretation, convention_verified: false },
};
const AMBIGUOUS = JSON.parse(readSpec('examples/ambiguous-crossing.ir.json'));
const MIXED_GATES = JSON.parse(
  readFileSync(new URL('../fixtures/mixed-gates.ir.json', import.meta.url), 'utf8'),
);
const CATEGORY_LOGIC_OVERRIDE = {
  preset: 'custom',
  category_overrides: {
    logic_basic: { system: 'IEC', standard: 'IEC 60617:2026 DB', style: 'rectangular' },
  },
};
const MIXED_LOGIC_OVERRIDES = {
  ...CATEGORY_LOGIC_OVERRIDE,
  component_overrides: {
    'logic_basic.or': {
      system: 'IEEE',
      standard: 'IEEE/ANSI 91/91a-1991',
      style: 'distinctive-shape',
    },
  },
};
const IMAGE = {
  type: 'image',
  attachment: {
    attachmentId: 'img-1',
    mediaType: 'image/png',
    bytes: 10,
    width: 2,
    height: 2,
    name: 'photo.png',
  },
};

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function deferred() {
  const { promise, resolve, reject } = Promise.withResolvers();
  return { promise, resolve, reject };
}

const READER_CATALOG = {
  default: { provider: 'p', model: 'vision', reasoningEffort: 'high' },
  groups: [
    {
      id: 'p',
      name: 'P',
      models: [
        { id: 'vision', name: 'Vision', reasoning: { efforts: [{ id: 'high' }, { id: 'low' }] } },
        { id: 'm', name: 'Text', reasoning: { efforts: [] } },
      ],
    },
  ],
  failures: [],
};

function makeAgent({
  id = 'session-1',
  provider = 'p',
  model = 'vision',
  effort = 'high',
  events = [],
} = {}) {
  return {
    id,
    model: { current: () => ({ provider, model, ...(effort ? { reasoningEffort: effort } : {}) }) },
    session: { snapshotEvents: () => events },
  };
}

/** An Agent whose reported main route can be changed while a job is suspended. */
function makeMutableAgent({ provider = 'p', model = 'vision', effort = 'high', events = [] } = {}) {
  const state = { provider, model, effort };
  const agent = {
    id: 'session-1',
    model: {
      current: () => ({
        provider: state.provider,
        model: state.model,
        ...(state.effort ? { reasoningEffort: state.effort } : {}),
      }),
    },
    session: { snapshotEvents: () => events },
  };
  return { agent, state };
}

function makeContext({ catalog, spawnResult, spawn = true, config } = {}) {
  const registrations = { commands: [], tools: [], sections: [], events: [] };
  const startCalls = [];
  const disposed = [];
  const services = {};
  const catalogValue = catalog ?? READER_CATALOG;
  const ctx = {
    logger: { warn() {} },
    fiber: { entry: { id: 'schematic', options: { config: config ?? {} } } },
    effect(fn) {
      return fn();
    },
    on(name, handler) {
      registrations.events.push({ name, handler });
      return () => {};
    },
    get(name) {
      return services[name] ?? ctx[name];
    },
    commands: {
      register(definition) {
        registrations.commands.push(definition);
        return () => {};
      },
    },
    tools: {
      register(definition, options) {
        registrations.tools.push({ definition, options });
        return () => {};
      },
    },
    systemPrompt: {
      section(section) {
        registrations.sections.push(section);
        return () => {};
      },
    },
  };
  services.sessionController = {
    async modelCatalog() {
      return clone(catalogValue);
    },
  };
  services.llm = {
    listProviders: () => [{ id: 'p', name: 'P' }],
    async listModels() {
      return [
        { id: 'vision', name: 'Vision' },
        { id: 'm', name: 'Text' },
      ];
    },
    async resolveModelInfo(provider, model) {
      return {
        provider,
        id: model,
        name: model,
        inputModalities: model === 'vision' ? ['text', 'image'] : ['text'],
      };
    },
  };
  if (spawn) {
    services.subagents = {
      getProvider(name) {
        if (name !== 'spawn') return undefined;
        return {
          name: 'spawn',
          capabilities: {
            agentOptions: true,
            agentPreset: true,
            outputSchema: true,
            depthLimit: true,
          },
        };
      },
      async startActivation(spec) {
        startCalls.push(spec);
        const result = spawnResult ?? {
          stopReason: 'completed',
          output: [{ type: 'text', text: JSON.stringify(MOCK_READER_RC) }],
        };
        return {
          childId: 'child-1',
          name: 'reader',
          result: Promise.resolve(typeof result === 'function' ? result(spec) : result),
          dispose: async () => {
            disposed.push(spec);
          },
        };
      },
    };
  }
  ctx.sessionController = services.sessionController;
  ctx.llm = services.llm;
  if (services.subagents) ctx.subagents = services.subagents;
  ctx.attachments = {
    imageLimits: { maxImagesPerMessage: 4 },
    async admitPromptContent(parts) {
      return parts.map((part) =>
        part.type === 'image'
          ? {
              type: 'image',
              attachment: {
                attachmentId: 'encoded-1',
                mediaType: part.mediaType,
                bytes: 1,
                width: 1,
                height: 1,
              },
            }
          : part,
      );
    },
  };
  return { ctx, registrations, startCalls, disposed, services };
}

function command(registrations) {
  const found = registrations.commands.find((entry) => entry.name === 'schematic');
  assert.ok(found, 'schematic command registered');
  return found;
}

function invokeCommand(command, request, { agent = makeAgent(), attachments, signal } = {}) {
  return command.handler({
    commandId: 'c1',
    agent,
    rawInput: typeof request === 'string' ? request : JSON.stringify(request),
    attachments: attachments ?? [],
    signal,
  });
}

function tool(registrations, name) {
  const found = registrations.tools.find((entry) => entry.definition.name === name);
  assert.ok(found, `${name} tool registered`);
  return found;
}

/** Step-time visibility: a tool is visible only when its `when` condition accepts the Agent. */
function toolVisible(registrations, name, agent = makeAgent()) {
  const entry = registrations.tools.find((candidate) => candidate.definition.name === name);
  if (!entry) return false;
  return entry.options?.when ? Boolean(entry.options.when({ agent })) : true;
}

function executeTool(registrations, name, args = {}, { agent = makeAgent() } = {}) {
  return tool(registrations, name).definition.execute(args, {
    agent,
    signal: new AbortController().signal,
  });
}

/** The scoped system-prompt section text for one Agent. */
function promptText(registrations, agent = makeAgent()) {
  const section = registrations.sections.find((entry) => entry.name === 'schematic:gate');
  assert.ok(section, 'schematic gate prompt section registered');
  return typeof section.text === 'function' ? section.text({ agent }) : section.text;
}

function envelope(response) {
  return JSON.parse(response.text);
}

const RENDER_ARTIFACT = Object.freeze({
  format: 'svg',
  artifact: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" data-stub="runner"/>', 'utf8'),
  version: 'fixture-runner/1.0',
});

/** A fixture runner that records invocation and returns a fixed artifact. */
function runnerStub(calls) {
  return async (request) => {
    calls.push(request);
    return RENDER_ARTIFACT;
  };
}

const EXECUTION_CONFIG = Object.freeze({ allowBackendExecution: true });

/** Build one operation facade with optional trusted render wiring. */
function makeRenderOperations({ config = {}, renderRunner, runnerClient } = {}) {
  const state = { config };
  const { ctx } = makeContext();
  const runtime = { ctx, readConfig: () => state.config, active: new Set() };
  if (renderRunner !== undefined) runtime.renderRunner = renderRunner;
  if (runnerClient !== undefined) runtime.runnerClient = runnerClient;
  return { operations: createOperations(runtime), ctx, state };
}

/** Confirm backend execution through the user-only action. */
function confirmExecution(operations, { ir = RC, options = { backend: 'schemdraw' } } = {}) {
  return operations.operate(
    { action: 'confirm_execution', ir: clone(ir), options },
    { agent: makeAgent() },
  );
}

beforeEach(() => clearCatalogCache());

test('status reports capabilities, actions and job-local settings', async () => {
  const { ctx } = makeContext();
  const operations = apply(ctx, {});
  const result = await operations.operate({ action: 'status' }, { agent: makeAgent() });
  assert.equal(result.ok, true);
  assert.equal(result.data.persistence, 'job-local');
  assert.equal(result.data.config.valid, true);
  assert.ok(result.data.actions.includes('validate'));
  assert.ok(result.data.actions.includes('settings'));
  assert.equal(result.data.capabilities.spawn, true);
});

test('validate returns schema, crossings and topology', async () => {
  const { ctx } = makeContext();
  const operations = apply(ctx, {});
  const valid = await operations.operate({ action: 'validate', ir: clone(RC) });
  assert.equal(valid.ok, true);
  assert.equal(valid.data.valid, true);
  assert.deepEqual(valid.data.errors, []);
  assert.ok(valid.data.topology);

  // The workbench sends includePreset/includePower without an element; the Host
  // must treat the omitted element as "whole profile", not as non-JSON data.
  const withPreset = await operations.operate({
    action: 'validate',
    ir: clone(RC),
    options: { includePreset: true, includePower: true },
  });
  assert.equal(withPreset.ok, true);
  assert.equal(withPreset.data.valid, true);
  assert.equal(withPreset.data.preset.system_default, 'GB/T');
  assert.ok(withPreset.data.power);

  const ambiguous = await operations.operate({ action: 'validate', ir: clone(AMBIGUOUS) });
  assert.equal(ambiguous.ok, true);
  assert.equal(ambiguous.data.valid, true);
  assert.deepEqual(ambiguous.data.topology.ambiguous_crossings, ['x1']);
  assert.equal(ambiguous.data.topology.safe_for_full_netlist, false);
  const report = await operations.operate({ action: 'report', ir: clone(RC) });
  assert.equal(report.ok, true);
  assert.equal(report.data.report_version, 'dsh-schematic-report/1.0');
  assert.equal(report.data.outputs.source_execution, 'not-executed');
  assert.equal(report.data.components.length, 3);
});

test('Host ERC and validation both report an unknown crossing wire', async () => {
  const { ctx } = makeContext();
  const operations = apply(ctx, {});
  const ir = clone(AMBIGUOUS);
  ir.observations.crossings[0].wire_b = 'no-such-wire';
  const validation = await operations.operate({ action: 'validate', ir });
  const erc = await operations.operate({ action: 'erc', ir });
  assert.equal(validation.ok, true);
  assert.equal(validation.data.valid, false);
  assert.equal(erc.ok, true, 'the operation returned a diagnostic report');
  assert.equal(erc.data.valid, false);
  const problem = validation.data.errors.find((message) =>
    /references unknown wires/u.test(message),
  );
  assert.ok(problem);
  assert.deepEqual(
    erc.data.findings.filter(({ message }) => message === problem),
    [{ code: 'TOPOLOGY_INVALID', severity: 'error', message: problem }],
  );
});

test('preset and power adapters return core structures', async () => {
  const { ctx } = makeContext();
  const operations = apply(ctx, {});
  const profile = await operations.operate({ action: 'preset', options: { preset: 'default' } });
  assert.equal(profile.ok, true);
  assert.equal(profile.data.system_default, 'GB/T');

  const symbol = await operations.operate({
    action: 'preset',
    options: { preset: 'default', element: 'logic_basic.and' },
  });
  assert.equal(symbol.ok, true);
  assert.equal(symbol.data.system, 'IEEE');

  const power = await operations.operate({
    action: 'power',
    options: { context: 'digital_logic', device_kind: 'logic_gate_ic' },
  });
  assert.equal(power.ok, true);
  assert.equal(power.data.display.supply_pins, 'hide');
  assert.equal(power.data.electrical_netlist_unchanged, true);
});

test('direct image IR with an unsupported crossing claim cannot render or export SPICE', async () => {
  const { ctx } = makeContext();
  const operations = apply(ctx, {});
  const ir = clone(RC);
  ir.source = { kind: 'photo' };
  // The exported fixture carries a verified convention; an image IR may not
  // verify its own convention, so this case starts from an unverified one.
  ir.interpretation.convention_verified = false;
  ir.read_status = 'author-confirmed';
  ir.observations.wires = [
    { id: 'w1', pins: ['R1.2'] },
    { id: 'w2', pins: ['C1.1'] },
  ];
  ir.observations.crossings = [{ id: 'x1', wire_a: 'w1', wire_b: 'w2', resolution: 'connected' }];
  const validation = await operations.operate({ action: 'validate', ir });
  assert.equal(validation.ok, true);
  assert.equal(validation.data.valid, false);
  assert.equal(validation.data.ir, undefined);
  assert.equal(validation.data.revision_state, undefined);
  assert.deepEqual(validation.data.topology.ambiguous_crossings, ['x1']);
  const preview = await operations.operate({ action: 'render', ir, options: { backend: 'svg' } });
  assert.equal(preview.ok, false);
  assert.equal(preview.error.code, 'IR_INVALID');
  assert.equal(preview.data, undefined);
  const netlist = await operations.operate({ action: 'netlist', ir });
  assert.equal(netlist.ok, false);
  assert.equal(netlist.error.code, 'IR_INVALID');
  assert.match(netlist.error.details.join('; '), /x1: .*local observation evidence/u);
  assert.equal(netlist.data, undefined);
  // An image IR that verifies its own convention is an unverifiable human
  // review claim, not an observation: exports refuse it before topology.
  const selfVerified = {
    ...clone(ir),
    interpretation: {
      ...ir.interpretation,
      crossing_convention: 'plain_bridge',
      convention_verified: true,
    },
  };
  for (const action of ['render', 'netlist']) {
    const reply = await operations.operate({
      action,
      ir: selfVerified,
      ...(action === 'render' ? { options: { backend: 'svg' } } : {}),
    });
    assert.equal(reply.ok, false, action);
    assert.equal(reply.error.code, 'IR_CONFIRMATION_UNVERIFIED', action);
    assert.equal(reply.data, undefined, action);
  }
});

test('netlist accepts verified RC and fails closed for unresolved crossings', async () => {
  const { ctx } = makeContext();
  const operations = apply(ctx, {});
  const good = await operations.operate({ action: 'netlist', ir: clone(RC) });
  assert.equal(good.ok, true);
  assert.match(good.data.netlist, /R1 VIN VOUT 1k/);
  assert.match(good.data.netlist, /\.end\n$/);

  const bad = clone(AMBIGUOUS);
  bad.read_status = 'verified';
  const refused = await operations.operate({ action: 'netlist', ir: bad });
  assert.equal(refused.ok, false);
  assert.match(refused.error.message, /unresolved crossings/i);
  const simulation = await operations.operate({
    action: 'simulate',
    ir: clone(RC),
    options: { analysis: 'op' },
  });
  assert.equal(simulation.ok, true);
  assert.equal(simulation.data.source_execution, 'not-executed');
  assert.equal(simulation.data.status, 'ready-for-authorized-runner');
  const unsupported = await operations.operate({
    action: 'simulate',
    ir: clone(RC),
    options: { analysis: 'dc' },
  });
  assert.equal(unsupported.ok, false);
  assert.equal(unsupported.error.code, 'SIMULATION_UNSUPPORTED');
  const invalid = await operations.operate({
    action: 'simulate',
    ir: clone(RC),
    options: { analysis: 'tran', step: 0, stop: 1 },
  });
  assert.equal(invalid.ok, false);
  assert.equal(invalid.error.code, 'SIMULATION_CONFIG_INVALID');
});

test('catalog exposes only projected fields and modalities', async () => {
  const { ctx } = makeContext();
  const operations = apply(ctx, {});
  const result = await operations.operate({ action: 'catalog' });
  assert.equal(result.ok, true);
  assert.deepEqual(result.data.providers, [{ id: 'p', name: 'P' }]);
  const vision = result.data.models.find((entry) => entry.model === 'vision');
  assert.deepEqual(vision.modalities, ['text', 'image']);
  assert.deepEqual(vision.reasoning_efforts, ['high', 'low']);
  assert.equal(result.data.groups, undefined);
  assert.equal(result.data.failures.length, 0);
});

test('route follows main and reports authorization', async () => {
  const { ctx } = makeContext();
  const operations = apply(ctx, {});
  const result = await operations.operate({ action: 'route' }, { agent: makeAgent() });
  assert.equal(result.ok, true);
  assert.deepEqual(result.data.route, {
    provider: 'p',
    model: 'vision',
    reasoning_effort: 'high',
    reasoning_source: 'main_session',
    image_capable: true,
    selection_source: 'main_session',
  });
  assert.equal(result.data.policy.allowed, true);
  assert.equal(result.data.policy.source, 'parent_route');
});

test('unknown action answers a JSON envelope failure', async () => {
  const { ctx } = makeContext();
  const operations = apply(ctx, {});
  const result = await operations.operate({ action: 'not-an-action' });
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'UNKNOWN_ACTION');
});

test('command parses JSON, returns parseable envelope and rejects bad input', async () => {
  const { ctx, registrations } = makeContext();
  apply(ctx, {});
  const cmd = command(registrations);
  assert.equal(cmd.recordInput, false, 'raw command JSON may contain private IR or image bytes');

  const status = await invokeCommand(cmd, { action: 'status' });
  assert.equal(status.kind, 'success');
  const parsed = JSON.parse(status.text);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.data.plugin, 'dsh-electronic-schematic');

  const malformed = await invokeCommand(cmd, '{not json');
  assert.equal(JSON.parse(malformed.text).error.code, 'INVALID_JSON');

  const attached = await invokeCommand(
    cmd,
    { action: 'validate', ir: clone(RC) },
    { attachments: [IMAGE] },
  );
  assert.equal(JSON.parse(attached.text).error.code, 'INVALID_REQUEST');
});

test('component CSV uses the same result and errors through command and tool', async () => {
  const { ctx, registrations } = makeContext();
  apply(ctx, {});
  const agent = makeAgent();
  const exec = { agent, signal: new AbortController().signal };
  await tool(registrations, 'schematic_activate').definition.execute({}, exec);
  const heavy = tool(registrations, 'schematic');
  assert.equal(heavy.options.when({ agent }), true);
  assert.ok(heavy.definition.parameters.properties.action.enum.includes('components_csv'));

  const request = { action: 'components_csv', ir: clone(RC) };
  const fromCommand = JSON.parse((await invokeCommand(command(registrations), request, exec)).text);
  assert.equal(fromCommand.ok, true);
  assert.match(fromCommand.data.csv, /^id,type,value,spice_value,terminals,/);
  assert.match(fromCommand.data.csv, /R1,passive\.resistor,/);
  assert.deepEqual(await heavy.definition.execute(request, exec), fromCommand);
  const missingIr = { action: 'components_csv' };
  const error = JSON.parse((await invokeCommand(command(registrations), missingIr, exec)).text);
  assert.equal(error.error.code, 'INVALID_REQUEST');
  assert.deepEqual(await heavy.definition.execute(missingIr, exec), error);
});

test('gate tools stay visible and the heavy tool is conditional on activation', async () => {
  const { ctx, registrations, services } = makeContext();
  const operations = apply(ctx, {});
  const statusTool = tool(registrations, 'schematic_status');
  const activateTool = tool(registrations, 'schematic_activate');
  const heavy = tool(registrations, 'schematic');

  const agent = makeAgent();
  assert.equal(heavy.options.when({ agent }), false);

  const activated = await activateTool.definition.execute(
    {},
    { agent, signal: new AbortController().signal },
  );
  assert.equal(activated.ok, true);
  assert.equal(heavy.options.when({ agent }), true);

  const status = await statusTool.definition.execute(
    {},
    { agent, signal: new AbortController().signal },
  );
  assert.equal(status.ok, true);
  assert.equal(status.data.active, true);
  assert.ok(services.subagents);

  // Deactivation is exposed through the registered gate; use the same
  // operation layer as UI and tools to verify the cleanup transition.
  const direct = await operations.operate({ action: 'deactivate' }, { agent });
  assert.equal(direct.ok, true);
  assert.equal(heavy.options.when({ agent }), false);
});

test('reader stays provisional, omits same-route agentOptions and passes image blocks', async () => {
  const readerIr = clone(MOCK_READER_RC);
  readerIr.read_status = 'verified';
  const { ctx, startCalls } = makeContext({
    spawnResult: {
      stopReason: 'completed',
      output: [{ type: 'text', text: JSON.stringify(readerIr) }],
    },
  });
  const operations = apply(ctx, {});
  const agent = makeAgent();
  const result = await operations.operate(
    { action: 'reader', prompt: 'read this' },
    { agent, attachments: [IMAGE] },
  );
  assert.equal(result.ok, true);
  assert.equal(result.data.provisional, true);
  assert.equal(result.data.ir.read_status, 'provisional');
  assert.equal(result.data.ir.provenance.reader.provisional, true);
  assert.equal(startCalls.length, 1);
  assert.equal(startCalls[0].agentOptions, undefined);
  assert.equal(startCalls[0].prompt.filter((block) => block.type === 'image').length, 1);
  assert.ok(result.data.warnings.some((warning) => /provisional/.test(warning)));
});

for (const [label, marker] of [
  ['boolean marker', { no_diagram: true }],
  ['status marker', { status: 'no-diagram' }],
]) {
  test(`mock Reader ${label} returns only a provisional no-diagram result and Host job`, async () => {
    const forgedJob = {
      id: 'model-forged-id',
      startedAt: 'model-forged-time',
      configHash: 'model-forged-hash',
      image: 'model-forged-image',
    };
    const response = {
      ...marker,
      reason: 'The supplied synthetic sample contains no circuit.',
      ir: clone(RC),
      revision: 'model-forged-revision',
      diagram: '<svg>model-forged-diagram</svg>',
      netlist: 'model-forged-netlist',
      image: 'model-forged-image',
      job: forgedJob,
    };
    const { ctx, startCalls } = makeContext({
      spawnResult: {
        stopReason: 'completed',
        output: [{ type: 'text', text: JSON.stringify(response) }],
      },
    });
    const operations = apply(ctx, {});
    const agent = makeAgent();
    const run = () => operations.operate({ action: 'reader' }, { agent, attachments: [IMAGE] });
    const first = await run();
    const second = await run();
    for (const result of [first, second]) {
      assert.equal(result.ok, true);
      assert.deepEqual(Object.keys(result.data).sort(), [
        'job',
        'noDiagram',
        'provisional',
        'reason',
      ]);
      assert.equal(result.data.noDiagram, true);
      assert.equal(result.data.provisional, true);
      // A synthetic reason checks passthrough only; model text is not a privacy guarantee.
      assert.equal(result.data.reason, response.reason);
      assert.deepEqual(Object.keys(result.data.job).sort(), ['configHash', 'id', 'startedAt']);
      assert.match(
        result.data.job.id,
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
      assert.match(result.data.job.configHash, /^[0-9a-f]{16}$/);
      assert.ok(Number.isFinite(Date.parse(result.data.job.startedAt)));
      for (const value of ['model-forged', IMAGE.attachment.attachmentId, IMAGE.attachment.name])
        assert.equal(JSON.stringify(result.data).includes(value), false);
    }
    assert.notEqual(first.data.job.id, second.data.job.id);
    assert.equal(first.data.job.configHash, second.data.job.configHash);
    assert.equal(startCalls.length, 2);
    assert.ok(startCalls.every((call) => call.prompt.some((block) => block.type === 'image')));
  });
}

test('reader rejects invalid model IR instead of accepting a failed validation report', async () => {
  const conflict = clone(MOCK_READER_RC);
  conflict.components[0].terminals['1'] = 'UNKNOWN_NET';
  const missingUncertainty = clone(AMBIGUOUS);
  missingUncertainty.uncertainties = [];
  for (const ir of [{ foo: 1 }, conflict, missingUncertainty]) {
    const { ctx } = makeContext({
      spawnResult: {
        stopReason: 'completed',
        output: [{ type: 'text', text: JSON.stringify(ir) }],
      },
    });
    const operations = apply(ctx, {});
    const result = await operations.operate(
      { action: 'reader' },
      { agent: makeAgent(), attachments: [IMAGE] },
    );
    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'READER_INVALID_IR');
    assert.equal(result.data, undefined);
  }
});

test('the reader and host share one human-review field list', async () => {
  const { HUMAN_REVIEW_FIELDS } = await import('../../src/core/crossing-targets.js');
  assert.deepEqual([...HUMAN_REVIEW_FIELDS], ['user_confirmation', 'resolution_status']);
  // Reader rejects the same two names (via the shared constant) and adds its
  // own convention self-verification rule.
  const source = readFileSync(new URL('../../src/host/reader.js', import.meta.url), 'utf8');
  assert.match(source, /HUMAN_REVIEW_FIELDS\[0\]/u);
  assert.match(source, /HUMAN_REVIEW_FIELDS\[1\]/u);
  assert.match(source, /convention_verified/u);
});

test('Reader rejects human-review fields rather than treating them as observations', async () => {
  const cases = [
    ['revision_state', (ir) => (ir.revision_state = {})],
    [
      'convention_verified',
      (ir) => {
        // A naked X would be accepted as connected if the Reader could verify its own convention.
        ir.interpretation.crossing_convention = 'plain_bridge';
        ir.interpretation.convention_verified = true;
        ir.components[1].terminals['1'] = 'NET_B';
        ir.observations.crossings[0].resolution = 'connected';
        ir.uncertainties = [];
      },
    ],
    ['user_confirmation', (ir) => (ir.observations.crossings[0].user_confirmation = null)],
    ['resolution_status', (ir) => (ir.uncertainties[0].resolution_status = null)],
    // Crossing-shaped fields inside an uncertainty could later be mistaken for
    // a crossing record that a human confirmed.
    ...[
      'wire_a',
      'wire_b',
      'xy',
      'resolution',
      'geometry',
      'dot',
      'bridge',
      'endpoint_touches_other_wire',
      'reason',
    ].map((field) => [
      `crossing field ${field} in uncertainty`,
      (ir) => {
        ir.uncertainties[0][field] = null;
      },
    ]),
  ];
  for (const [field, setField] of cases) {
    const ir = clone(AMBIGUOUS);
    setField(ir);
    const { ctx } = makeContext({
      spawnResult: {
        stopReason: 'completed',
        output: [{ type: 'text', text: JSON.stringify(ir) }],
      },
    });
    const result = await apply(ctx, {}).operate(
      { action: 'reader' },
      { agent: makeAgent(), attachments: [IMAGE] },
    );
    assert.equal(result.ok, false, field);
    assert.equal(result.error.code, 'READER_INVALID_IR', field);
    assert.match(result.error.message, /human review or revision fields/);
    assert.equal(result.data, undefined);
  }
});

test('Reader requires local observation evidence even if it labels its output generated', async () => {
  for (const resolution of ['connected', 'disconnected']) {
    const ir = clone(AMBIGUOUS);
    ir.source = { kind: 'generated' };
    // This shared terminal label makes even a claimed merge internally consistent.
    ir.components[1].terminals['1'] = 'NET_B';
    ir.observations.crossings[0] = {
      id: 'x1',
      wire_a: 'w1',
      wire_b: 'w2',
      resolution,
      evidence_strength: 'direct',
    };
    ir.uncertainties = [];
    const { ctx } = makeContext({
      spawnResult: {
        stopReason: 'completed',
        output: [{ type: 'text', text: JSON.stringify(ir) }],
      },
    });
    const operations = apply(ctx, {});
    const result = await operations.operate(
      { action: 'reader' },
      { agent: makeAgent(), attachments: [IMAGE] },
    );
    const structured = { ...ir, read_status: 'born-digital', source: { kind: 'generated' } };
    assert.equal((await operations.operate({ action: 'validate', ir: structured })).ok, true);
    assert.equal(result.ok, false, resolution);
    assert.equal(result.error.code, 'READER_INVALID_IR');
    assert.match(result.error.message, /local observation evidence/u);
    assert.equal(result.data, undefined);
  }
});

test('Reader preserves a direct crossing mark without claiming a verified convention', async () => {
  const ir = clone(AMBIGUOUS);
  ir.components[1].terminals['1'] = 'NET_B';
  const crossing = ir.observations.crossings[0];
  crossing.dot = 'present';
  crossing.resolution = 'connected';
  ir.uncertainties = [];
  const { ctx, startCalls } = makeContext({
    spawnResult: {
      stopReason: 'completed',
      output: [{ type: 'text', text: JSON.stringify(ir) }],
    },
  });
  const result = await apply(ctx, {}).operate(
    { action: 'reader' },
    { agent: makeAgent(), attachments: [IMAGE] },
  );
  assert.equal(result.ok, true, result.error?.message);
  assert.equal(result.data.ir.read_status, 'provisional');
  assert.equal(result.data.ir.interpretation.convention_verified, false);
  assert.deepEqual(result.data.ir.observations.crossings, [crossing]);
  assert.deepEqual(
    result.data.validation.topology.groups.map(({ wires }) => wires),
    [['w1', 'w2']],
  );
  const prompt = startCalls[0].prompt
    .filter(({ type }) => type === 'text')
    .map(({ text }) => text)
    .join('\n');
  assert.match(prompt, /Do not set convention_verified to true/u);
});

test('Reader preserves original crossing observations and only returns draft or provisional status', async () => {
  for (const claimed of ['draft', 'provisional', 'born-digital', 'author-confirmed']) {
    const ir = clone(AMBIGUOUS);
    ir.read_status = claimed;
    const { ctx } = makeContext({
      spawnResult: {
        stopReason: 'completed',
        output: [{ type: 'text', text: JSON.stringify(ir) }],
      },
    });
    const result = await apply(ctx, {}).operate(
      { action: 'reader' },
      { agent: makeAgent(), attachments: [IMAGE] },
    );
    assert.equal(result.ok, true, result.error?.message);
    const output = result.data.ir;
    assert.equal(output.read_status, claimed === 'draft' ? 'draft' : 'provisional');
    assert.equal(
      output.provenance.reader.downgraded_from,
      output.read_status === claimed ? undefined : claimed,
    );
    assert.deepEqual(output.observations, ir.observations);
    assert.deepEqual(output.uncertainties, ir.uncertainties);
    assert.deepEqual(result.data.validation.topology.ambiguous_crossings, ['x1']);
  }
});

test('strict rendering returns a localized stable error and component locations', async () => {
  const { ctx } = makeContext();
  const operations = apply(ctx, {});
  for (const preset of ['gbt-strict', 'iec-standard']) {
    const response = await operations.operate({
      action: 'render',
      ir: clone(RC),
      options: { preset, backend: 'svg' },
    });
    assert.equal(response.ok, false);
    assert.equal(response.error.code, 'SYMBOL_UNVERIFIED');
    assert.equal(response.error.details.components[0].id, 'V1');
  }
});

test('a document render request cannot downgrade a configured strict preset', async () => {
  // The operator configured a strict profile in the entry options; the IR asks for a lax one.
  const { ctx } = makeContext({ config: { preset: 'gbt-strict' } });
  const operations = apply(ctx, {});
  const ir = clone(RC);
  ir.render_request = { preset: 'default' };
  for (const action of ['render']) {
    const response = await operations.operate({ action, ir: clone(ir), options: {} });
    assert.equal(response.ok, false, action);
    assert.equal(response.error.code, 'SYMBOL_UNVERIFIED');
  }
  // An explicit per-call choice still wins: the operator may deliberately preview.
  const explicit = await operations.operate({
    action: 'render',
    ir: clone(ir),
    options: { preset: 'default', backend: 'svg' },
  });
  assert.equal(explicit.ok, true, explicit.error?.message);
  assert.equal(explicit.data.report.preset, 'default');
  assert.equal(explicit.data.report.claim_strict_compliance, false);
  // Without a document request the configured preset still applies.
  const plain = await operations.operate({ action: 'render', ir: clone(RC), options: {} });
  assert.equal(plain.error.code, 'SYMBOL_UNVERIFIED');
});

test('validate and netlist share the lifecycle uncertainty boundary', async () => {
  const { ctx } = makeContext();
  const operations = apply(ctx, {});
  const ir = clone(AMBIGUOUS);
  ir.uncertainties = [];
  const validation = await operations.operate({ action: 'validate', ir });
  assert.equal(validation.data.valid, false);
  assert.equal(validation.data.lifecycle_error, 'IR_UNCERTAINTY_MISSING');
  const netlist = await operations.operate({ action: 'netlist', ir });
  assert.equal(netlist.ok, false);
  assert.equal(netlist.error.code, 'IR_UNCERTAINTY_MISSING');
  const valid = await operations.operate({ action: 'validate', ir: clone(RC) });
  assert.match(valid.data.topology_fingerprint, /^[a-f0-9]{64}$/);
});

test('render_execute fails closed without a grant and leaves source generation intact', async () => {
  const { ctx, registrations } = makeContext();
  const operations = apply(ctx, {});
  const agent = makeAgent();
  await operations.operate({ action: 'activate' }, { agent });
  const request = { action: 'render_execute', ir: clone(RC), options: { backend: 'schemdraw' } };
  const denied = await operations.operate(request, { agent });
  assert.equal(denied.ok, false);
  assert.equal(denied.error.code, 'SANDBOX_DENIED');
  assert.equal(denied.data, undefined);
  assert.equal('source' in denied, false);
  assert.equal('report' in denied, false);
  assert.deepEqual(
    JSON.parse((await invokeCommand(command(registrations), request, { agent })).text),
    denied,
  );
  const modelTool = tool(registrations, 'schematic');
  const publishedActions = modelTool.definition.parameters.properties.action.enum;
  for (const action of ['render_execute', 'simulate_execute', 'confirm_execution']) {
    assert.equal(publishedActions.includes(action), false, action);
  }
  const modelResult = await modelTool.definition.execute(request, { agent });
  assert.equal(modelResult.ok, false);
  assert.equal(modelResult.error.code, 'UNKNOWN_ACTION');
  const confirmAsTool = await modelTool.definition.execute(
    { action: 'confirm_execution', ir: clone(RC), options: { backend: 'schemdraw' } },
    { agent },
  );
  assert.equal(confirmAsTool.ok, false);
  assert.equal(confirmAsTool.error.code, 'UNKNOWN_ACTION');

  for (const key of ['runner', 'source', 'command', 'cwd', 'env']) {
    const invalid = await operations.operate(
      { ...request, options: { ...request.options, [key]: 'not allowed' } },
      { agent },
    );
    assert.equal(invalid.error.code, 'INVALID_REQUEST');
  }
  const preview = await operations.operate({ ...request, action: 'render' }, { agent });
  assert.equal(preview.ok, true, preview.error?.message);
  assert.equal(preview.data.format, 'py');
  assert.equal(preview.data.report.source_execution, 'not-executed');
});

test(
  'render_execute requires a grant, a runner client and a runner callback',
  { timeout: 5000 },
  async () => {
    const { client, calls } = createFakeRunnerClient();
    const runnerCalls = [];
    const { operations } = makeRenderOperations({
      config: EXECUTION_CONFIG,
      renderRunner: runnerStub(runnerCalls),
      runnerClient: client,
    });
    const noGrant = await operations.operate(
      { action: 'render_execute', ir: clone(RC), options: { backend: 'schemdraw' } },
      { agent: makeAgent() },
    );
    assert.equal(noGrant.ok, false);
    assert.equal(noGrant.error.code, 'RENDER_AUTH_REQUIRED');

    const confirmed = await confirmExecution(operations);
    assert.equal(confirmed.ok, true, confirmed.error?.message);
    const grant = confirmed.data.grant;
    const runtimes = [{ renderRunner: runnerStub(runnerCalls) }, { runnerClient: client }, {}];
    for (const [index, runtime] of runtimes.entries()) {
      const { ctx } = makeContext();
      const broken = createOperations({
        ctx,
        readConfig: () => EXECUTION_CONFIG,
        active: new Set(),
        ...runtime,
      });
      const result = await broken.operate(
        { action: 'render_execute', ir: clone(RC), options: { backend: 'schemdraw', grant } },
        { agent: makeAgent() },
      );
      assert.equal(result.ok, false, `runtime ${index}`);
      assert.equal(result.error.code, 'RUNNER_UNAVAILABLE', `runtime ${index}`);
    }
    assert.equal(runnerCalls.length, 0);
    assert.equal(calls.render.length, 0);
  },
);

test('render_execute accepts only the exact grant object from confirm_execution', async () => {
  const { client } = createFakeRunnerClient();
  const { operations } = makeRenderOperations({
    config: EXECUTION_CONFIG,
    renderRunner: runnerStub([]),
    runnerClient: client,
  });
  const grant = (await confirmExecution(operations)).data.grant;
  const wrongSecret = issueGrant({
    secret: 'b'.repeat(64),
    facts: {
      backend: grant.backend,
      source_sha256: grant.source_sha256,
      topology_fingerprint: grant.topology_fingerprint,
      timeout_ms: grant.timeout_ms,
    },
  });
  const cases = [
    grant.token,
    { token: grant.token },
    { ...grant, extra: 'field' },
    { ...grant, nonce: 'not-a-uuid' },
    { ...grant, source_sha256: 'not-hex' },
    { ...grant, timeout_ms: 5 },
    { ...grant, token: 'a'.repeat(64) },
    wrongSecret,
  ];
  for (const candidate of cases) {
    const result = await operations.operate(
      {
        action: 'render_execute',
        ir: clone(RC),
        options: { backend: 'schemdraw', grant: candidate },
      },
      { agent: makeAgent() },
    );
    assert.equal(result.ok, false, String(candidate));
    assert.equal(result.error.code, 'RENDER_AUTH_INVALID', String(candidate));
  }
});

test(
  'render and render_execute share one generated source for the same options',
  { timeout: 5000 },
  async () => {
    const runnerCalls = [];
    const { client } = createFakeRunnerClient();
    const { operations } = makeRenderOperations({
      config: EXECUTION_CONFIG,
      renderRunner: runnerStub(runnerCalls),
      runnerClient: client,
    });
    const agent = makeAgent();
    const options = {
      backend: 'circuitikz',
      preset: 'ieee-classic',
      powerPresentation: { diagram_context: 'digital_logic' },
    };
    const preview = await operations.operate(
      { action: 'render', ir: clone(RC), options },
      { agent },
    );
    assert.equal(preview.ok, true, preview.error?.message);
    assert.equal(preview.data.format, 'tex');
    assert.match(preview.data.source, /american resistors/);

    const confirmed = await operations.operate(
      {
        action: 'confirm_execution',
        ir: clone(RC),
        options: { ...options, timeoutMs: 2000 },
      },
      { agent },
    );
    assert.equal(confirmed.ok, true, confirmed.error?.message);
    assert.equal(
      confirmed.data.grant.source_sha256,
      createHash('sha256').update(preview.data.source, 'utf8').digest('hex'),
    );

    const executed = await operations.operate(
      {
        action: 'render_execute',
        ir: clone(RC),
        options: { ...options, timeoutMs: 2000, grant: confirmed.data.grant },
      },
      { agent },
    );
    assert.equal(executed.ok, true, executed.error?.message);
    assert.equal(executed.data.source, preview.data.source);
    assert.equal(executed.data.source_format, preview.data.format);
    assert.equal(runnerCalls[0].source, preview.data.source);
    assert.equal(executed.data.source_sha256, confirmed.data.grant.source_sha256);
    assert.equal(executed.data.report.source_execution, 'executed');
  },
);

test('confirm_execution binds the same Custom mixed-gate source bytes as render', async () => {
  const runnerCalls = [];
  const { client } = createFakeRunnerClient();
  const { operations } = makeRenderOperations({
    config: EXECUTION_CONFIG,
    renderRunner: runnerStub(runnerCalls),
    runnerClient: client,
  });
  const agent = makeAgent();
  const request = {
    ir: clone(MIXED_GATES),
    options: { ...MIXED_LOGIC_OVERRIDES, backend: 'circuitikz' },
  };
  const preview = await operations.operate({ ...request, action: 'render' }, { agent });
  assert.equal(preview.ok, true, preview.error?.message);
  assert.equal(preview.data.format, 'tex');
  assert.match(preview.data.source, /shape=european and port/);
  assert.match(preview.data.source, /shape=ieeestd or port/);
  assert.equal(preview.data.report.source_execution, 'not-executed');
  assert.deepEqual(runnerCalls, []);

  const timeoutMs = 2000;
  const confirmed = await operations.operate(
    { ...request, action: 'confirm_execution', options: { ...request.options, timeoutMs } },
    { agent },
  );
  assert.equal(confirmed.ok, true, confirmed.error?.message);
  assert.equal(confirmed.data.mode, 'render');
  assert.equal(confirmed.data.timeout_ms, timeoutMs);
  assert.deepEqual(runnerCalls, []);

  const executed = await operations.operate(
    {
      ...request,
      action: 'render_execute',
      options: { ...request.options, timeoutMs, grant: confirmed.data.grant },
    },
    { agent },
  );
  assert.equal(executed.ok, true, executed.error?.message);
  const source_sha256 = createHash('sha256').update(preview.data.source, 'utf8').digest('hex');
  assert.equal(runnerCalls.length, 1);
  assert.equal(runnerCalls[0].source, preview.data.source);
  assert.equal(executed.data.source, preview.data.source);
  assert.equal(executed.data.source_sha256, source_sha256);
  assert.equal(executed.data.report.source_execution, 'executed');
  assert.equal(executed.data.report.claim_strict_compliance, false);
  assert.equal(executed.data.report.topology_fingerprint, preview.data.report.topology_fingerprint);
});

test('render, confirm_execution and render_execute fail closed on invalid overrides', async () => {
  const runnerCalls = [];
  const { client, calls } = createFakeRunnerClient();
  const { operations } = makeRenderOperations({
    config: EXECUTION_CONFIG,
    renderRunner: runnerStub(runnerCalls),
    runnerClient: client,
  });
  const agent = makeAgent();
  const rejectedPayload = 'invalid-override-value-must-not-echo';
  const rejectedKey = 'invalid-override-key-must-not-echo';
  const cases = [
    [MIXED_GATES, { ...MIXED_LOGIC_OVERRIDES, backend: 'schemdraw' }, 'RENDER_UNSUPPORTED'],
    ...['gbt-strict', 'iec-standard'].map((preset) => [
      MIXED_GATES,
      { ...MIXED_LOGIC_OVERRIDES, backend: 'circuitikz', preset },
      'SYMBOL_UNVERIFIED',
    ]),
    [
      MIXED_GATES,
      {
        ...MIXED_LOGIC_OVERRIDES,
        backend: 'circuitikz',
        component_overrides: { U2: MIXED_LOGIC_OVERRIDES.component_overrides['logic_basic.or'] },
      },
      'INVALID_REQUEST',
    ],
    [RC, { ...MIXED_LOGIC_OVERRIDES, backend: 'circuitikz' }, 'INVALID_REQUEST'],
    [
      MIXED_GATES,
      {
        ...MIXED_LOGIC_OVERRIDES,
        backend: 'circuitikz',
        category_overrides: {
          [rejectedKey]: CATEGORY_LOGIC_OVERRIDE.category_overrides.logic_basic,
        },
      },
      'INVALID_REQUEST',
    ],
    [
      MIXED_GATES,
      {
        ...MIXED_LOGIC_OVERRIDES,
        backend: 'circuitikz',
        category_overrides: {
          logic_basic: {
            ...CATEGORY_LOGIC_OVERRIDE.category_overrides.logic_basic,
            style: rejectedPayload,
          },
        },
      },
      'INVALID_REQUEST',
    ],
  ];
  for (const [ir, options, code] of cases) {
    for (const action of ['render', 'confirm_execution']) {
      const result = await operations.operate({ action, ir: clone(ir), options }, { agent });
      assert.equal(result.ok, false, `${action}: ${code}`);
      assert.equal(result.error.code, code, `${action}: ${result.error.message}`);
      if (code === 'RENDER_UNSUPPORTED') assert.match(result.error.message, /rectangular/i);
      assert.equal(result.data, undefined);
      const serialized = JSON.stringify(result);
      assert.doesNotMatch(serialized, /"(?:category_overrides|component_overrides)":/);
      assert.ok(!serialized.includes(rejectedKey));
      assert.ok(!serialized.includes(rejectedPayload));
    }
  }
  const missingGrant = await operations.operate(
    {
      action: 'render_execute',
      ir: clone(MIXED_GATES),
      options: { ...MIXED_LOGIC_OVERRIDES, backend: 'circuitikz' },
    },
    { agent },
  );
  assert.equal(missingGrant.error.code, 'RENDER_AUTH_REQUIRED');
  assert.deepEqual(runnerCalls, []);
  assert.equal(calls.render.length, 0);
});

test('tampered, expired or replayed grants never reach the renderer', async () => {
  const runnerCalls = [];
  const { client } = createFakeRunnerClient();
  const { operations } = makeRenderOperations({
    config: EXECUTION_CONFIG,
    renderRunner: runnerStub(runnerCalls),
    runnerClient: client,
  });
  const agent = makeAgent();
  const grant = (await confirmExecution(operations)).data.grant;

  for (const tampered of [
    { ...grant, token: 'a'.repeat(64) },
    { ...grant, source_sha256: 'b'.repeat(64) },
    { ...grant, backend: 'circuitikz' },
  ]) {
    const rejected = await operations.operate(
      {
        action: 'render_execute',
        ir: clone(RC),
        options: { backend: 'schemdraw', grant: tampered },
      },
      { agent },
    );
    assert.equal(rejected.ok, false);
    assert.equal(rejected.error.code, 'RENDER_AUTH_INVALID');
  }
  assert.deepEqual(runnerCalls, []);

  const expired = issueGrant({
    secret: TEST_SECRET,
    facts: {
      backend: grant.backend,
      source_sha256: grant.source_sha256,
      topology_fingerprint: grant.topology_fingerprint,
      timeout_ms: grant.timeout_ms,
    },
    now: Date.now() - 10 * 60_000,
    ttlMs: 1000,
  });
  const expiredResult = await operations.operate(
    { action: 'render_execute', ir: clone(RC), options: { backend: 'schemdraw', grant: expired } },
    { agent },
  );
  assert.equal(expiredResult.error.code, 'RENDER_AUTH_EXPIRED');
  assert.deepEqual(runnerCalls, []);

  const oneShot = (await confirmExecution(operations)).data.grant;
  const first = await operations.operate(
    { action: 'render_execute', ir: clone(RC), options: { backend: 'schemdraw', grant: oneShot } },
    { agent },
  );
  assert.equal(first.ok, true, first.error?.message);
  assert.equal(runnerCalls.length, 1);
  const replay = await operations.operate(
    { action: 'render_execute', ir: clone(RC), options: { backend: 'schemdraw', grant: oneShot } },
    { agent },
  );
  assert.equal(replay.ok, false);
  assert.equal(replay.error.code, 'RENDER_AUTH_REPLAY');
  assert.equal(runnerCalls.length, 1);
});

test('a grant for another preset or topology is refused instead of rendering', async () => {
  const runnerCalls = [];
  const { client } = createFakeRunnerClient();
  const { operations } = makeRenderOperations({
    config: EXECUTION_CONFIG,
    renderRunner: runnerStub(runnerCalls),
    runnerClient: client,
  });
  const agent = makeAgent();
  const grant = (await confirmExecution(operations)).data.grant;
  const changedPreset = await operations.operate(
    {
      action: 'render_execute',
      ir: clone(RC),
      options: { backend: 'schemdraw', preset: 'ieee-classic', grant },
    },
    { agent },
  );
  assert.equal(changedPreset.ok, false);
  assert.equal(changedPreset.error.code, 'RENDER_SOURCE_MISMATCH');

  const wrongTopology = issueGrant({
    secret: TEST_SECRET,
    facts: {
      backend: grant.backend,
      source_sha256: grant.source_sha256,
      topology_fingerprint: 'a'.repeat(64),
      timeout_ms: grant.timeout_ms,
    },
  });
  const topologyResult = await operations.operate(
    {
      action: 'render_execute',
      ir: clone(RC),
      options: { backend: 'schemdraw', grant: wrongTopology },
    },
    { agent },
  );
  assert.equal(topologyResult.ok, false);
  assert.equal(topologyResult.error.code, 'RENDER_SOURCE_MISMATCH');
  assert.deepEqual(runnerCalls, []);
});

test('render_execute does not run the renderer when aborted or disabled', async () => {
  const runnerCalls = [];
  const { client } = createFakeRunnerClient();
  const { operations, state } = makeRenderOperations({
    config: EXECUTION_CONFIG,
    renderRunner: runnerStub(runnerCalls),
    runnerClient: client,
  });
  const grant = (await confirmExecution(operations)).data.grant;
  const controller = new AbortController();
  controller.abort();
  const aborted = await operations.operate(
    { action: 'render_execute', ir: clone(RC), options: { backend: 'schemdraw', grant } },
    { agent: makeAgent(), signal: controller.signal },
  );
  assert.equal(aborted.ok, false);
  assert.equal(aborted.error.code, 'RENDER_EXECUTION_ABORTED');

  state.config = { ...EXECUTION_CONFIG, enabled: false };
  const disabled = await operations.operate(
    { action: 'render_execute', ir: clone(RC), options: { backend: 'schemdraw', grant } },
    { agent: makeAgent() },
  );
  assert.equal(disabled.ok, false);
  assert.equal(disabled.error.code, 'SCHEMATIC_DISABLED');

  state.config = { ...EXECUTION_CONFIG, allowBackendExecution: false };
  const sandboxed = await operations.operate(
    { action: 'render_execute', ir: clone(RC), options: { backend: 'schemdraw', grant } },
    { agent: makeAgent() },
  );
  assert.equal(sandboxed.ok, false);
  assert.equal(sandboxed.error.code, 'SANDBOX_DENIED');
  assert.deepEqual(runnerCalls, []);
});

test('the render operation names unsupported disconnected T geometry instead of a renderer failure', async () => {
  const ir = clone(AMBIGUOUS);
  ir.observations.wires[1].points[0] = [310, 250];
  Object.assign(ir.observations.crossings[0], {
    geometry: 'T',
    dot: 'absent',
    bridge: 'present',
    endpoint_touches_other_wire: true,
    resolution: 'disconnected',
    reason: 'visible bridge preserves separate wires',
  });
  ir.uncertainties = [];
  const { operations } = makeRenderOperations();
  const agent = makeAgent();
  const valid = await operations.operate({ action: 'validate', ir }, { agent });
  assert.equal(valid.ok, true);
  assert.equal(valid.data.valid, true);
  const snapshot = structuredClone(ir);
  for (const backend of ['svg', 'circuitikz', 'schemdraw']) {
    const rendered = await operations.operate(
      { action: 'render', ir, options: { backend } },
      { agent },
    );
    assert.equal(rendered.ok, false);
    assert.equal(rendered.error.code, 'RENDER_UNSUPPORTED');
    assert.match(rendered.error.message, /needs a visible gap or re-route/);
    assert.equal(rendered.data, undefined);
  }
  assert.deepEqual(ir, snapshot);
});

test('a user-confirmed disconnected T remains valid IR but cannot be rendered', async () => {
  const ir = clone(AMBIGUOUS);
  ir.observations.wires[1].points[0] = [310, 250];
  Object.assign(ir.observations.crossings[0], {
    geometry: 'T',
    endpoint_touches_other_wire: false,
  });
  const { operations } = makeRenderOperations();
  const agent = makeAgent();
  const validation = await operations.operate({ action: 'validate', ir }, { agent });
  assert.equal(validation.ok, true);
  assert.equal(validation.data.valid, true);
  const state = validation.data.revision_state;
  const confirmation = await operations.operate(
    {
      action: 'confirm_crossing',
      ir: { ...ir, revision_state: state },
      options: {
        crossingConfirmation: {
          crossingId: 'x1',
          resolution: 'disconnected',
          expectedRevision: state.revision,
          expectedHash: state.hash,
          note: '独立复核未发现电接触',
          evidence: { kind: 'user-confirmation', note: '原图中端头并未接实' },
        },
      },
    },
    { agent },
  );
  assert.equal(confirmation.ok, true, confirmation.error?.message);
  const next = confirmation.data.ir;
  assert.equal(next.observations.crossings[0].resolution, 'disconnected');
  assert.equal(next.observations.crossings[0].geometry, 'T');
  assert.equal(next.read_status, 'provisional');
  assert.deepEqual(next.uncertainties, [
    { ...ir.uncertainties[0], resolution_status: 'disconnected' },
  ]);
  const snapshot = structuredClone(next);
  const revision = confirmation.data.revision_state;
  for (const backend of ['svg', 'circuitikz', 'schemdraw']) {
    const rendered = await operations.operate(
      { action: 'render', ir: { ...next, revision_state: revision }, options: { backend } },
      { agent },
    );
    assert.equal(rendered.ok, false);
    assert.equal(rendered.error.code, 'RENDER_UNSUPPORTED');
    assert.equal(rendered.data, undefined);
  }
  // The same confirmed IR without its revision state is refused earlier: the
  // human-review fields alone never authorize an export.
  const bare = await operations.operate(
    { action: 'render', ir: next, options: { backend: 'svg' } },
    { agent },
  );
  assert.equal(bare.ok, false);
  assert.equal(bare.error.code, 'IR_CONFIRMATION_UNVERIFIED');
  assert.deepEqual(next, snapshot);
});

test('self-declared human review cannot authorize netlist or render exports', async () => {
  const { ctx } = makeContext();
  const operations = apply(ctx, {});
  // A forged IR: the field names of a reviewed document without the state that
  // confirm_crossing issues. Reader already rejects these fields; exports must too.
  const forged = clone(AMBIGUOUS);
  forged.components.find((component) => component.id === 'R2').terminals['1'] = 'NET_B';
  forged.read_status = 'author-confirmed';
  forged.uncertainties = [];
  forged.observations.crossings[0].resolution = 'connected';
  forged.observations.crossings[0].user_confirmation = { kind: 'user-confirmation' };
  for (const [action, extra] of [
    ['netlist', {}],
    ['render', { options: { backend: 'svg' } }],
    ['simulate', {}],
    ['erc', {}],
    ['report', {}],
    ['components_csv', {}],
  ]) {
    const reply = await operations.operate({ action, ir: clone(forged), ...extra });
    assert.equal(reply.ok, false, action);
    assert.equal(reply.error.code, 'IR_CONFIRMATION_UNVERIFIED', action);
    assert.equal(Object.hasOwn(reply, 'data'), false, action);
  }
  // A structurally valid looking state with the wrong hash is not evidence either.
  const state = createIRRevision(clone(forged));
  const tampered = await operations.operate({
    action: 'netlist',
    ir: { ...clone(forged), revision_state: { ...state, hash: '0'.repeat(64) } },
  });
  assert.equal(tampered.error.code, 'IR_CONFIRMATION_UNVERIFIED');
  // A state minted locally (for example by validate) is not confirmation either.
  const local = await operations.operate({
    action: 'render',
    ir: { ...clone(forged), revision_state: state },
    options: { backend: 'svg' },
  });
  assert.equal(local.error?.code, 'IR_CONFIRMATION_UNVERIFIED');
  // Only confirm_crossing in this process issues a record that exports accept.
  const ambiguous = clone(AMBIGUOUS);
  ambiguous.components.find((component) => component.id === 'R2').terminals['1'] = 'NET_B';
  const validated = await operations.operate({ action: 'validate', ir: ambiguous });
  const confirmed = await operations.operate({
    action: 'confirm_crossing',
    ir: { ...ambiguous, revision_state: validated.data.revision_state },
    options: {
      crossingConfirmation: {
        crossingId: 'x1',
        resolution: 'connected',
        expectedRevision: validated.data.revision_state.revision,
        expectedHash: validated.data.revision_state.hash,
        note: '人工确认',
        evidence: { kind: 'user-confirmation', note: '人工确认' },
      },
    },
  });
  assert.equal(confirmed.ok, true, confirmed.error?.message);
  const reviewed = await operations.operate({
    action: 'render',
    ir: { ...confirmed.data.ir, revision_state: confirmed.data.revision_state },
    options: { backend: 'svg' },
  });
  assert.notEqual(reviewed.error?.code, 'IR_CONFIRMATION_UNVERIFIED');
});

test('a confirmed document needs reconfirmation after the Host restarts', async () => {
  const ir = clone(AMBIGUOUS);
  ir.components.find((component) => component.id === 'R2').terminals['1'] = 'NET_B';
  const confirmOn = async (operations) => {
    const validated = await operations.operate({ action: 'validate', ir });
    const state = validated.data.revision_state;
    const confirmed = await operations.operate({
      action: 'confirm_crossing',
      ir: { ...ir, revision_state: state },
      options: {
        crossingConfirmation: {
          crossingId: 'x1',
          resolution: 'connected',
          expectedRevision: state.revision,
          expectedHash: state.hash,
          note: '人工确认',
          evidence: { kind: 'user-confirmation', note: '人工确认' },
        },
      },
    });
    assert.equal(confirmed.ok, true, confirmed.error?.message);
    return confirmed.data;
  };
  // First process writes the confirmation.
  const first = await confirmOn(apply(makeContext().ctx, {}));
  // A new plugin instance stands in for a restarted Host: the issued record is gone.
  const restarted = apply(makeContext().ctx, {});
  const document = { ...first.ir, revision_state: first.revision_state };
  const stale = await restarted.operate({
    action: 'render',
    ir: document,
    options: { backend: 'svg' },
  });
  assert.equal(stale.ok, false);
  assert.equal(stale.error.code, 'IR_CONFIRMATION_UNVERIFIED');
  // The review panel still lists the crossing, so the human can confirm again.
  const reconfirmed = await confirmOn(restarted);
  const rendered = await restarted.operate({
    action: 'render',
    ir: { ...reconfirmed.ir, revision_state: reconfirmed.revision_state },
    options: { backend: 'svg' },
  });
  assert.equal(rendered.ok, true, rendered.error?.message);
  assert.match(rendered.data.svg, /x1: connected/);
});

test('a superseded decision stops authorizing its old document', async () => {
  const ir = clone(AMBIGUOUS);
  ir.components.find((component) => component.id === 'R2').terminals['1'] = 'NET_B';
  const operations = apply(makeContext().ctx, {});
  const validated = await operations.operate({ action: 'validate', ir });
  const state = validated.data.revision_state;
  const confirm = (source, resolution) =>
    operations.operate({
      action: 'confirm_crossing',
      ir: source,
      options: {
        crossingConfirmation: {
          crossingId: 'x1',
          resolution,
          expectedRevision: source.revision_state.revision,
          expectedHash: source.revision_state.hash,
          note: resolution,
          evidence: { kind: 'user-confirmation', note: resolution },
        },
      },
    });
  const connected = await confirm({ ...ir, revision_state: state }, 'connected');
  assert.equal(connected.ok, true, connected.error?.message);
  const detached = await confirm(
    { ...connected.data.ir, revision_state: connected.data.revision_state },
    'disconnected',
  );
  assert.equal(detached.ok, true, detached.error?.message);
  // The earlier "connected" document was replaced by the later decision.
  const superseded = await operations.operate({
    action: 'netlist',
    ir: { ...connected.data.ir, revision_state: connected.data.revision_state },
  });
  assert.equal(superseded.ok, false);
  assert.equal(superseded.error.code, 'IR_CONFIRMATION_UNVERIFIED');
});

test('re-confirmation is an explicit human decision that replaces the earlier resolution', async () => {
  const ir = clone(AMBIGUOUS);
  ir.components.find((component) => component.id === 'R2').terminals['1'] = 'NET_B';
  const operations = apply(makeContext().ctx, {});
  const validated = await operations.operate({ action: 'validate', ir });
  const state = validated.data.revision_state;
  const confirm = (source, resolution, note) =>
    operations.operate({
      action: 'confirm_crossing',
      ir: source,
      options: {
        crossingConfirmation: {
          crossingId: 'x1',
          resolution,
          expectedRevision: source.revision_state.revision,
          expectedHash: source.revision_state.hash,
          note,
          evidence: { kind: 'user-confirmation', note },
        },
      },
    });
  const first = await confirm({ ...ir, revision_state: state }, 'connected', '首次确认');
  assert.equal(first.ok, true, first.error?.message);
  // Flipping a confirmed crossing needs a fresh note and a matching revision;
  // the recorded observation marks are preserved, the decision is replaced.
  const flipped = await confirm(
    { ...first.data.ir, revision_state: first.data.revision_state },
    'disconnected',
    '复核后改判',
  );
  assert.equal(flipped.ok, true, flipped.error?.message);
  assert.equal(flipped.data.ir.observations.crossings[0].resolution, 'disconnected');
  assert.equal(flipped.data.ir.uncertainties[0].resolution_status, 'disconnected');
  assert.equal(flipped.data.ir.observations.crossings[0].dot, ir.observations.crossings[0].dot);
  assert.equal(flipped.data.revision_state.revision, first.data.revision_state.revision + 1);
  // A stale expected revision is refused even with an otherwise valid note.
  const stale = await operations.operate({
    action: 'confirm_crossing',
    ir: { ...flipped.data.ir, revision_state: flipped.data.revision_state },
    options: {
      crossingConfirmation: {
        crossingId: 'x1',
        resolution: 'connected',
        expectedRevision: first.data.revision_state.revision,
        expectedHash: first.data.revision_state.hash,
        note: '旧修订',
        evidence: { kind: 'user-confirmation', note: '旧修订' },
      },
    },
  });
  assert.equal(stale.ok, false);
  assert.equal(stale.error.code, 'IR_REVISION_CONFLICT');
});

test('a confirmation does not launder other records and does not travel to another document', async () => {
  const base = clone(AMBIGUOUS);
  base.components.find((component) => component.id === 'R2').terminals['1'] = 'NET_B';
  // A second, never-confirmed crossing carrying the same field names.
  const plant = {
    ...structuredClone(base.observations.crossings[0]),
    id: 'x2',
    xy: [999, 999],
    resolution: 'connected',
    user_confirmation: { kind: 'user-confirmation', note: 'not confirmed here' },
  };
  base.observations.crossings.push(plant);
  base.uncertainties.push({ target: 'x2', question: 'planted' });
  const { ctx } = makeContext();
  const operations = apply(ctx, {});
  const validated = await operations.operate({ action: 'validate', ir: clone(base) });
  const state = validated.data.revision_state;
  const confirmed = await operations.operate({
    action: 'confirm_crossing',
    ir: { ...clone(base), revision_state: state },
    options: {
      crossingConfirmation: {
        crossingId: 'x1',
        resolution: 'connected',
        expectedRevision: state.revision,
        expectedHash: state.hash,
        note: '确认 x1',
        evidence: { kind: 'user-confirmation', note: '确认 x1' },
      },
    },
  });
  assert.equal(confirmed.ok, true, confirmed.error?.message);
  // Only x1 was confirmed; a document that keeps the planted x2 is still refused.
  const plantedOnly = clone(confirmed.data.ir);
  plantedOnly.observations.crossings = [plant];
  plantedOnly.uncertainties = [];
  const laundered = await operations.operate({
    action: 'netlist',
    ir: { ...plantedOnly, revision_state: confirmed.data.revision_state },
  });
  assert.equal(laundered.ok, false);
  assert.equal(laundered.error.code, 'IR_CONFIRMATION_UNVERIFIED');
  // The same crossing text in another document is not the same review either.
  const moved = clone(confirmed.data.ir);
  moved.document_id = 'another-document';
  moved.observations.wires = moved.observations.wires.map((wire) => ({
    ...wire,
    points: [
      [10, 10],
      [20, 10],
    ],
  }));
  const transferred = await operations.operate({
    action: 'netlist',
    ir: { ...moved, revision_state: confirmed.data.revision_state },
  });
  assert.equal(transferred.ok, false);
  assert.equal(transferred.error.code, 'IR_CONFIRMATION_UNVERIFIED');
});

test('an IR that cannot be fingerprinted still fails as an unverified review', async () => {
  const operations = apply(makeContext().ctx, {});
  const broken = clone(AMBIGUOUS);
  broken.observations.crossings[0].user_confirmation = { kind: 'user-confirmation' };
  broken.observations.crossings[0].wire_a = 'missing-wire';
  for (const action of ['netlist', 'render']) {
    const reply = await operations.operate({
      action,
      ir: broken,
      ...(action === 'render' ? { options: { backend: 'svg' } } : {}),
    });
    assert.equal(reply.error?.code, 'IR_CONFIRMATION_UNVERIFIED', action);
  }
});

test('the review gate also covers IR passed through options', async () => {
  const { ctx } = makeContext();
  const operations = apply(ctx, {});
  const forged = clone(AMBIGUOUS);
  forged.components.find((component) => component.id === 'R2').terminals['1'] = 'NET_B';
  forged.read_status = 'author-confirmed';
  forged.uncertainties = [];
  forged.observations.crossings[0].resolution = 'connected';
  forged.observations.crossings[0].user_confirmation = { kind: 'user-confirmation' };
  // Role handlers read options.ir; the top-level field is absent here.
  const reply = await operations.operate({
    action: 'role',
    role: 'topology_auditor',
    options: { ir: clone(forged), goal: 'review' },
  });
  assert.equal(reply.ok, false);
  assert.equal(reply.error.code, 'IR_CONFIRMATION_UNVERIFIED');
  assert.equal(reply.data, undefined);
});

test('every IR-reading action passes through the review gate', async () => {
  const operations = apply(makeContext().ctx, {});
  const forged = clone(AMBIGUOUS);
  forged.components.find((component) => component.id === 'R2').terminals['1'] = 'NET_B';
  forged.read_status = 'author-confirmed';
  forged.uncertainties = [];
  forged.observations.crossings[0].resolution = 'connected';
  forged.observations.crossings[0].user_confirmation = { kind: 'user-confirmation' };
  // A representative action from each earlier call site, plus one added here,
  // all hit the centralized gate before their own handler body runs.
  for (const action of ['report', 'components_csv', 'erc', 'netlist', 'render', 'simulate']) {
    const reply = await operations.operate({
      action,
      ir: clone(forged),
      ...(action === 'render' ? { options: { backend: 'svg' } } : {}),
    });
    assert.equal(reply.error?.code, 'IR_CONFIRMATION_UNVERIFIED', action);
  }
});

test('validate does not echo a revision state whose history is broken', async () => {
  const operations = apply(makeContext().ctx, {});
  const valid = await operations.operate({ action: 'validate', ir: clone(AMBIGUOUS) });
  const state = valid.data.revision_state;
  for (const history of [
    [{ ...state, revision: 1, previousHash: '0'.repeat(64), hash: 'a'.repeat(64) }],
    [1, 2],
  ]) {
    const forged = { ...state, revision: history.length, history };
    const reply = await operations.operate({
      action: 'validate',
      ir: { ...clone(AMBIGUOUS), revision_state: forged },
    });
    assert.equal(reply.ok, true);
    // The echoed state is either the fresh one or a genuinely valid chain.
    assert.equal(reply.data.revision_state.revision, 0);
    assert.deepEqual(reply.data.revision_state.history, []);
  }
});

test('confirm_crossing returns a revision state and preserves observed marks', async () => {
  const ir = clone(AMBIGUOUS);
  // Align the semantic claim for this positive confirmation path. The original
  // fixture intentionally has NET_B/NET_C conflict and must remain fail-closed.
  ir.components.find((component) => component.id === 'R2').terminals['1'] = 'NET_B';
  const { ctx } = makeContext();
  const operations = apply(ctx, {});
  const valid = await operations.operate({ action: 'validate', ir }, { agent: makeAgent() });
  assert.equal(valid.ok, true);
  const state = valid.data.revision_state;
  const confirmed = await operations.operate(
    {
      action: 'confirm_crossing',
      ir: { ...ir, revision_state: state },
      options: {
        crossingConfirmation: {
          expectedRevision: state.revision,
          expectedHash: state.hash,
          crossingId: 'x1',
          resolution: 'connected',
          evidence: { kind: 'user-confirmation', note: '用户复核原图圆点' },
          note: '确认连接',
        },
      },
    },
    { agent: makeAgent() },
  );
  assert.equal(confirmed.ok, true, confirmed.error?.message);
  assert.equal(confirmed.data.revision_state.revision, 1);
  assert.equal(confirmed.data.ir.observations.crossings[0].dot, 'absent');
  assert.equal(confirmed.data.ir.observations.crossings[0].resolution, 'connected');
});

test('mock Reader → user command confirmation → redraw preserves evidence and export gates', async () => {
  const fixture = clone(AMBIGUOUS);
  fixture.components.find((component) => component.id === 'R2').terminals['1'] = 'NET_B';
  const { ctx, registrations } = makeContext({
    spawnResult: {
      stopReason: 'completed',
      output: [{ type: 'text', text: JSON.stringify(fixture) }],
    },
  });
  apply(ctx, {});
  const agent = makeAgent();
  const run = async (request, attachments) =>
    JSON.parse((await invokeCommand(command(registrations), request, { agent, attachments })).text);
  assert.equal((await run({ action: 'activate' })).ok, true);
  const read = await run({ action: 'reader' }, [IMAGE]);
  assert.equal(read.ok, true, read.error?.message);
  assert.equal(read.data.provisional, true);
  const ir = read.data.ir;
  const preview = await run({ action: 'render', ir, options: { backend: 'svg' } });
  assert.equal(preview.ok, true, preview.error?.message);
  assert.match(preview.data.svg, /x1: ambiguous/);
  const validated = await run({ action: 'validate', ir });
  assert.equal(validated.data.valid, true);
  const state = validated.data.revision_state;
  const request = {
    action: 'confirm_crossing',
    ir: { ...ir, revision_state: state },
    options: {
      crossingConfirmation: {
        crossingId: 'x1',
        resolution: 'connected',
        expectedRevision: state.revision,
        expectedHash: state.hash,
        note: '人工复核模拟交点',
        evidence: { kind: 'user-confirmation', note: '人工复核模拟交点' },
      },
    },
  };
  const model = tool(registrations, 'schematic').definition;
  assert.equal(model.parameters.properties.action.enum.includes('confirm_crossing'), false);
  const refused = await model.execute(request, { agent });
  assert.equal(refused.error?.code, 'UNKNOWN_ACTION');
  const outdated = await run({
    ...request,
    ir: { ...request.ir, title: 'Edited after validation' },
  });
  assert.equal(outdated.ok, false);
  assert.equal(outdated.error?.code, 'IR_HASH_MISMATCH');
  const confirmed = await run(request);
  assert.equal(confirmed.ok, true, confirmed.error?.message);
  const next = confirmed.data.revision_state;
  assert.equal(next.revision, 1);
  assert.equal(next.history[0].previousHash, state.hash);
  assert.equal(next.ir.read_status, ir.read_status);
  assert.deepEqual(next.ir.components, ir.components);
  const observed = ir.observations.crossings[0];
  assert.equal(next.ir.observations.crossings[0].dot, observed.dot);
  assert.equal(next.ir.observations.crossings[0].bridge, observed.bridge);
  const revalidated = await run({ action: 'validate', ir: { ...next.ir, revision_state: next } });
  assert.deepEqual(revalidated.data.revision_state, next);
  const redrawn = await run({
    action: 'render',
    ir: { ...next.ir, revision_state: next },
    options: { backend: 'svg' },
  });
  assert.equal(redrawn.ok, true, redrawn.error?.message);
  assert.match(redrawn.data.svg, /x1: connected/);
  assert.doesNotMatch(redrawn.data.svg, /x1: ambiguous/);
  const source = await run({
    action: 'render',
    ir: { ...next.ir, revision_state: next },
    options: { backend: 'schemdraw' },
  });
  assert.equal(source.ok, false);
  const netlist = await run({ action: 'netlist', ir: { ...next.ir, revision_state: next } });
  assert.equal(netlist.ok, false);
  assert.match(netlist.error.message, /requires verified\/author-confirmed connectivity/);
});

test('reader rejects a route outside the parent route without an allowlist', async () => {
  const { ctx, startCalls } = makeContext();
  const operations = apply(ctx, {});
  const result = await operations.operate(
    {
      action: 'reader',
      prompt: 'read',
      options: {
        config: {
          reader_model: { mode: 'dsh_catalog', catalog_route: { provider: 'p', model: 'vision' } },
        },
      },
    },
    { agent: makeAgent({ provider: 'p', model: 'm' }), attachments: [IMAGE] },
  );
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'POLICY_DENIED');
  assert.equal(startCalls.length, 0);
});

test('reader allows an explicit route recorded in the Session policy', async () => {
  const { ctx, startCalls } = makeContext();
  const operations = apply(ctx, {});
  const agent = makeAgent({
    provider: 'p',
    model: 'm',
    events: [
      {
        type: 'subagent/model-selection-policy',
        data: { allowedModels: [{ provider: 'p', model: 'vision' }] },
      },
    ],
  });
  const result = await operations.operate(
    {
      action: 'reader',
      prompt: 'read',
      options: {
        config: {
          reader_model: { mode: 'dsh_catalog', catalog_route: { provider: 'p', model: 'vision' } },
        },
      },
    },
    { agent, attachments: [IMAGE] },
  );
  assert.equal(result.ok, true);
  assert.deepEqual(startCalls[0].agentOptions, {
    provider: 'p',
    model: 'vision',
    reasoningEffort: 'high',
  });
});

test('reader requires an image and reports a missing provider', async () => {
  const { ctx } = makeContext();
  const operations = apply(ctx, {});
  const noImage = await operations.operate(
    { action: 'reader', prompt: 'read' },
    { agent: makeAgent() },
  );
  assert.equal(noImage.ok, false);
  assert.equal(noImage.error.code, 'IMAGE_REQUIRED');

  const { ctx: noSpawn } = makeContext({ spawn: false });
  const noSpawnOps = apply(noSpawn, {});
  const unavailable = await noSpawnOps.operate(
    { action: 'reader', prompt: 'read' },
    { agent: makeAgent(), attachments: [IMAGE] },
  );
  assert.equal(unavailable.ok, false);
  assert.equal(unavailable.error.code, 'READER_UNAVAILABLE');
});

test('roles are off by default and propose without merging when enabled', async () => {
  const { ctx } = makeContext();
  const operations = apply(ctx, {});
  const disabled = await operations.operate(
    { action: 'role', role: 'topology_auditor', ir: clone(RC) },
    { agent: makeAgent() },
  );
  assert.equal(disabled.ok, false);
  assert.equal(disabled.error.code, 'ROLE_DISABLED');

  const { ctx: enabledCtx, startCalls } = makeContext({
    spawnResult: { stopReason: 'completed', output: [{ type: 'text', text: '{"findings":[]}' }] },
  });
  enabledCtx.fiber.entry.options.config = { subagentsEnabled: true };
  const enabledOps = apply(enabledCtx, { subagentsEnabled: true });
  const result = await enabledOps.operate(
    { action: 'role', role: 'topology_auditor', ir: clone(RC) },
    { agent: makeAgent() },
  );
  assert.equal(result.ok, true, result.error?.message);
  assert.equal(result.data.notMerged, true);
  assert.equal(result.data.provisional, true);
  assert.deepEqual(result.data.proposal, { findings: [] });
  assert.equal(startCalls.length, 1);
});

test('save_settings fails clearly without configEditor and persists through it when present', async () => {
  const { ctx } = makeContext();
  const operations = apply(ctx, {});
  const unavailable = await operations.operate({
    action: 'save_settings',
    options: { settings: { preset: 'default' } },
  });
  assert.equal(unavailable.ok, false);
  assert.equal(unavailable.error.code, 'SETTINGS_UNAVAILABLE');

  const edited = [];
  ctx.get = (name) =>
    name === 'configEditor'
      ? {
          async edit(entry, change) {
            edited.push({ entry, next: change({ existing: true }) });
          },
        }
      : undefined;
  const saved = await operations.operate({
    action: 'save_settings',
    options: { settings: { preset: 'default' } },
  });
  assert.equal(saved.ok, true);
  assert.equal(saved.data.saved, true);
  assert.equal(saved.data.persistence, 'profile');
  assert.deepEqual(edited[0].next, { existing: true, preset: 'default' });
});

test('render either returns an artifact or a typed render error', async () => {
  const { ctx } = makeContext();
  const operations = apply(ctx, {});
  const result = await operations.operate({ action: 'render', ir: clone(RC) });
  if (result.ok) {
    assert.ok(result.data.format);
  } else {
    assert.ok(
      ['RENDER_UNAVAILABLE', 'RENDER_FAILED', 'RENDER_UNSUPPORTED'].includes(result.error.code),
    );
  }
});

test('Reader admits the bundled photo but refuses caller-selected Host roots', async () => {
  const { ctx, startCalls } = makeContext();
  const original = ctx.attachments.admitPromptContent;
  let admissions = 0;
  ctx.attachments.admitPromptContent = async (parts) => {
    admissions++;
    assert.equal(parts.length, 1);
    assert.equal(parts[0].name, 'reader-photo/input.png');
    assert.equal(Buffer.from(parts[0].data, 'base64').length, 261637);
    return original(parts);
  };
  const operations = apply(ctx, {});
  const agent = makeAgent();
  const options = { image_paths: ['reader-photo/input.png'] };
  const denied = await operations.operate(
    { action: 'reader', options: { ...options, sample_root: '/other/docs/evidence' } },
    { agent },
  );
  assert.equal(denied.error.code, 'INVALID_REQUEST');
  assert.equal(admissions, 0);
  assert.equal(startCalls.length, 0);
  const ok = await operations.operate({ action: 'reader', options }, { agent });
  assert.equal(ok.ok, true, ok.error?.message);
  assert.equal(admissions, 1);
  assert.equal(startCalls.length, 1);
});

test('reader accepts the Client simple selection shape', async () => {
  const { ctx, startCalls } = makeContext();
  const operations = apply(ctx, {});
  const result = await operations.operate(
    {
      action: 'reader',
      prompt: 'read',
      options: {
        config: { provider: 'p', model: 'vision', reasoning_effort: 'low' },
        maxImages: 2,
      },
    },
    { agent: makeAgent(), attachments: [IMAGE] },
  );
  assert.equal(result.ok, true, result.error?.message);
  assert.deepEqual(startCalls[0].agentOptions, {
    provider: 'p',
    model: 'vision',
    reasoningEffort: 'low',
  });
  assert.equal(result.data.job.route.reasoning_effort, 'low');
});

test('command result is a stable JSON envelope', async () => {
  const { ctx, registrations } = makeContext();
  apply(ctx, {});
  const cmd = command(registrations);
  const response = await invokeCommand(cmd, { action: 'examples' });
  const envelope = JSON.parse(response.text);
  assert.equal(envelope.ok, true);
  assert.equal(envelope.data.examples.length, 2);
  assert.equal(stringifyEnvelope(envelope), response.text);
});

test(
  'reader keeps the dispatched job route and config snapshot when settings change mid-job',
  { timeout: 5000 },
  async () => {
    const dispatches = [deferred(), deferred()];
    const gates = [];
    let spawnIndex = 0;
    const { ctx, startCalls } = makeContext({
      spawnResult: () => {
        const gate = deferred();
        gates.push(gate);
        dispatches[spawnIndex]?.resolve();
        spawnIndex += 1;
        return gate.promise;
      },
    });
    const { agent } = makeMutableAgent();
    const operations = apply(ctx, {});
    const completion = () => ({
      stopReason: 'completed',
      output: [{ type: 'text', text: JSON.stringify(MOCK_READER_RC) }],
    });

    // First job is dispatched and stays suspended at the child result.
    const first = operations.operate(
      { action: 'reader', prompt: 'first read' },
      { agent, attachments: [IMAGE] },
    );
    await dispatches[0].promise;
    assert.equal(startCalls.length, 1);
    // The first route equals the parent route, so the child inherits it and
    // must omit agentOptions instead of forcing a redundant override.
    assert.equal(startCalls[0].agentOptions, undefined);

    // While the first job is in flight, save changed plugin settings. The
    // dispatched job must keep its own config snapshot; the next job reads the
    // new explicit effort and dispatches it as an agentOptions override.
    ctx.fiber.entry.options.config = {
      readerMode: 'dsh_catalog',
      readerCatalogProvider: 'p',
      readerCatalogModel: 'vision',
      readerThinking: 'explicit',
      readerEffort: 'low',
    };
    gates[0].resolve(completion());
    const firstResult = await first;
    assert.equal(firstResult.ok, true, firstResult.error?.message);
    assert.deepEqual(
      {
        provider: firstResult.data.job.route.provider,
        model: firstResult.data.job.route.model,
        effort: firstResult.data.job.route.reasoning_effort,
      },
      { provider: 'p', model: 'vision', effort: 'high' },
    );
    assert.equal(firstResult.data.ir.provenance.reader.selection_source, 'main_session');
    const firstHash = firstResult.data.job.configHash;

    // A new job reads the changed config and Session effort.
    const second = operations.operate(
      { action: 'reader', prompt: 'second read' },
      { agent, attachments: [IMAGE] },
    );
    await dispatches[1].promise;
    assert.deepEqual(startCalls[1].agentOptions, {
      provider: 'p',
      model: 'vision',
      reasoningEffort: 'low',
    });
    gates[1].resolve(completion());
    const secondResult = await second;
    assert.equal(secondResult.ok, true, secondResult.error?.message);
    assert.equal(secondResult.data.job.route.reasoning_effort, 'low');
    assert.equal(secondResult.data.ir.provenance.reader.selection_source, 'dsh_catalog');
    assert.notEqual(secondResult.data.job.configHash, firstHash);
    assert.equal(startCalls.length, 2);
  },
);

test(
  'reader refuses to spawn when the main route changes while the catalog is loading',
  { timeout: 5000 },
  async () => {
    const catalogGate = deferred();
    const catalogRequested = deferred();
    const { ctx, startCalls } = makeContext();
    ctx.sessionController.modelCatalog = () => {
      catalogRequested.resolve();
      return catalogGate.promise;
    };
    const { agent, state } = makeMutableAgent();
    const operations = apply(ctx, {});

    const pending = operations.operate(
      { action: 'reader', prompt: 'read' },
      { agent, attachments: [IMAGE] },
    );
    await catalogRequested.promise;
    // The route was snapshotted before the catalog await; changing the main
    // effort now must prevent dispatch instead of silently using a new route.
    state.effort = 'low';
    catalogGate.resolve(clone(READER_CATALOG));

    const result = await pending;
    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'READER_ROUTE_CHANGED');
    assert.equal(startCalls.length, 0);
  },
);

test(
  'reader refuses to spawn when the main route changes during image admission',
  { timeout: 5000 },
  async () => {
    const admissionGate = deferred();
    const admissionRequested = deferred();
    const { ctx, startCalls } = makeContext();
    ctx.attachments.admitPromptContent = async (parts) => {
      admissionRequested.resolve(parts);
      await admissionGate.promise;
      return parts.map((part) => ({
        type: 'image',
        attachment: {
          attachmentId: 'encoded-1',
          mediaType: part.mediaType,
          bytes: 1,
          width: 1,
          height: 1,
        },
      }));
    };
    const { agent, state } = makeMutableAgent();
    const operations = apply(ctx, {});

    const pending = operations.operate(
      {
        action: 'reader',
        prompt: 'read',
        options: { images: [{ type: 'image', mediaType: 'image/png', data: 'AAAA' }] },
      },
      { agent },
    );
    await admissionRequested.promise;
    state.effort = 'low';
    admissionGate.resolve();

    const result = await pending;
    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'READER_ROUTE_CHANGED');
    assert.equal(startCalls.length, 0);
  },
);

test(
  'auto activation starts from gates, activates one Session and releases it',
  { timeout: 5000 },
  async () => {
    const config = { activation: 'auto' };
    const { ctx, registrations } = makeContext({ config });
    apply(ctx, config);
    const agent = makeAgent();
    const other = makeAgent({ id: 'session-2' });
    const cmd = command(registrations);

    // Initially only the lightweight gates are offered to the model.
    assert.equal(toolVisible(registrations, 'schematic_status', agent), true);
    assert.equal(toolVisible(registrations, 'schematic_activate', agent), true);
    assert.equal(toolVisible(registrations, 'schematic_deactivate', agent), false);
    assert.equal(toolVisible(registrations, 'schematic', agent), false);
    assert.equal(promptText(registrations, agent), '');

    // A tool set resolved before activation is stale; the call must be refused
    // even though the tool was visible when the step was assembled.
    const stale = await executeTool(registrations, 'schematic', { action: 'examples' }, { agent });
    assert.equal(stale.ok, false);
    assert.equal(stale.error.code, 'SCHEMATIC_INACTIVE');

    const activated = await executeTool(registrations, 'schematic_activate', {}, { agent });
    assert.equal(activated.ok, true);
    assert.equal(toolVisible(registrations, 'schematic', agent), true);
    assert.equal(toolVisible(registrations, 'schematic_deactivate', agent), true);
    assert.match(promptText(registrations, agent), /schematic/i);

    const status = await executeTool(registrations, 'schematic_status', {}, { agent });
    assert.equal(status.ok, true);
    assert.equal(status.data.active, true);

    // Another Session keeps its own activation state.
    assert.equal(toolVisible(registrations, 'schematic', other), false);
    const otherStatus = await executeTool(registrations, 'schematic_status', {}, { agent: other });
    assert.equal(otherStatus.data.active, false);
    const otherCall = await executeTool(
      registrations,
      'schematic',
      { action: 'examples' },
      { agent: other },
    );
    assert.equal(otherCall.error.code, 'SCHEMATIC_INACTIVE');

    // Deactivation releases the gate through the shared operation layer.
    const closed = envelope(await invokeCommand(cmd, { action: 'deactivate' }, { agent }));
    assert.equal(closed.ok, true);
    assert.equal(closed.data.active, false);
    assert.equal(toolVisible(registrations, 'schematic', agent), false);
    const closedStatus = await executeTool(registrations, 'schematic_status', {}, { agent });
    assert.equal(closedStatus.data.active, false);

    // Agent disposal releases activation without an explicit deactivate.
    await executeTool(registrations, 'schematic_activate', {}, { agent });
    const disposal = registrations.events.find((entry) => entry.name === 'agent/disposed');
    assert.ok(disposal, 'agent/disposed cleanup registered');
    disposal.handler({ agent });
    assert.equal(toolVisible(registrations, 'schematic', agent), false);
  },
);

test(
  'explicit mode hides the model activation gate and enables through the command',
  { timeout: 5000 },
  async () => {
    const config = { activation: 'explicit' };
    const { ctx, registrations } = makeContext({ config });
    apply(ctx, config);
    const agent = makeAgent();

    assert.equal(toolVisible(registrations, 'schematic_status', agent), true);
    assert.equal(toolVisible(registrations, 'schematic_activate', agent), false);
    assert.equal(toolVisible(registrations, 'schematic', agent), false);
    assert.equal(promptText(registrations, agent), '');

    // Model-initiated activation is unavailable; the hidden gate cannot be
    // called by a stale tool set either.
    const direct = await executeTool(registrations, 'schematic_activate', {}, { agent });
    assert.equal(direct.ok, false);
    assert.equal(direct.error.code, 'SCHEMATIC_ACTIVATION_UNAVAILABLE');

    const activated = envelope(
      await invokeCommand(command(registrations), { action: 'activate' }, { agent }),
    );
    assert.equal(activated.ok, true);
    assert.equal(toolVisible(registrations, 'schematic', agent), true);
    assert.match(promptText(registrations, agent), /schematic/i);
    const status = await executeTool(registrations, 'schematic_status', {}, { agent });
    assert.equal(status.data.active, true);
  },
);

test(
  'always mode exposes the workbench without activation and keeps it active',
  { timeout: 5000 },
  async () => {
    const config = { activation: 'always' };
    const { ctx, registrations } = makeContext({ config });
    const operations = apply(ctx, config);
    const agent = makeAgent();

    assert.equal(toolVisible(registrations, 'schematic', agent), true);
    assert.match(promptText(registrations, agent), /schematic/i);
    assert.equal(toolVisible(registrations, 'schematic_activate', agent), false);

    const work = await executeTool(registrations, 'schematic', { action: 'examples' }, { agent });
    assert.equal(work.ok, true);

    const direct = await executeTool(registrations, 'schematic_activate', {}, { agent });
    assert.equal(direct.ok, false);
    assert.equal(direct.error.code, 'SCHEMATIC_ACTIVATION_UNAVAILABLE');

    // Deactivation must not pretend the always-on workbench is closed.
    const deactivated = await operations.operate({ action: 'deactivate' }, { agent });
    assert.equal(deactivated.ok, true);
    assert.equal(deactivated.data.active, true);
    assert.equal(toolVisible(registrations, 'schematic', agent), true);
    assert.match(promptText(registrations, agent), /schematic/i);
    const status = await executeTool(registrations, 'schematic_status', {}, { agent });
    assert.equal(status.data.active, true);
  },
);

test(
  'off and disabled configuration hide model tools and refuse work commands',
  { timeout: 5000 },
  async () => {
    for (const config of [{ activation: 'off' }, { enabled: false }]) {
      const label = JSON.stringify(config);
      const { ctx, registrations } = makeContext({ config });
      apply(ctx, config);
      const agent = makeAgent();
      const cmd = command(registrations);

      for (const name of [
        'schematic_status',
        'schematic_activate',
        'schematic_deactivate',
        'schematic',
      ]) {
        assert.equal(toolVisible(registrations, name, agent), false, `${name} hidden for ${label}`);
      }
      assert.equal(promptText(registrations, agent), '', label);

      const refused = envelope(
        await invokeCommand(cmd, { action: 'validate', ir: clone(RC) }, { agent }),
      );
      assert.equal(refused.ok, false, label);
      assert.equal(refused.error.code, 'SCHEMATIC_DISABLED', label);

      const reader = envelope(
        await invokeCommand(cmd, { action: 'reader', prompt: 'read' }, { agent }),
      );
      assert.equal(reader.ok, false, label);
      assert.equal(reader.error.code, 'SCHEMATIC_DISABLED', label);

      const stale = await executeTool(
        registrations,
        'schematic',
        { action: 'validate', ir: clone(RC) },
        { agent },
      );
      assert.equal(stale.ok, false, label);
      assert.equal(stale.error.code, 'SCHEMATIC_DISABLED', label);

      // Management entries stay reachable while the workbench is disabled.
      const status = envelope(await invokeCommand(cmd, { action: 'status' }, { agent }));
      assert.equal(status.ok, true, label);
      const settings = envelope(await invokeCommand(cmd, { action: 'settings' }, { agent }));
      assert.equal(settings.ok, true, label);
      const saved = envelope(
        await invokeCommand(
          cmd,
          { action: 'save_settings', options: { settings: { preset: 'default' } } },
          { agent },
        ),
      );
      assert.equal(saved.error?.code, 'SETTINGS_UNAVAILABLE', label);
      const deactivated = envelope(await invokeCommand(cmd, { action: 'deactivate' }, { agent }));
      assert.equal(deactivated.ok, true, label);
      assert.equal(deactivated.data.active, false, label);
    }
  },
);

test(
  'switching the same instance to off refuses a captured heavy tool',
  { timeout: 5000 },
  async () => {
    const config = { activation: 'auto' };
    const { ctx, registrations } = makeContext({ config });
    apply(ctx, config);
    const agent = makeAgent();
    await executeTool(registrations, 'schematic_activate', {}, { agent });

    // Capture the heavy tool entry while it is visible, as a model step would.
    const heavy = tool(registrations, 'schematic');
    assert.equal(toolVisible(registrations, 'schematic', agent), true);

    ctx.fiber.entry.options.config = { activation: 'off' };

    assert.equal(toolVisible(registrations, 'schematic', agent), false);
    assert.equal(toolVisible(registrations, 'schematic_status', agent), false);
    const stale = await heavy.definition.execute(
      { action: 'examples' },
      { agent, signal: new AbortController().signal },
    );
    assert.equal(stale.ok, false);
    assert.equal(stale.error.code, 'SCHEMATIC_DISABLED');
    const refused = envelope(
      await invokeCommand(command(registrations), { action: 'validate', ir: clone(RC) }, { agent }),
    );
    assert.equal(refused.ok, false);
    assert.equal(refused.error.code, 'SCHEMATIC_DISABLED');
  },
);
