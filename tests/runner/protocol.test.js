import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';
import { createNonceRegistry, verifyGrant } from '../../src/runner/auth.js';
import {
  RUNNER_PROTOCOL_VERSION,
  RUNNER_WIRE_ERROR_CODES,
  buildRenderGrantFacts,
  buildSimulateGrantFacts,
  canonicalJson,
  computeReceipt,
  parseRunnerSecret,
  renderReceiptFacts,
  sha256Hex,
  signHmac,
  simulationReceiptFacts,
  validateOperatingPointSignals,
  verifyHmac,
  verifyReceipt,
} from '../../src/runner/protocol.js';
import {
  NETLIST,
  RENDER_SOURCE,
  SECRET,
  TOPOLOGY,
  renderGrant,
  simulateGrant,
} from './harness.mjs';

const NOW = 1_800_000_000_000;
const REQUEST_TIMEOUT = 5000;
const renderRequest = (overrides = {}) => ({
  op: 'render',
  backend: 'circuitikz',
  timeoutMs: REQUEST_TIMEOUT,
  sourceSha256: sha256Hex(RENDER_SOURCE),
  ...overrides,
});
const simulateRequest = (overrides = {}) => ({
  op: 'simulate',
  analysis: 'op',
  timeoutMs: REQUEST_TIMEOUT,
  netlistSha256: sha256Hex(NETLIST),
  ...overrides,
});

function throwsCode(fn, code, messagePattern) {
  assert.throws(fn, (error) => {
    assert.equal(error.code, code, error.message);
    if (messagePattern) assert.match(error.message, messagePattern);
    return true;
  });
}

test('protocol version and wire error codes are the final agreed values', () => {
  assert.equal(RUNNER_PROTOCOL_VERSION, 'dsh-schematic-runner/1');
  assert.deepEqual(
    [...RUNNER_WIRE_ERROR_CODES],
    [
      'RUNNER_DENIED',
      'TOKEN_INVALID',
      'TOKEN_REUSED',
      'TOKEN_EXPIRED',
      'SOURCE_MISMATCH',
      'NETLIST_MISMATCH',
      'RUNNER_REQUEST_INVALID',
      'RUNNER_BACKEND_FAILED',
    ],
  );
});

test('canonical JSON sorts nested object keys and preserves array order', () => {
  const left = canonicalJson({ b: { d: 1, c: [3, { z: 1, y: 2 }] }, a: 'x' });
  assert.equal(left, '{"a":"x","b":{"c":[3,{"y":2,"z":1}],"d":1}}');
  assert.equal(canonicalJson({ a: 1, b: 2 }), canonicalJson({ b: 2, a: 1 }));
});

test('the secret is used as exact UTF-8 bytes, never hex/base64 decoded', () => {
  const secret = `runner-${'a'.repeat(30)}`;
  assert.equal(parseRunnerSecret(secret), secret);
  const expected = createHmac('sha256', Buffer.from(secret, 'utf8'))
    .update(canonicalJson({ ping: 1 }))
    .digest('hex');
  assert.equal(signHmac(secret, { ping: 1 }), expected);
  assert.equal(verifyHmac(secret, { ping: 1 }, expected), true);
  // A 64-character hex string is still used literally as key bytes.
  const hexLike = 'ab'.repeat(32);
  const hexExpected = createHmac('sha256', Buffer.from(hexLike, 'utf8'))
    .update(canonicalJson('x'))
    .digest('hex');
  assert.equal(signHmac(hexLike, 'x'), hexExpected);
});

test('a missing or too-short secret is refused', () => {
  throwsCode(() => parseRunnerSecret(undefined), 'RUNNER_REQUEST_INVALID');
  throwsCode(() => parseRunnerSecret(''), 'RUNNER_REQUEST_INVALID');
  throwsCode(() => parseRunnerSecret('a'.repeat(31)), 'RUNNER_REQUEST_INVALID');
  assert.equal(parseRunnerSecret('a'.repeat(32)).length, 32);
});

test('render and simulate grant fact schemas are distinct', () => {
  const renderFacts = buildRenderGrantFacts({
    backend: 'schemdraw',
    expiresAt: NOW + 60_000,
    nonce: 'nonce-r',
    sourceSha256: sha256Hex(RENDER_SOURCE),
    timeoutMs: 5000,
    topologyFingerprint: TOPOLOGY,
  });
  assert.deepEqual(Object.keys(renderFacts).sort(), [
    'backend',
    'expires_at',
    'nonce',
    'source_sha256',
    'timeout_ms',
    'topology_fingerprint',
  ]);
  const simulateFacts = buildSimulateGrantFacts({
    analysis: 'op',
    expiresAt: NOW + 60_000,
    netlistSha256: sha256Hex(NETLIST),
    nonce: 'nonce-s',
    timeoutMs: 5000,
    topologyFingerprint: TOPOLOGY,
  });
  assert.deepEqual(Object.keys(simulateFacts).sort(), [
    'analysis',
    'expires_at',
    'netlist_sha256',
    'nonce',
    'timeout_ms',
    'topology_fingerprint',
  ]);
  throwsCode(
    () =>
      buildSimulateGrantFacts({
        analysis: 'tran',
        expiresAt: NOW + 60_000,
        netlistSha256: sha256Hex(NETLIST),
        nonce: 'nonce-s',
        timeoutMs: 5000,
        topologyFingerprint: TOPOLOGY,
      }),
    'TOKEN_INVALID',
  );
});

test('a valid render grant binds backend, timeout, source and topology', () => {
  const registry = createNonceRegistry({ now: () => NOW });
  const grant = renderGrant({ expiresAt: NOW + 60_000, nonce: 'render-valid' });
  const facts = verifyGrant({
    secret: SECRET,
    grant,
    request: renderRequest(),
    registry,
    now: () => NOW,
  });
  assert.equal(facts.nonce, 'render-valid');
  assert.equal(facts.source_sha256, sha256Hex(RENDER_SOURCE));
  assert.equal(registry.has('render-valid'), true);
});

test('tampered, expired, replayed and mismatched render grants are refused', () => {
  const registry = createNonceRegistry({ now: () => NOW });
  const verify = (grant, request = renderRequest()) =>
    verifyGrant({ secret: SECRET, grant, request, registry, now: () => NOW });

  const tampered = renderGrant({ expiresAt: NOW + 60_000 });
  tampered.token = `${tampered.token.slice(0, -1)}${tampered.token.endsWith('0') ? '1' : '0'}`;
  throwsCode(() => verify(tampered), 'TOKEN_INVALID');

  throwsCode(
    () => verify(renderGrant({ expiresAt: NOW - 1, nonce: 'expired' }), renderRequest()),
    'TOKEN_EXPIRED',
  );

  const replay = renderGrant({ expiresAt: NOW + 60_000, nonce: 'replay' });
  verify(replay);
  throwsCode(() => verify(replay), 'TOKEN_REUSED');

  const sourceGrant = renderGrant({ expiresAt: NOW + 60_000, nonce: 'source' });
  throwsCode(
    () => verify(sourceGrant, renderRequest({ sourceSha256: sha256Hex('<svg>different</svg>') })),
    'SOURCE_MISMATCH',
  );

  const backendGrant = renderGrant({ expiresAt: NOW + 60_000, nonce: 'backend' });
  throwsCode(() => verify(backendGrant, renderRequest({ backend: 'schemdraw' })), 'TOKEN_INVALID');

  const timeoutGrant = renderGrant({ expiresAt: NOW + 60_000, nonce: 'timeout' });
  throwsCode(() => verify(timeoutGrant, renderRequest({ timeoutMs: 6000 })), 'TOKEN_INVALID');

  // Re-signing the same six fields with a different topology still verifies the
  // HMAC, but the request cannot change topology because it is not in the request.
  const topologyGrant = renderGrant({ expiresAt: NOW + 60_000, nonce: 'topology' });
  topologyGrant.topology_fingerprint = sha256Hex('other topology');
  throwsCode(() => verify(topologyGrant), 'TOKEN_INVALID');

  const farFuture = renderGrant({ expiresAt: NOW + 11 * 60 * 1000, nonce: 'future' });
  throwsCode(() => verify(farFuture), 'TOKEN_INVALID');
});

test('grant absence, extra fields and cross-operation replay are refused', () => {
  const registry = createNonceRegistry({ now: () => NOW });
  const verify = (grant, request) =>
    verifyGrant({ secret: SECRET, grant, request, registry, now: () => NOW });

  throwsCode(() => verify(undefined, renderRequest()), 'RUNNER_DENIED');
  throwsCode(
    () => verify({ ...renderGrant({ expiresAt: NOW + 60_000 }), extra: true }, renderRequest()),
    'TOKEN_INVALID',
  );
  // A render grant does not satisfy the simulate field set.
  throwsCode(
    () => verify(renderGrant({ expiresAt: NOW + 60_000 }), simulateRequest()),
    'TOKEN_INVALID',
  );
});

test('a valid simulate grant binds analysis and the netlist hash', () => {
  const registry = createNonceRegistry({ now: () => NOW });
  const grant = simulateGrant({ expiresAt: NOW + 60_000, nonce: 'sim-valid' });
  const facts = verifyGrant({
    secret: SECRET,
    grant,
    request: simulateRequest(),
    registry,
    now: () => NOW,
  });
  assert.equal(facts.analysis, 'op');
  assert.equal(facts.netlist_sha256, sha256Hex(NETLIST));
  assert.deepEqual(facts, {
    analysis: 'op',
    expires_at: NOW + 60_000,
    netlist_sha256: sha256Hex(NETLIST),
    nonce: 'sim-valid',
    timeout_ms: REQUEST_TIMEOUT,
    topology_fingerprint: TOPOLOGY,
  });
});

test('simulate grants reject netlist mismatch and replay', () => {
  const registry = createNonceRegistry({ now: () => NOW });
  const verify = (grant, request = simulateRequest()) =>
    verifyGrant({ secret: SECRET, grant, request, registry, now: () => NOW });

  const mismatch = simulateGrant({ expiresAt: NOW + 60_000, nonce: 'sim-mismatch' });
  throwsCode(
    () => verify(mismatch, simulateRequest({ netlistSha256: sha256Hex('* other\n.end\n') })),
    'NETLIST_MISMATCH',
  );

  const replay = simulateGrant({ expiresAt: NOW + 60_000, nonce: 'sim-replay' });
  verify(replay);
  throwsCode(() => verify(replay), 'TOKEN_REUSED');

  const timeout = simulateGrant({ expiresAt: NOW + 60_000, nonce: 'sim-timeout' });
  throwsCode(() => verify(timeout, simulateRequest({ timeoutMs: 6000 })), 'TOKEN_INVALID');
});

test('receipts sign the final agreed payloads', () => {
  const sourceSha256 = sha256Hex(RENDER_SOURCE);
  const artifactSha256 = sha256Hex('artifact');
  const renderFacts = renderReceiptFacts({
    format: 'svg',
    version: 'pdfTeX 1.0',
    sourceSha256,
    artifactSha256,
  });
  assert.deepEqual(renderFacts, {
    op: 'render',
    format: 'svg',
    version: 'pdfTeX 1.0',
    source_sha256: sourceSha256,
    artifact_sha256: artifactSha256,
  });
  const receipt = computeReceipt(SECRET, renderFacts);
  assert.equal(verifyReceipt(SECRET, renderFacts, receipt), true);
  assert.equal(
    receipt,
    signHmac(SECRET, {
      artifact_sha256: artifactSha256,
      format: 'svg',
      op: 'render',
      source_sha256: sourceSha256,
      version: 'pdfTeX 1.0',
    }),
  );
  assert.equal(verifyReceipt(SECRET, { ...renderFacts, version: 'other' }, receipt), false);

  const signals = [
    { name: 'v(vin)', values: [10] },
    { name: 'i(v1)', values: [-0.1] },
  ];
  const simulateReceiptFacts = simulationReceiptFacts({
    version: 'ngspice-42',
    netlistSha256: sha256Hex(NETLIST),
    signals,
  });
  assert.deepEqual(simulateReceiptFacts, {
    op: 'simulate',
    status: 'completed',
    version: 'ngspice-42',
    netlist_sha256: sha256Hex(NETLIST),
    signals: [
      { name: 'v(vin)', values: [10] },
      { name: 'i(v1)', values: [-0.1] },
    ],
  });
  const simulationReceipt = computeReceipt(SECRET, simulateReceiptFacts);
  assert.equal(verifyReceipt(SECRET, simulateReceiptFacts, simulationReceipt), true);
});

test('operating-point signals are validated before they reach a receipt', () => {
  assert.deepEqual(validateOperatingPointSignals([{ name: 'v(1)', values: [1] }]), [
    { name: 'v(1)', values: [1] },
  ]);
  throwsCode(() => validateOperatingPointSignals([]), 'RUNNER_BACKEND_FAILED');
  throwsCode(
    () => validateOperatingPointSignals([{ name: 'v(1)', values: [Number.NaN] }]),
    'RUNNER_BACKEND_FAILED',
  );
  throwsCode(
    () => validateOperatingPointSignals([{ name: 'v(1)', values: [1], extra: true }]),
    'RUNNER_BACKEND_FAILED',
  );
  throwsCode(
    () =>
      validateOperatingPointSignals([
        { name: 'v(1)', values: [1] },
        { name: 'v(1)', values: [2] },
      ]),
    'RUNNER_BACKEND_FAILED',
  );
});
