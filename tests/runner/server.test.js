import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import test from './unix-test.mjs';
import {
  ARTIFACT_LIMIT_BYTES,
  MAX_LINE_BYTES,
  RunnerError,
  SOURCE_LIMIT_BYTES,
  renderReceiptFacts,
  sha256Hex,
  signHmac,
  simulationReceiptFacts,
} from '../../src/runner/protocol.js';
import {
  NETLIST,
  RENDER_SOURCE,
  SECRET,
  connectClient,
  expectWireError,
  renderArtifact,
  renderGrant,
  simulationSignals,
  simulateGrant,
  startTestServer,
} from './harness.mjs';

const defaultExecutor = async ({ op }) =>
  op === 'render'
    ? { format: 'svg', artifact: renderArtifact(), version: 'fake-backend-1' }
    : { version: 'ngspice-42', signals: simulationSignals() };

async function fixture(t, { executor = defaultExecutor, now } = {}) {
  const { socketPath } = await startTestServer(t, { executor, now });
  const client = await connectClient(socketPath);
  t.after(() => client.destroy());
  return client;
}

function renderRequest({
  id = 'render-1',
  source = RENDER_SOURCE,
  backend,
  timeoutMs = 5000,
  grant,
} = {}) {
  return {
    id,
    op: 'render',
    backend: backend ?? 'circuitikz',
    source,
    timeout_ms: timeoutMs,
    ...(grant === undefined ? {} : { grant }),
  };
}

function simulateRequest({ id = 'simulate-1', netlist = NETLIST, timeoutMs = 5000, grant } = {}) {
  return {
    id,
    op: 'simulate',
    analysis: 'op',
    netlist,
    timeout_ms: timeoutMs,
    ...(grant === undefined ? {} : { grant }),
  };
}

test('ping reports the agreed protocol version without a grant', async (t) => {
  const client = await fixture(t);
  client.send({ id: 'ping-1', op: 'ping' });
  const response = await client.next();
  assert.deepEqual(response, {
    id: 'ping-1',
    ok: true,
    protocol: 'dsh-schematic-runner/1',
    version: '0.1.0',
  });
});

test('a valid render grant executes once and returns a signed receipt', async (t) => {
  const client = await fixture(t);
  const grant = renderGrant({ expiresAt: Date.now() + 60_000, nonce: 'render-ok' });
  client.send(renderRequest({ grant }));
  const response = await client.next();
  assert.equal(response.ok, true, JSON.stringify(response));
  assert.equal(response.id, 'render-1');
  assert.equal(response.format, 'svg');
  assert.equal(response.version, 'fake-backend-1');
  assert.equal(response.source_sha256, sha256Hex(RENDER_SOURCE));
  const artifact = Buffer.from(RENDER_SOURCE, 'utf8');
  assert.equal(response.artifact_sha256, sha256Hex(artifact));
  assert.equal(response.artifact_base64, artifact.toString('base64'));
  assert.equal(
    response.receipt,
    signHmac(
      SECRET,
      renderReceiptFacts({
        format: 'svg',
        version: 'fake-backend-1',
        sourceSha256: sha256Hex(RENDER_SOURCE),
        artifactSha256: sha256Hex(artifact),
      }),
    ),
  );

  // The same grant cannot be used twice.
  client.send(renderRequest({ id: 'render-replay', grant }));
  expectWireError(await client.next(), 'TOKEN_REUSED');
});

test('NDJSON handles fragmented UTF-8 lines and several requests in one chunk', async (t) => {
  const client = await fixture(t);
  const line = `${JSON.stringify({ id: '分片-1', op: 'ping' })}\n`;
  const bytes = Buffer.from(line, 'utf8');
  const split = bytes.indexOf(Buffer.from('分', 'utf8')) + 1;
  client.writeRaw(bytes.subarray(0, split));
  await new Promise((resolvePromise) => setTimeout(resolvePromise, 10));
  client.writeRaw(bytes.subarray(split));
  const first = await client.next();
  assert.equal(first.id, '分片-1');
  assert.equal(first.ok, true);

  client.writeRaw(
    `${JSON.stringify({ id: 'batch-1', op: 'ping' })}\n${JSON.stringify({ id: 'batch-2', op: 'ping' })}\n`,
  );
  assert.equal((await client.next()).id, 'batch-1');
  assert.equal((await client.next()).id, 'batch-2');
});

test('malformed JSON and unknown ops are request errors', async (t) => {
  const client = await fixture(t);
  client.writeRaw('{not json}\n');
  expectWireError(await client.next(), 'RUNNER_REQUEST_INVALID');
  client.send({ id: 'unknown-op', op: 'shell' });
  expectWireError(await client.next(), 'RUNNER_REQUEST_INVALID');
  client.send({ id: 'primitive-test' });
  expectWireError(await client.next(), 'RUNNER_REQUEST_INVALID');
});

test('command, cwd and env are rejected even on otherwise valid requests', async (t) => {
  const client = await fixture(t);
  for (const [index, extra] of [
    { command: 'sh' },
    { cwd: '/tmp' },
    { env: { PATH: '/tmp' } },
  ].entries()) {
    client.send({
      ...renderRequest({ id: `control-${index}` }),
      ...extra,
    });
    expectWireError(await client.next(), 'RUNNER_REQUEST_INVALID');
  }
});

test('missing, tampered, expired and mismatched grants are refused', async (t) => {
  const client = await fixture(t);
  client.send(renderRequest({ id: 'no-grant' }));
  expectWireError(await client.next(), 'RUNNER_DENIED');

  const tampered = renderGrant({ expiresAt: Date.now() + 60_000, nonce: 'tampered' });
  tampered.token = `${tampered.token.slice(0, -1)}${tampered.token.endsWith('0') ? '1' : '0'}`;
  client.send(renderRequest({ id: 'tampered', grant: tampered }));
  expectWireError(await client.next(), 'TOKEN_INVALID');

  const mismatched = renderGrant({ expiresAt: Date.now() + 60_000, nonce: 'mismatch' });
  client.send(
    renderRequest({
      id: 'source-mismatch',
      source: '<svg xmlns="http://www.w3.org/2000/svg"><g/></svg>',
      grant: mismatched,
    }),
  );
  expectWireError(await client.next(), 'SOURCE_MISMATCH');

  const backendMismatch = renderGrant({
    expiresAt: Date.now() + 60_000,
    nonce: 'backend-mismatch',
  });
  client.send(
    renderRequest({
      id: 'backend-mismatch',
      backend: 'schemdraw',
      grant: backendMismatch,
    }),
  );
  expectWireError(await client.next(), 'TOKEN_INVALID');
});

test('an expired grant is refused before execution', async (t) => {
  const now = Date.now();
  const client = await fixture(t, { now: () => now });
  const grant = renderGrant({ expiresAt: now - 1, nonce: 'expired' });
  client.send(renderRequest({ id: 'expired', grant }));
  expectWireError(await client.next(), 'TOKEN_EXPIRED');
});

test('oversized source and oversized/invalid artifacts fail closed', async (t) => {
  const client = await fixture(t);
  client.send(
    renderRequest({
      id: 'oversized-source',
      source: 'x'.repeat(SOURCE_LIMIT_BYTES + 1),
    }),
  );
  expectWireError(await client.next(), 'RUNNER_REQUEST_INVALID');

  const { socketPath } = await startTestServer(t, {
    executor: async () => ({
      format: 'svg',
      artifact: Buffer.alloc(ARTIFACT_LIMIT_BYTES + 1, 0x20),
      version: 'fake-backend-1',
    }),
  });
  const largeClient = await connectClient(socketPath);
  t.after(() => largeClient.destroy());
  largeClient.send(
    renderRequest({
      id: 'oversized-artifact',
      grant: renderGrant({ expiresAt: Date.now() + 60_000, nonce: 'large-artifact' }),
    }),
  );
  expectWireError(await largeClient.next(), 'RUNNER_BACKEND_FAILED', /exceeds/u);

  const { socketPath: invalidPath } = await startTestServer(t, {
    executor: async () => ({
      format: 'svg',
      artifact: Buffer.from('this is not an svg document', 'utf8'),
      version: 'fake-backend-1',
    }),
  });
  const invalidClient = await connectClient(invalidPath);
  t.after(() => invalidClient.destroy());
  invalidClient.send(
    renderRequest({
      id: 'invalid-artifact',
      grant: renderGrant({ expiresAt: Date.now() + 60_000, nonce: 'invalid-artifact' }),
    }),
  );
  expectWireError(await invalidClient.next(), 'RUNNER_BACKEND_FAILED', /SVG/u);
});

test('an oversized NDJSON line is refused without executing', async (t) => {
  let executed = 0;
  const client = await fixture(t, {
    executor: async () => {
      executed += 1;
      return { format: 'svg', artifact: renderArtifact(), version: 'fake-1' };
    },
  });
  client.writeRaw(`${'x'.repeat(MAX_LINE_BYTES + 1)}\n`);
  expectWireError(await client.next(), 'RUNNER_REQUEST_INVALID', /too large/u);
  assert.equal(executed, 0);
});

test('backend failures use the stable backend error code', async (t) => {
  const client = await fixture(t, {
    executor: async () => {
      throw new RunnerError('RUNNER_BACKEND_FAILED', 'sandbox exit 42');
    },
  });
  client.send(
    renderRequest({
      id: 'backend-failure',
      grant: renderGrant({ expiresAt: Date.now() + 60_000, nonce: 'backend-failure' }),
    }),
  );
  expectWireError(await client.next(), 'RUNNER_BACKEND_FAILED', /sandbox exit 42/u);
});

test('a failed execution still consumes the one-shot grant', async (t) => {
  const client = await fixture(t, {
    executor: async () => {
      throw new RunnerError('RUNNER_BACKEND_FAILED', 'backend exploded');
    },
  });
  const grant = renderGrant({ expiresAt: Date.now() + 60_000, nonce: 'failed-once' });
  client.send(renderRequest({ id: 'failed-once', grant }));
  expectWireError(await client.next(), 'RUNNER_BACKEND_FAILED');
  client.send(renderRequest({ id: 'failed-replay', grant }));
  expectWireError(await client.next(), 'TOKEN_REUSED');
});

test('a hanging executor is aborted at the request timeout', async (t) => {
  const client = await fixture(t, {
    executor: ({ signal }) =>
      new Promise((_, rejectPromise) => {
        const abort = () => {
          const error = new Error('aborted by runner');
          error.name = 'AbortError';
          rejectPromise(error);
        };
        if (signal.aborted) abort();
        else signal.addEventListener('abort', abort, { once: true });
      }),
  });
  const grant = renderGrant({
    expiresAt: Date.now() + 60_000,
    nonce: 'timeout',
    timeoutMs: 100,
  });
  client.send(renderRequest({ id: 'timeout', timeoutMs: 100, grant }));
  expectWireError(await client.next(), 'RUNNER_BACKEND_FAILED', /timed out/u);
});

test('a client disconnect cancels the in-flight executor', async (t) => {
  let observedSignal = null;
  const aborted = Promise.withResolvers();
  const client = await fixture(t, {
    executor: ({ signal }) =>
      new Promise((_, rejectPromise) => {
        observedSignal = signal;
        const onAbort = () => {
          aborted.resolve();
          const error = new Error('aborted by client');
          error.name = 'AbortError';
          rejectPromise(error);
        };
        if (signal.aborted) onAbort();
        else signal.addEventListener('abort', onAbort, { once: true });
      }),
  });
  client.send(
    renderRequest({
      id: 'disconnect',
      grant: renderGrant({ expiresAt: Date.now() + 60_000, nonce: 'disconnect' }),
    }),
  );
  await new Promise((resolvePromise) => setTimeout(resolvePromise, 50));
  client.destroy();
  await aborted.promise;
  assert.equal(observedSignal.aborted, true);
});

test('a valid simulate grant returns inline signals and a signed receipt', async (t) => {
  const client = await fixture(t);
  const grant = simulateGrant({ expiresAt: Date.now() + 60_000, nonce: 'simulate-ok' });
  client.send(simulateRequest({ grant }));
  const response = await client.next();
  assert.equal(response.ok, true, JSON.stringify(response));
  assert.equal(response.id, 'simulate-1');
  assert.equal(response.analysis, 'op');
  assert.equal(response.netlist_sha256, sha256Hex(NETLIST));
  assert.equal(response.status, 'completed');
  assert.equal(response.version, 'ngspice-42');
  assert.deepEqual(response.signals, simulationSignals());
  assert.equal(response.artifact_base64, undefined);
  assert.equal(
    response.receipt,
    signHmac(
      SECRET,
      simulationReceiptFacts({
        version: 'ngspice-42',
        netlistSha256: sha256Hex(NETLIST),
        signals: simulationSignals(),
      }),
    ),
  );
});

test('simulate rejects netlist mismatch, bad analysis and render grants', async (t) => {
  const client = await fixture(t);
  const mismatch = simulateGrant({ expiresAt: Date.now() + 60_000, nonce: 'sim-mismatch' });
  client.send(
    simulateRequest({
      id: 'sim-mismatch',
      netlist: '* different\n.end\n',
      grant: mismatch,
    }),
  );
  expectWireError(await client.next(), 'NETLIST_MISMATCH');

  client.send({
    ...simulateRequest({
      id: 'sim-bad-analysis',
      grant: simulateGrant({ expiresAt: Date.now() + 60_000, nonce: 'sim-analysis' }),
    }),
    analysis: 'tran',
  });
  expectWireError(await client.next(), 'RUNNER_REQUEST_INVALID');

  client.send(simulateRequest({ id: 'sim-render-grant', grant: renderGrant() }));
  expectWireError(await client.next(), 'TOKEN_INVALID');
});
