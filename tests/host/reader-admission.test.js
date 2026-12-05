import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import { collectImages } from '../../src/host/reader.js';
import { createOperations } from '../../src/host/operations.js';
import { clearCatalogCache } from '../../src/host/catalog.js';

const DURABLE_IMAGE = {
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

// Normal boundary fixture: Host byte validation of the payload is out of scope.
const encoded = (data = 'AAAA') => ({ type: 'image', mediaType: 'image/png', data });

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function deferred() {
  const { promise, resolve, reject } = Promise.withResolvers();
  return { promise, resolve, reject };
}

function admitAll(parts) {
  return parts.map((part, index) => ({
    type: 'image',
    attachment: {
      attachmentId: `admitted-${index + 1}`,
      mediaType: part.mediaType,
      bytes: 1,
      width: 1,
      height: 1,
    },
  }));
}

/** Minimal collectImages context; records every admission call. */
function admissionContext({ limit = 4, admit = admitAll } = {}) {
  const calls = [];
  const ctx = {
    attachments: {
      imageLimits: { maxImagesPerMessage: limit },
      async admitPromptContent(parts) {
        calls.push(parts);
        return admit(parts);
      },
    },
  };
  return { ctx, calls };
}

function makeAgent({ provider = 'p', model = 'vision', effort = 'high', events = [] } = {}) {
  const state = { provider, model, effort, events: [...events] };
  const agent = {
    id: 'session-1',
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

// A normalized explicit-reader config: the Reader route differs from the parent.
const EXPLICIT_VISION_ROUTE = {
  reader: {
    reader_model: {
      mode: 'dsh_catalog',
      catalog_route: { provider: 'p', model: 'vision' },
    },
  },
};

/** createOperations runtime with only the services a Reader job uses. */
function makeReaderHarness({ config = {} } = {}) {
  const state = { config };
  const admissionCalls = [];
  const startCalls = [];
  const ctx = {
    logger: { warn() {} },
    subagents: {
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
          name: 'reader',
          result: Promise.resolve({
            stopReason: 'completed',
            output: [{ type: 'text', text: '{"findings":[]}' }],
          }),
          dispose: async () => {},
        };
      },
    },
    sessionController: {
      async modelCatalog() {
        return clone(CATALOG);
      },
    },
    llm: {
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
    },
    attachments: {
      imageLimits: { maxImagesPerMessage: 4 },
      async admitPromptContent(parts) {
        admissionCalls.push(parts);
        return admitAll(parts);
      },
    },
  };
  const operations = createOperations({ ctx, readConfig: () => state.config, active: new Set() });
  return { operations, ctx, state, admissionCalls, startCalls };
}

function readerRequest(extra = {}) {
  return { action: 'reader', prompt: 'read this schematic', ...extra };
}

beforeEach(() => clearCatalogCache());

test('Reader prompt separates line marks, continuation references and net-label evidence', async () => {
  const { operations, startCalls } = makeReaderHarness();
  const { agent } = makeAgent();
  const result = await operations.operate(readerRequest(), { agent, attachments: [DURABLE_IMAGE] });
  assert.equal(startCalls.length, 1, result.error?.message);
  const [{ prompt }] = startCalls;
  assert.equal(prompt[0].type, 'text');
  assert.match(prompt[0].text, /S01415-like access mark.*not electrical junction evidence/u);
  assert.match(
    prompt[0].text,
    /geometry "other" and resolution "ambiguous" with a linked uncertainty/u,
  );
  assert.match(prompt[0].text, /preserve each conductor/u);
  assert.match(
    prompt[0].text,
    /physical bundle or a graphical overlap of distinct connecting lines/u,
  );
  assert.match(prompt[0].text, /S01414-like directed connection.*actual electrical connection/u);
  assert.match(
    prompt[0].text,
    /slant points toward the connection point, not the direction of current or signal flow/u,
  );
  assert.match(
    prompt[0].text,
    /hollow terminal ring \(S00017-like\).*filled junction dot \(S00016-like\)/u,
  );
  assert.match(prompt[0].text, /a filled disk may mark a single labelled component endpoint/u);
  assert.match(
    prompt[0].text,
    /require local wire geometry before recording a junction at a crossing/u,
  );
  assert.match(prompt[0].text, /role of the mark is unclear at a known crossing.*dot "unknown"/u);
  assert.match(prompt[0].text, /do not invent a crossing at an isolated endpoint/u);
  assert.match(prompt[0].text, /do not record dot "absent": record dot "unknown"/u);
  assert.match(prompt[0].text, /S00021-like offset double T.*two separate T observations/u);
  assert.match(prompt[0].text, /other contact.*preserve its uncertainty/u);
  assert.match(prompt[0].text, /background grid points.*not junction dots/u);
  assert.match(
    prompt[0].text,
    /same pair of traces at the same location.*linked uncertainty on one crossing/u,
  );
  assert.match(
    prompt[0].text,
    /Use "unknown" for disputed dot or bridge.*omit disputed geometry or endpoint contact/u,
  );
  assert.match(
    prompt[0].text,
    /independent local evidence.*keep the supported decision.*use "ambiguous"/u,
  );
  assert.match(prompt[0].text, /Do not split conflicting readings of one site into multiple IDs/u);
  assert.match(prompt[0].text, /only when both sites are locatable.*never invent coordinates/u);
  assert.match(
    prompt[0].text,
    /S01467 at an output.*not a wire junction or an additional terminal/u,
  );
  assert.match(prompt[0].text, /extend through it; do not infer a break or a junction dot/u);
  assert.match(
    prompt[0].text,
    /rectangular logic.*defaults to left inputs and right outputs.*explicit cues can support reversed signal flow/u,
  );
  assert.match(
    prompt[0].text,
    /ellipsis.*not individually observed pins.*do not invent a pin count/u,
  );
  assert.match(prompt[0].text, /distributed logic connection \(dot-AND\/dot-OR\)/u);
  assert.match(prompt[0].text, /record the function mark and the adjacent diamond separately/u);
  assert.match(
    prompt[0].text,
    /Do not invent an extra gate or infer a conductive tie from either mark alone/u,
  );
  assert.match(prompt[0].text, /Preserve explicit conductor ties and any uncertainty separately/u);
  assert.match(prompt[0].text, /reciprocal endpoint references; the gap alone does not establish/u);
  assert.match(
    prompt[0].text,
    /S01318-like optical link.*S01863-like wireless association.*not conductive nets/u,
  );
  assert.match(prompt[0].text, /continuous line carrying a wireless qualifier.*do not merge/u);
  assert.match(prompt[0].text, /S00144.*S00147.*mechanical linkage.*not electrically connect/u);
  assert.match(prompt[0].text, /ambiguous link kind.*keep the electrical connection unresolved/u);
  assert.match(prompt[0].text, /repeated or separated symbol fragments.*one physical device/u);
  assert.match(
    prompt[0].text,
    /reference designator alone.*not a net label.*not evidence of a shared terminal/u,
  );
  assert.match(prompt[0].text, /explicitly depicted internal links.*do not invent hidden ones/u);
  assert.match(prompt[0].text, /a terminal identifier can appear in a break in the drawn lead/u);
  assert.match(prompt[0].text, /Do not infer a disconnection from that break alone/u);
  assert.match(
    prompt[0].text,
    /one drawn terminal can represent multiple physical pins.*explicit supporting pin mapping/u,
  );
  assert.match(prompt[0].text, /technical data.*separate from net labels/u);
  assert.match(prompt[0].text, /independently supported as a net label in the same scope/u);
  assert.match(
    prompt[0].text,
    /general earth \(S00200\).*protective earth \(S00202\).*functional earth \(S01408\)/u,
  );
  assert.match(prompt[0].text, /Do not merge PE, FE, chassis or signal returns/u);
  assert.match(
    prompt[0].text,
    /Do not set spice_ground from an earthing glyph or a GND label alone; require an explicit simulator reference designation/u,
  );
  assert.deepEqual(prompt[1], DURABLE_IMAGE);
});

test(
  'collectImages enforces the combined image budget before admitting encoded parts',
  { timeout: 5000 },
  async () => {
    // One durable attachment plus one encoded part against a request limit of 1.
    const tight = admissionContext({ limit: 4 });
    await assert.rejects(
      collectImages(tight.ctx, [DURABLE_IMAGE], { images: [encoded('AAAA')] }, 1),
      (error) => error.code === 'INVALID_REQUEST',
    );
    assert.equal(tight.calls.length, 0, 'no admission call after an over-budget request');

    // A request can tighten the Host quota but never raise it.
    const hostCap = admissionContext({ limit: 2 });
    await assert.rejects(
      collectImages(
        hostCap.ctx,
        [DURABLE_IMAGE],
        { images: [encoded('AAAA'), encoded('BBBB')] },
        5,
      ),
      (error) => error.code === 'INVALID_REQUEST',
    );
    assert.equal(hostCap.calls.length, 0);

    // The exact host limit passes and only the encoded parts are admitted.
    const boundary = admissionContext({ limit: 4 });
    const refs = await collectImages(boundary.ctx, [DURABLE_IMAGE], { images: [encoded()] }, 2);
    assert.deepEqual(
      refs.map((ref) => ref.attachment.attachmentId),
      ['img-1', 'admitted-1'],
    );
    assert.equal(boundary.calls.length, 1);
    assert.equal(boundary.calls[0].length, 1);
    assert.equal(boundary.calls[0][0].data, 'AAAA');
  },
);

test('Reader options reject durable image IDs and mixed or malformed batches without admission or Spawn', async () => {
  const { operations, admissionCalls, startCalls } = makeReaderHarness();
  const { agent } = makeAgent();
  const foreign = { ...DURABLE_IMAGE.attachment, attachmentId: 'other-session-image' };
  const cases = [
    [foreign],
    [{ type: 'image', attachment: foreign }],
    [encoded(), { type: 'image', attachment: foreign }],
    [{ ...encoded(), attachmentId: foreign.attachmentId }],
    [DURABLE_IMAGE], // Even the same ID as a command upload is not allowed in options.
    [null],
    [{ ...encoded(), mediaType: 'image/svg+xml' }],
    [encoded('')],
    [Object.assign(encoded(), { name: 42 })],
    foreign,
    null,
  ];
  for (const images of cases) {
    const result = await operations.operate(readerRequest({ options: { images } }), {
      agent,
      attachments: [DURABLE_IMAGE],
    });
    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'INVALID_REQUEST');
    assert.ok(!JSON.stringify(result).includes(foreign.attachmentId));
  }
  assert.equal(admissionCalls.length, 0);
  assert.equal(startCalls.length, 0);
});

test('collectImages will not forward non-image command attachments or raw refs', async () => {
  const { ctx, calls } = admissionContext();
  for (const item of [
    { type: 'file', attachment: { attachmentId: 'file', bytes: 8, name: 'notes.txt' } },
    DURABLE_IMAGE.attachment,
  ]) {
    await assert.rejects(collectImages(ctx, [item], { images: [encoded()] }, 4), {
      code: 'INVALID_REQUEST',
    });
  }
  assert.equal(calls.length, 0);
});

test('a Reader request cannot raise the configured plugin image cap', async () => {
  const { operations, admissionCalls, startCalls } = makeReaderHarness({
    config: { maxImages: 1 },
  });
  const { agent } = makeAgent();
  const result = await operations.operate(
    readerRequest({ options: { maxImages: 4, images: [encoded(), encoded()] } }),
    { agent },
  );
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'INVALID_REQUEST');
  assert.match(result.error.message, /at most 1 image/);
  assert.equal(admissionCalls.length, 0);
  assert.equal(startCalls.length, 0);
});

test(
  'admission responses must be complete and contain only valid image parts',
  { timeout: 5000 },
  async () => {
    const twoEncoded = [encoded('AAAA'), encoded('BBBB')];
    const cases = [
      ['shorter response', (parts) => admitAll(parts).slice(0, 1)],
      ['longer response', (parts) => [...admitAll(parts), ...admitAll(parts).slice(0, 1)]],
      ['non-array response', () => null],
      ['text part', (parts) => [admitAll(parts)[0], { type: 'text', text: 'not an image' }]],
      ['missing attachment', (parts) => [admitAll(parts)[0], { type: 'image', attachment: {} }]],
      [
        'unsupported media type',
        (parts) => [
          admitAll(parts)[0],
          { type: 'image', attachment: { attachmentId: 'x', mediaType: 'text/plain' } },
        ],
      ],
      [
        'service failure',
        () => {
          throw new Error('attachment service unavailable');
        },
      ],
    ];
    for (const [label, admit] of cases) {
      const { ctx } = admissionContext({ limit: 4, admit });
      await assert.rejects(
        collectImages(ctx, [], { images: twoEncoded }, 4),
        (error) => error.code === 'INVALID_REQUEST',
        label,
      );
    }

    const valid = admissionContext({ limit: 4 });
    const refs = await collectImages(valid.ctx, [], { images: twoEncoded }, 4);
    assert.deepEqual(
      refs.map((ref) => ref.attachment.attachmentId),
      ['admitted-1', 'admitted-2'],
    );
    assert.ok(refs.every((ref) => ref.type === 'image'));
  },
);

test('a Reader request still requires a vision-capable route', async () => {
  const { operations, admissionCalls, startCalls } = makeReaderHarness();
  const { agent } = makeAgent({ model: 'm', effort: null });
  const result = await operations.operate(
    readerRequest({
      options: { config: { reader_model: { require_image_modality: false } }, images: [encoded()] },
    }),
    { agent },
  );
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'ROUTE_ERROR');
  assert.match(result.error.message, /does not advertise image input/);
  assert.equal(admissionCalls.length, 0);
  assert.equal(startCalls.length, 0);
});

test(
  'explicit reader route without Session authorization never reaches admission or spawn',
  { timeout: 5000 },
  async () => {
    const { operations, admissionCalls, startCalls } = makeReaderHarness({
      config: EXPLICIT_VISION_ROUTE,
    });
    const { agent } = makeAgent({ model: 'm' });

    const result = await operations.operate(readerRequest({ options: { images: [encoded()] } }), {
      agent,
    });
    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'POLICY_DENIED');
    assert.equal(admissionCalls.length, 0);
    assert.equal(startCalls.length, 0);
  },
);

test(
  'reader does not spawn when the Session withdraws authorization during admission',
  { timeout: 5000 },
  async () => {
    const { operations, ctx, admissionCalls, startCalls } = makeReaderHarness({
      config: EXPLICIT_VISION_ROUTE,
    });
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
      admissionCalls.push(parts);
      admissionRequested.resolve(parts);
      await admissionGate.promise;
      return admitAll(parts);
    };

    const pending = operations.operate(readerRequest({ options: { images: [encoded()] } }), {
      agent,
    });
    await admissionRequested.promise;
    assert.equal(admissionCalls.length, 1);
    // The allowlist entry is withdrawn while the attachment service is pending.
    state.events = [{ type: 'subagent/model-selection-policy', data: { allowedModels: [] } }];
    admissionGate.resolve();

    const result = await pending;
    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'POLICY_DENIED');
    assert.equal(startCalls.length, 0);
  },
);

test(
  'reader does not spawn when the workbench is disabled during admission',
  { timeout: 5000 },
  async () => {
    const { operations, ctx, state, admissionCalls, startCalls } = makeReaderHarness();
    const { agent } = makeAgent();
    const admissionGate = deferred();
    const admissionRequested = deferred();
    ctx.attachments.admitPromptContent = async (parts) => {
      admissionCalls.push(parts);
      admissionRequested.resolve(parts);
      await admissionGate.promise;
      return admitAll(parts);
    };

    const pending = operations.operate(readerRequest({ options: { images: [encoded()] } }), {
      agent,
    });
    await admissionRequested.promise;
    assert.equal(admissionCalls.length, 1);
    state.config = { activation: 'off' };
    admissionGate.resolve();

    const result = await pending;
    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'SCHEMATIC_DISABLED');
    assert.equal(startCalls.length, 0);
  },
);
