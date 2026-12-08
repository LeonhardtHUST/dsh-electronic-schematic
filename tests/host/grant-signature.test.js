/**
 * Platform-independent grant tests.
 *
 * The Unix-socket client tests are skipped on Windows; the signed grant
 * contract itself is plain HMAC logic and must stay covered on every platform.
 * Nothing here opens a socket or executes a backend.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import {
  GRANT_TTL_MS,
  RENDER_GRANT_FIELDS,
  SIMULATION_GRANT_FIELDS,
  issueGrant,
  verifyGrantSignature,
} from '../../src/host/runner-client.js';
import { createNonceRegistry, verifyGrant } from '../../src/runner/auth.js';
import {
  buildRenderGrantFacts,
  buildSimulateGrantFacts,
  sha256Hex,
  signHmac,
} from '../../src/runner/protocol.js';

const SECRET = 'grant-test-secret-0123456789abcdef';
const SOURCE = 'import schemdraw\nschemdraw.Drawing()\n';
const NETLIST = '* fixture\nV1 vin 0 10\nR1 vin 0 100\n.end\n';
const TOPOLOGY = 'f'.repeat(64);
const NOW = 1_700_000_000_000;

function renderFacts(overrides = {}) {
  return {
    backend: 'schemdraw',
    source_sha256: sha256Hex(SOURCE),
    topology_fingerprint: TOPOLOGY,
    timeout_ms: 1000,
    ...overrides,
  };
}

test('grant helpers sign exactly the documented facts', () => {
  const grant = issueGrant({ secret: SECRET, facts: renderFacts() });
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
  assert.equal(verifyGrantSignature(SECRET, grant), true);
  assert.equal(verifyGrantSignature('c'.repeat(64), grant), false);
  for (const tampered of [
    { ...grant, backend: 'circuitikz' },
    { ...grant, source_sha256: 'a'.repeat(64) },
    { ...grant, timeout_ms: 2000 },
    { ...grant, expires_at: grant.expires_at + 1 },
    { ...grant, token: 'a'.repeat(64) },
  ]) {
    assert.equal(verifyGrantSignature(SECRET, tampered), false);
  }
  // Whitespace/casing is not silently repaired.
  assert.equal(verifyGrantSignature(SECRET, { ...grant, token: grant.token.toUpperCase() }), false);
});

test('issueGrant refuses facts that try to fix the nonce or expiry', () => {
  assert.throws(() => issueGrant({ secret: SECRET, facts: { ...renderFacts(), nonce: 'x' } }), {
    code: 'RUNNER_REQUEST_INVALID',
  });
  assert.throws(() => issueGrant({ secret: SECRET, facts: { ...renderFacts(), expires_at: 1 } }), {
    code: 'RUNNER_REQUEST_INVALID',
  });
  const expiring = issueGrant({ secret: SECRET, facts: renderFacts(), now: 1000, ttlMs: 5 });
  assert.equal(expiring.expires_at, 1005);
  assert.equal(GRANT_TTL_MS, 120_000);
});

test('runner-side verification rejects tampering, expiry and replay without a socket', () => {
  const renderGrant = (overrides = {}) => {
    const facts = buildRenderGrantFacts({
      backend: 'schemdraw',
      expiresAt: NOW + 60_000,
      nonce: randomUUID(),
      sourceSha256: sha256Hex(SOURCE),
      timeoutMs: 1000,
      topologyFingerprint: TOPOLOGY,
      ...overrides,
    });
    return { ...facts, token: signHmac(SECRET, facts) };
  };
  const request = {
    op: 'render',
    backend: 'schemdraw',
    timeoutMs: 1000,
    sourceSha256: sha256Hex(SOURCE),
  };
  const registry = createNonceRegistry({ now: () => NOW });
  const grant = renderGrant();
  assert.equal(
    verifyGrant({ secret: SECRET, grant, request, registry, now: () => NOW }).source_sha256,
    sha256Hex(SOURCE),
  );
  assert.throws(() => verifyGrant({ secret: SECRET, grant, request, registry, now: () => NOW }), {
    code: 'TOKEN_REUSED',
  });
  assert.throws(
    () =>
      verifyGrant({
        secret: SECRET,
        grant: renderGrant({ expiresAt: NOW - 1 }),
        request,
        registry,
        now: () => NOW,
      }),
    { code: 'TOKEN_EXPIRED' },
  );
  assert.throws(
    () =>
      verifyGrant({
        secret: SECRET,
        grant: { ...renderGrant(), token: 'a'.repeat(64) },
        request,
        registry,
        now: () => NOW,
      }),
    { code: 'TOKEN_INVALID' },
  );

  const simulateFacts = buildSimulateGrantFacts({
    analysis: 'op',
    expiresAt: NOW + 60_000,
    nonce: randomUUID(),
    netlistSha256: sha256Hex(NETLIST),
    timeoutMs: 1000,
    topologyFingerprint: TOPOLOGY,
  });
  const simulateGrant = { ...simulateFacts, token: signHmac(SECRET, simulateFacts) };
  const simulateRegistry = createNonceRegistry({ now: () => NOW });
  assert.equal(
    verifyGrant({
      secret: SECRET,
      grant: simulateGrant,
      request: {
        op: 'simulate',
        analysis: 'op',
        timeoutMs: 1000,
        netlistSha256: sha256Hex(NETLIST),
      },
      registry: simulateRegistry,
      now: () => NOW,
    }).analysis,
    'op',
  );
});
