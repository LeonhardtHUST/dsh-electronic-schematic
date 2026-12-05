import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import { apply } from '../../src/host/plugin.js';
import { clearCatalogCache } from '../../src/host/catalog.js';
import { readSpec } from '../../src/core/data.js';

const RC = JSON.parse(readSpec('examples/rc-verified.ir.json'));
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
const ENCODED_IMAGE = { type: 'image', mediaType: 'image/png', data: 'AAAA' };

// Hand-written mock catalog; no Host or provider service is contacted.
const CATALOG = {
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

// Optional roles are off unless the Host config enables them.
const ROLES_ENABLED = { subagentsEnabled: true };
// An explicit Host routing patch that enables subagents but disables one role.
const AUDITOR_DISABLED = {
  reader: {
    subagents: { enabled: true, roles: { topology_auditor: { enabled: false } } },
  },
};
// Enables subagents and pins the Reader model to an explicit catalog route.
const EXPLICIT_VISION_ROUTE = {
  subagentsEnabled: true,
  readerMode: 'dsh_catalog',
  readerCatalogProvider: 'p',
  readerCatalogModel: 'vision',
};

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function deferred() {
  const { promise, resolve, reject } = Promise.withResolvers();
  return { promise, resolve, reject };
}

function makeAgent({
  id = 'session-1',
  provider = 'p',
  model = 'vision',
  effort = 'high',
  events = [],
} = {}) {
  const state = { provider, model, effort, events: [...events] };
  const agent = {
    id,
    model: {
      current: () => ({
        provider: state.provider,
        model: state.model,
        ...(state.effort ? { reasoningEffort: state.effort } : {}),
      }),
    },
    session: { snapshotEvents: () => state.events },
  };
  return { agent, state };
}

function makeContext({ config = {} } = {}) {
  const startCalls = [];
  const services = {};
  const ctx = {
    logger: { warn() {} },
    fiber: { entry: { id: 'schematic', options: { config } } },
    effect(fn) {
      return fn();
    },
    on() {
      return () => {};
    },
    get(name) {
      return services[name] ?? ctx[name];
    },
    commands: { register: () => () => {} },
    tools: { register: () => () => {} },
    systemPrompt: { section: () => () => {} },
  };
  services.sessionController = {
    async modelCatalog() {
      return clone(CATALOG);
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
      return {
        childId: 'child-1',
        name: 'role',
        result: Promise.resolve({
          stopReason: 'completed',
          output: [{ type: 'text', text: '{"findings":[]}' }],
        }),
        dispose: async () => {},
      };
    },
  };
  ctx.sessionController = services.sessionController;
  ctx.llm = services.llm;
  ctx.subagents = services.subagents;
  ctx.attachments = {
    imageLimits: { maxImagesPerMessage: 4 },
    async admitPromptContent(parts) {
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
    },
  };
  return { ctx, startCalls };
}

function runRole(operations, role, env, extra = {}) {
  return operations.operate(
    { action: 'role', role, ir: clone(RC), ...extra },
    { signal: new AbortController().signal, ...env },
  );
}

beforeEach(() => clearCatalogCache());

test('roles cannot turn caller-supplied references into admitted images', async () => {
  const { ctx, startCalls } = makeContext({ config: ROLES_ENABLED });
  const operations = apply(ctx, ROLES_ENABLED);
  const { agent } = makeAgent();
  let admissionCalls = 0;
  ctx.attachments.admitPromptContent = async () => {
    admissionCalls++;
    throw new Error('must not admit any member of a mixed request');
  };
  for (const [role, images] of [
    ['crossing_verifier', [IMAGE]],
    ['crossing_verifier', [ENCODED_IMAGE, IMAGE.attachment]],
    ['topology_auditor', IMAGE.attachment],
  ]) {
    const result = await runRole(
      operations,
      role,
      { agent, attachments: role === 'crossing_verifier' ? [IMAGE] : [] },
      { options: { images } },
    );
    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'INVALID_REQUEST');
  }
  assert.equal(admissionCalls, 0);
  assert.equal(startCalls.length, 0);
});

test(
  'optional roles are disabled by default and never reach the spawn backend',
  { timeout: 5000 },
  async () => {
    const { ctx, startCalls } = makeContext();
    const operations = apply(ctx, {});
    const { agent } = makeAgent();

    const result = await runRole(operations, 'topology_auditor', { agent });
    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'ROLE_DISABLED');
    assert.equal(startCalls.length, 0);
  },
);

test(
  'a role reads its IR from options without tripping the review gate',
  { timeout: 5000 },
  async () => {
    const { ctx, startCalls } = makeContext({ config: ROLES_ENABLED });
    const operations = apply(ctx, ROLES_ENABLED);
    const { agent } = makeAgent();
    // The clean fixture carries no human-review fields, so the centralized gate
    // must let the role read it from options just as it would from the top level.
    const result = await operations.operate(
      { action: 'role', role: 'topology_auditor', options: { ir: clone(RC), goal: 'review' } },
      { agent },
    );
    assert.equal(result.ok, true, result.error?.message);
    assert.equal(startCalls.length, 1);
  },
);

test(
  'role options cannot change subagent permissions and other reader options still work',
  { timeout: 5000 },
  async () => {
    const { ctx, startCalls } = makeContext({ config: ROLES_ENABLED });
    const operations = apply(ctx, ROLES_ENABLED);
    const { agent } = makeAgent();

    for (const subagents of [{ enabled: false }, {}, null, false, []]) {
      const config = { subagents };
      const result = await runRole(
        operations,
        'topology_auditor',
        { agent },
        { options: { config } },
      );
      assert.equal(result.ok, false, JSON.stringify(config));
      assert.equal(result.error.code, 'INVALID_REQUEST', JSON.stringify(config));
    }
    assert.equal(startCalls.length, 0);

    // A plain reader-model selection is not a permission override and still runs.
    const allowed = await runRole(
      operations,
      'topology_auditor',
      { agent },
      { options: { config: { provider: 'p', model: 'vision', reasoning_effort: 'high' } } },
    );
    assert.equal(allowed.ok, true, allowed.error?.message);
    assert.equal(allowed.data.provisional, true);
    assert.equal(startCalls.length, 1);
  },
);

test(
  'role refuses to dispatch when the parent route changes during catalog loading',
  { timeout: 5000 },
  async () => {
    const { ctx, startCalls } = makeContext({ config: ROLES_ENABLED });
    const operations = apply(ctx, ROLES_ENABLED);
    const { agent, state } = makeAgent();
    const catalogGate = deferred();
    const catalogRequested = deferred();
    ctx.sessionController.modelCatalog = () => {
      catalogRequested.resolve();
      return catalogGate.promise;
    };

    const pending = runRole(operations, 'topology_auditor', { agent });
    await catalogRequested.promise;
    state.effort = 'low';
    catalogGate.resolve(clone(CATALOG));

    const result = await pending;
    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'ROLE_ROUTE_CHANGED');
    assert.equal(startCalls.length, 0);
  },
);

test(
  'role refuses to dispatch when the parent route changes during image admission',
  { timeout: 5000 },
  async () => {
    const { ctx, startCalls } = makeContext({ config: ROLES_ENABLED });
    const operations = apply(ctx, ROLES_ENABLED);
    const { agent, state } = makeAgent();
    const admissionGate = deferred();
    const admissionRequested = deferred();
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

    const pending = runRole(
      operations,
      'crossing_verifier',
      { agent },
      { options: { images: [ENCODED_IMAGE] } },
    );
    await admissionRequested.promise;
    state.effort = 'low';
    admissionGate.resolve();

    const result = await pending;
    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'ROLE_ROUTE_CHANGED');
    assert.equal(startCalls.length, 0);
  },
);

test(
  'role refuses to dispatch when the Session allowlist tightens during image admission',
  { timeout: 5000 },
  async () => {
    const { ctx, startCalls } = makeContext({ config: EXPLICIT_VISION_ROUTE });
    const operations = apply(ctx, EXPLICIT_VISION_ROUTE);
    const { agent, state } = makeAgent({
      model: 'm',
      events: [
        {
          type: 'subagent/model-selection-policy',
          data: { allowedModels: [{ provider: 'p', model: 'vision' }] },
        },
      ],
    });
    const admissionGate = deferred();
    const admissionRequested = deferred();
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

    const pending = runRole(
      operations,
      'crossing_verifier',
      { agent },
      { options: { images: [ENCODED_IMAGE] } },
    );
    await admissionRequested.promise;
    // The Session withdraws the explicit route while the attachment service is pending.
    state.events = [{ type: 'subagent/model-selection-policy', data: { allowedModels: [] } }];
    admissionGate.resolve();

    const result = await pending;
    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'POLICY_DENIED');
    assert.equal(startCalls.length, 0);
  },
);

test(
  'role refuses to dispatch when the workbench is switched off during image admission',
  { timeout: 5000 },
  async () => {
    const { ctx, startCalls } = makeContext({ config: ROLES_ENABLED });
    const operations = apply(ctx, ROLES_ENABLED);
    const { agent } = makeAgent();
    const admissionGate = deferred();
    const admissionRequested = deferred();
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

    const pending = runRole(
      operations,
      'crossing_verifier',
      { agent },
      { options: { images: [ENCODED_IMAGE] } },
    );
    await admissionRequested.promise;
    ctx.fiber.entry.options.config = { activation: 'off', ...ROLES_ENABLED };
    admissionGate.resolve();

    const result = await pending;
    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'SCHEMATIC_DISABLED');
    assert.equal(startCalls.length, 0);
  },
);

test(
  'role refuses to dispatch when subagents are switched off during image admission',
  { timeout: 5000 },
  async () => {
    const { ctx, startCalls } = makeContext({ config: ROLES_ENABLED });
    const operations = apply(ctx, ROLES_ENABLED);
    const { agent } = makeAgent();
    const admissionGate = deferred();
    const admissionRequested = deferred();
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

    const pending = runRole(
      operations,
      'crossing_verifier',
      { agent },
      { options: { images: [ENCODED_IMAGE] } },
    );
    await admissionRequested.promise;
    ctx.fiber.entry.options.config = { subagentsEnabled: false };
    admissionGate.resolve();

    const result = await pending;
    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'ROLE_DISABLED');
    assert.equal(startCalls.length, 0);
  },
);

test('an off workbench refuses role execution as disabled', { timeout: 5000 }, async () => {
  const { ctx, startCalls } = makeContext({
    config: { activation: 'off', ...ROLES_ENABLED },
  });
  const operations = apply(ctx, { activation: 'off', ...ROLES_ENABLED });
  const { agent } = makeAgent();

  const result = await runRole(operations, 'topology_auditor', { agent });
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'SCHEMATIC_DISABLED');
  assert.equal(startCalls.length, 0);
});

test(
  'a disabled role is refused without touching the spawn backend',
  { timeout: 5000 },
  async () => {
    const { ctx, startCalls } = makeContext({ config: AUDITOR_DISABLED });
    const operations = apply(ctx, AUDITOR_DISABLED);
    const { agent } = makeAgent();

    const disabled = await runRole(operations, 'topology_auditor', { agent });
    assert.equal(disabled.ok, false);
    assert.equal(disabled.error.code, 'ROLE_DISABLED');
    assert.equal(startCalls.length, 0);

    // The same subagent matrix can still run an enabled role.
    const enabled = await runRole(operations, 'crossing_verifier', {
      agent,
      attachments: [IMAGE],
    });
    assert.equal(enabled.ok, true, enabled.error?.message);
    assert.equal(startCalls.length, 1);
  },
);

test(
  'an enabled role returns a provisional proposal and never merges',
  { timeout: 5000 },
  async () => {
    const { ctx, startCalls } = makeContext({ config: ROLES_ENABLED });
    const operations = apply(ctx, ROLES_ENABLED);
    const { agent } = makeAgent();

    const result = await runRole(operations, 'topology_auditor', { agent });
    assert.equal(result.ok, true, result.error?.message);
    assert.equal(result.data.role, 'topology_auditor');
    assert.deepEqual(result.data.proposal, { findings: [] });
    assert.equal(result.data.format, 'json');
    assert.equal(result.data.provisional, true);
    assert.equal(result.data.notMerged, true);
    assert.ok(result.data.warnings.some((warning) => /proposal only/.test(warning)));
    assert.equal(result.data.job.route.provider, 'p');
    assert.equal(result.data.job.route.model, 'vision');
    assert.equal(result.data.job.route.authorization, 'parent_route');
    assert.equal(startCalls.length, 1);
    assert.equal(startCalls[0].label, 'schematic-topology_auditor');
    assert.equal(startCalls[0].agentOptions, undefined);
  },
);
