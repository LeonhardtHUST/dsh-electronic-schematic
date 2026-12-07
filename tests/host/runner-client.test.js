import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import baseTest from 'node:test';
import {
  GRANT_TTL_MS,
  RENDER_GRANT_FIELDS,
  RUNNER_PROTOCOL,
  RUNNER_SECRET_ENV,
  RUNNER_SOCKET_ENV,
  SIMULATION_GRANT_FIELDS,
  createRunnerClient,
  describeRunnerEndpoint,
  issueGrant,
  sha256Hex,
  verifyGrantSignature,
} from '../../src/host/runner-client.js';
import { TEST_SECRET, sha256Text, startFakeRunner } from './runner-fixtures.js';

const skipUnix = process.platform === 'win32';
const test = (name, fn) => baseTest(name, { skip: skipUnix }, fn);

const BACKEND = 'schemdraw';
const SOURCE = 'import schemdraw\nschemdraw.Drawing()\n';
const TOPOLOGY = 'f'.repeat(64);

function renderFacts(overrides = {}) {
  return {
    backend: BACKEND,
    source_sha256: sha256Text(SOURCE),
    topology_fingerprint: TOPOLOGY,
    timeout_ms: 1000,
    ...overrides,
  };
}

function grantFor(secret = TEST_SECRET, facts = renderFacts()) {
  return issueGrant({ secret, facts });
}

function client({ socketPath, secret = TEST_SECRET, timeoutGraceMs = 0, readConfig } = {}) {
  const env = {};
  if (typeof socketPath === 'string') env[RUNNER_SOCKET_ENV] = socketPath;
  if (typeof secret === 'string') env[RUNNER_SECRET_ENV] = secret;
  return createRunnerClient({
    env,
    readConfig: readConfig ?? (() => ({})),
    timeoutGraceMs,
  });
}

test('an unconfigured runner fails closed with RUNNER_UNAVAILABLE', async () => {
  const empty = client({ socketPath: null, secret: null });
  assert.deepEqual(describeRunnerEndpoint({ env: {} }), {
    configured: false,
    socket_configured: false,
    socket_source: 'unset',
    secret_configured: false,
    protocol: RUNNER_PROTOCOL,
    grant_ttl_ms: GRANT_TTL_MS,
  });
  await assert.rejects(empty.health(), { code: 'RUNNER_UNAVAILABLE' });
  await assert.rejects(
    empty.render({ backend: BACKEND, source: SOURCE, timeoutMs: 1000, grant: grantFor() }),
    { code: 'RUNNER_UNAVAILABLE' },
  );

  const noSecret = client({ socketPath: '/tmp/does-not-matter.sock', secret: null });
  assert.equal(noSecret.describe().secret_configured, false);
  assert.throws(() => noSecret.issueGrant(renderFacts()), { code: 'RUNNER_UNAVAILABLE' });
  await assert.rejects(noSecret.health(), { code: 'RUNNER_UNAVAILABLE' });

  const shortSecret = client({ socketPath: '/tmp/does-not-matter.sock', secret: 'short' });
  await assert.rejects(shortSecret.health(), { code: 'RUNNER_UNAVAILABLE' });
});

test('an unreachable or missing socket never falls back to a local backend', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-missing-runner-'));
  try {
    const missing = client({ socketPath: join(dir, 'absent.sock') });
    await assert.rejects(missing.health(), { code: 'RUNNER_UNAVAILABLE' });
    assert.equal(typeof missing.render, 'function');
    assert.equal(missing.renderSync, undefined);
    await assert.rejects(
      missing.render({ backend: BACKEND, source: SOURCE, timeoutMs: 1000, grant: grantFor() }),
      { code: 'RUNNER_UNAVAILABLE' },
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the runner socket can come from plugin config when the environment is unset', async () => {
  const runner = await startFakeRunner();
  try {
    const configured = createRunnerClient({
      env: { [RUNNER_SECRET_ENV]: TEST_SECRET },
      readConfig: () => ({ runnerSocket: runner.socketPath }),
    });
    assert.equal(configured.describe().socket_source, 'config');
    assert.equal((await configured.health()).ok, true);
    assert.deepEqual(
      runner.requests.map((request) => request.op),
      ['ping'],
    );
  } finally {
    await runner.close();
  }
});

test('health exchanges one ping and accepts the documented protocol', async (t) => {
  const runner = await startFakeRunner();
  t.after(() => runner.close());
  const runnerClient = client({ socketPath: runner.socketPath });
  const health = await runnerClient.health();
  assert.deepEqual(health, {
    ok: true,
    protocol: RUNNER_PROTOCOL,
    version: 'fake-runner/1.0',
  });
  assert.equal(runner.requests.length, 1);
  assert.equal(runner.requests[0].op, 'ping');
  assert.match(runner.requests[0].id, /^[0-9a-f-]{36}$/);
});

test('a foreign protocol version is refused', async (t) => {
  const runner = await startFakeRunner({
    handler: ({ request }) => ({ id: request.id, ok: true, protocol: 'other/9', version: 'x' }),
  });
  t.after(() => runner.close());
  await assert.rejects(client({ socketPath: runner.socketPath }).health(), {
    code: 'RUNNER_RESPONSE_INVALID',
  });
});

test('render returns the verified artifact and sends the grant object', async (t) => {
  const runner = await startFakeRunner();
  t.after(() => runner.close());
  const runnerClient = client({ socketPath: runner.socketPath });
  const grant = grantFor();
  const result = await runnerClient.render({
    backend: BACKEND,
    source: SOURCE,
    timeoutMs: 1000,
    grant,
  });
  assert.equal(result.format, 'svg');
  assert.equal(result.version, 'fake-runner/1.0');
  assert.equal(result.source_sha256, sha256Text(SOURCE));
  assert.equal(result.artifact_sha256, sha256Hex(result.artifact));
  assert.match(result.artifact.toString('utf8'), /data-fixture="runner"/u);
  const sent = runner.requests.at(-1);
  assert.equal(sent.op, 'render');
  assert.equal(sent.backend, BACKEND);
  assert.equal(sent.source, SOURCE);
  assert.equal(sent.timeout_ms, 1000);
  assert.deepEqual(sent.grant, grant);
});

test('the runner client never rebuilds or accepts a bare token grant', async (t) => {
  const runner = await startFakeRunner();
  t.after(() => runner.close());
  const runnerClient = client({ socketPath: runner.socketPath });
  for (const grant of [null, 'a'.repeat(64), grantFor().token]) {
    await assert.rejects(
      runnerClient.render({ backend: BACKEND, source: SOURCE, timeoutMs: 1000, grant }),
      { code: 'RUNNER_REQUEST_INVALID' },
    );
  }
  assert.equal(runner.requests.length, 0);
});

test('a mismatched source hash is rejected before any artifact is accepted', async (t) => {
  const runner = await startFakeRunner({
    handler: ({ request, conforming }) => {
      const response = conforming(request);
      return { ...response, source_sha256: sha256Text('different source') };
    },
  });
  t.after(() => runner.close());
  await assert.rejects(
    client({ socketPath: runner.socketPath }).render({
      backend: BACKEND,
      source: SOURCE,
      timeoutMs: 1000,
      grant: grantFor(),
    }),
    { code: 'RUNNER_SOURCE_MISMATCH' },
  );
});

test('a mismatched artifact hash is rejected', async (t) => {
  const runner = await startFakeRunner({
    handler: ({ request, conforming }) => ({
      ...conforming(request),
      artifact_sha256: 'e'.repeat(64),
    }),
  });
  t.after(() => runner.close());
  await assert.rejects(
    client({ socketPath: runner.socketPath }).render({
      backend: BACKEND,
      source: SOURCE,
      timeoutMs: 1000,
      grant: grantFor(),
    }),
    { code: 'RUNNER_ARTIFACT_MISMATCH' },
  );
});

test('a tampered response field breaks the receipt', async (t) => {
  const runner = await startFakeRunner({
    handler: ({ request, conforming }) => ({ ...conforming(request), version: 'tampered/9.9' }),
  });
  t.after(() => runner.close());
  await assert.rejects(
    client({ socketPath: runner.socketPath }).render({
      backend: BACKEND,
      source: SOURCE,
      timeoutMs: 1000,
      grant: grantFor(),
    }),
    { code: 'RUNNER_RECEIPT_INVALID' },
  );
});

test('a tampered simulation response breaks its receipt', async () => {
  const runner = await startFakeRunner({
    handler: ({ request, conforming }) =>
      request.op === 'simulate'
        ? { ...conforming(request), signals: [{ name: 'v(vin)', values: [99] }] }
        : conforming(request),
  });
  try {
    const netlist = 'R1 VIN VOUT 1k\nV1 VIN 0 10\n.op\n.end\n';
    await assert.rejects(
      client({ socketPath: runner.socketPath }).simulate({
        analysis: 'op',
        netlist,
        netlist_sha256: sha256Text(netlist),
        timeoutMs: 1000,
        grant: issueGrant({
          secret: TEST_SECRET,
          facts: {
            analysis: 'op',
            netlist_sha256: sha256Text(netlist),
            topology_fingerprint: TOPOLOGY,
            timeout_ms: 1000,
          },
        }),
      }),
      { code: 'RUNNER_RECEIPT_INVALID' },
    );
  } finally {
    await runner.close();
  }
});

test('a response signed with another secret is rejected', async (t) => {
  const runner = await startFakeRunner({ secret: 'b'.repeat(64) });
  t.after(() => runner.close());
  // The fake server verifies grants with its own secret, so it refuses first.
  await assert.rejects(
    client({ socketPath: runner.socketPath }).render({
      backend: BACKEND,
      source: SOURCE,
      timeoutMs: 1000,
      grant: grantFor(TEST_SECRET),
    }),
    { code: 'TOKEN_INVALID' },
  );
});

test('runner error codes pass through and unknown codes are normalized', async () => {
  for (const [code, expected] of [
    ['TOKEN_REUSED', 'TOKEN_REUSED'],
    ['RUNNER_BACKEND_FAILED', 'RUNNER_BACKEND_FAILED'],
    ['SOMETHING_NEW', 'RUNNER_REQUEST_FAILED'],
  ]) {
    const runner = await startFakeRunner({
      handler: ({ request }) => ({
        id: request.id,
        ok: false,
        error: { code, message: 'backend detail is not a plugin error' },
      }),
    });
    try {
      await assert.rejects(
        client({ socketPath: runner.socketPath }).render({
          backend: BACKEND,
          source: SOURCE,
          timeoutMs: 1000,
          grant: grantFor(),
        }),
        { code: expected },
      );
    } finally {
      await runner.close();
    }
  }
});

test('a response id or JSON envelope that does not match is rejected', async () => {
  const wrongId = await startFakeRunner({
    handler: ({ request, conforming }) => ({ ...conforming(request), id: 'other-id' }),
  });
  try {
    await assert.rejects(client({ socketPath: wrongId.socketPath }).health(), {
      code: 'RUNNER_RESPONSE_INVALID',
    });
  } finally {
    await wrongId.close();
  }
  const notJson = await startFakeRunner({
    handler: () => undefined,
  });
  try {
    // No response at all: the client must time out, not hang or fabricate.
    await assert.rejects(
      client({ socketPath: notJson.socketPath }).render({
        backend: BACKEND,
        source: SOURCE,
        timeoutMs: 100,
        grant: grantFor(),
      }),
      { code: 'RUNNER_TIMEOUT' },
    );
  } finally {
    await notJson.close();
  }
});

test('an aborted request rejects with an AbortError and never waits for the runner', async (t) => {
  const received = Promise.withResolvers();
  const runner = await startFakeRunner({
    handler: () => {
      received.resolve();
      return undefined;
    },
  });
  t.after(() => runner.close());
  const controller = new AbortController();
  const pending = client({ socketPath: runner.socketPath }).render({
    backend: BACKEND,
    source: SOURCE,
    timeoutMs: 60_000,
    grant: grantFor(),
    signal: controller.signal,
  });
  await received.promise;
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
});

test('an already-aborted request rejects before connecting', async () => {
  const controller = new AbortController();
  controller.abort();
  const dir = mkdtempSync(join(tmpdir(), 'dsh-aborted-runner-'));
  try {
    const runnerClient = client({ socketPath: join(dir, 'absent.sock') });
    await assert.rejects(
      runnerClient.render({
        backend: BACKEND,
        source: SOURCE,
        timeoutMs: 1000,
        grant: grantFor(),
        signal: controller.signal,
      }),
      { name: 'AbortError' },
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('simulate verifies the netlist hash and receipt', async (t) => {
  const runner = await startFakeRunner();
  t.after(() => runner.close());
  const netlist = 'R1 VIN VOUT 1k\nV1 VIN 0 10\n.op\n.end\n';
  const grant = issueGrant({
    secret: TEST_SECRET,
    facts: {
      analysis: 'op',
      netlist_sha256: sha256Text(netlist),
      topology_fingerprint: TOPOLOGY,
      timeout_ms: 1000,
    },
  });
  const result = await client({ socketPath: runner.socketPath }).simulate({
    analysis: 'op',
    netlist,
    netlist_sha256: sha256Text(netlist),
    timeoutMs: 1000,
    grant,
  });
  assert.equal(result.status, 'completed');
  assert.equal(result.version, 'fake-ngspice/1.0');
  assert.deepEqual(result.signals, [
    { name: 'v(vin)', values: [10] },
    { name: 'v(vout)', values: [0] },
  ]);
  const sent = runner.requests.at(-1);
  assert.equal(sent.op, 'simulate');
  assert.equal(sent.analysis, 'op');
  assert.equal(sent.netlist, netlist);
  assert.deepEqual(sent.grant, grant);

  await assert.rejects(
    client({ socketPath: runner.socketPath }).simulate({
      analysis: 'op',
      netlist,
      netlist_sha256: 'a'.repeat(64),
      timeoutMs: 1000,
      grant,
    }),
    { code: 'RUNNER_REQUEST_INVALID' },
  );
});

test('simulate rejects a netlist mismatch reported by the runner', async (t) => {
  const runner = await startFakeRunner({
    handler: ({ request, conforming }) => ({
      ...conforming(request),
      netlist_sha256: 'b'.repeat(64),
    }),
  });
  t.after(() => runner.close());
  const netlist = 'R1 VIN VOUT 1k\nV1 VIN 0 10\n.op\n.end\n';
  await assert.rejects(
    client({ socketPath: runner.socketPath }).simulate({
      analysis: 'op',
      netlist,
      netlist_sha256: sha256Text(netlist),
      timeoutMs: 1000,
      grant: issueGrant({
        secret: TEST_SECRET,
        facts: {
          analysis: 'op',
          netlist_sha256: sha256Text(netlist),
          topology_fingerprint: TOPOLOGY,
          timeout_ms: 1000,
        },
      }),
    }),
    { code: 'RUNNER_NETLIST_MISMATCH' },
  );
});

test('grant helpers sign exactly the documented facts', () => {
  const facts = renderFacts();
  const grant = grantFor();
  assert.deepEqual(Object.keys(grant).sort(), [...RENDER_GRANT_FIELDS].sort());
  assert.deepEqual([...SIMULATION_GRANT_FIELDS].sort(), [
    'analysis',
    'expires_at',
    'netlist_sha256',
    'nonce',
    'timeout_ms',
    'token',
    'topology_fingerprint',
  ]);
  assert.equal(verifyGrantSignature(TEST_SECRET, grant), true);
  assert.equal(verifyGrantSignature('c'.repeat(64), grant), false);
  for (const tampered of [
    { ...grant, backend: 'circuitikz' },
    { ...grant, source_sha256: 'a'.repeat(64) },
    { ...grant, timeout_ms: 2000 },
    { ...grant, expires_at: grant.expires_at + 1 },
    { ...grant, token: 'a'.repeat(64) },
  ]) {
    assert.equal(verifyGrantSignature(TEST_SECRET, tampered), false);
  }
  // Whitespace/casing is not silently repaired.
  assert.equal(
    verifyGrantSignature(TEST_SECRET, { ...grant, token: grant.token.toUpperCase() }),
    false,
  );
  assert.deepEqual(Object.keys(facts).sort(), [
    'backend',
    'source_sha256',
    'timeout_ms',
    'topology_fingerprint',
  ]);
});

test('issueGrant refuses facts that try to fix the nonce or expiry', () => {
  assert.throws(
    () => issueGrant({ secret: TEST_SECRET, facts: { ...renderFacts(), nonce: 'x' } }),
    { code: 'RUNNER_REQUEST_INVALID' },
  );
  assert.throws(
    () => issueGrant({ secret: TEST_SECRET, facts: { ...renderFacts(), expires_at: 1 } }),
    { code: 'RUNNER_REQUEST_INVALID' },
  );
  const expiring = issueGrant({
    secret: TEST_SECRET,
    facts: renderFacts(),
    now: 1000,
    ttlMs: 5,
  });
  assert.equal(expiring.expires_at, 1005);
});

test('a socket that disappears after startup is RUNNER_UNAVAILABLE', async () => {
  const runner = await startFakeRunner();
  const runnerClient = client({ socketPath: runner.socketPath });
  assert.equal((await runnerClient.health()).ok, true);
  await runner.close();
  assert.equal(existsSync(runner.socketPath), false);
  await assert.rejects(runnerClient.health(), { code: 'RUNNER_UNAVAILABLE' });
});
