/**
 * One-time grant verification and replay protection.
 *
 * The plugin signs canonical grant facts with the operator secret. Render and
 * simulate use distinct fact schemas, so there is no cross-operation field
 * confusion: a render grant can never be replayed as a simulation grant. The
 * runner verifies signature, expiry and request binding, then marks the nonce
 * used before any backend command starts.
 *
 * The signed `topology_fingerprint` is not compared against a locally computed
 * topology: the runner has no IR. The Host binds it when issuing the grant and
 * compares it with the generated source/report before dispatching.
 */
import {
  buildRenderGrantFacts,
  buildSimulateGrantFacts,
  fail,
  isNonce,
  isPlainObject,
  isSha256Hex,
  isTimeoutMs,
  MAX_GRANT_TTL_MS,
  RENDER_GRANT_FIELDS,
  SIMULATION_ANALYSIS,
  SIMULATE_GRANT_FIELDS,
  verifyHmac,
} from './protocol.js';

const RENDER_KEYS = new Set(RENDER_GRANT_FIELDS);
const SIMULATE_KEYS = new Set(SIMULATE_GRANT_FIELDS);

/**
 * Bounded in-memory nonce registry. Expired nonces are pruned only when the
 * registry approaches capacity, so normal operation stays O(1) per request.
 */
export function createNonceRegistry({ now = Date.now, maxEntries = 100_000 } = {}) {
  if (typeof now !== 'function') fail('RUNNER_REQUEST_INVALID', 'nonce clock must be a function');
  if (!Number.isSafeInteger(maxEntries) || maxEntries < 1)
    fail('RUNNER_REQUEST_INVALID', 'nonce registry capacity is invalid');
  const used = new Map();

  function pruneExpiredAt(instant) {
    for (const [nonce, expiresAt] of used) {
      if (expiresAt <= instant) used.delete(nonce);
    }
  }

  return Object.freeze({
    /** Atomically claim a nonce; false means it was already used or reserved. */
    acquire(nonce, expiresAt) {
      if (used.size >= maxEntries) {
        pruneExpiredAt(now());
        if (used.size >= maxEntries) fail('RUNNER_DENIED', 'runner nonce registry is at capacity');
      }
      if (used.has(nonce)) return false;
      used.set(nonce, expiresAt);
      return true;
    },
    has(nonce) {
      return used.has(nonce);
    },
    get size() {
      return used.size;
    },
    clear() {
      used.clear();
    },
  });
}

function requireGrant(grant, op) {
  if (grant === undefined) fail('RUNNER_DENIED', 'request requires an execution grant');
  if (!isPlainObject(grant)) fail('TOKEN_INVALID', 'execution grant must be an object');
  const allowed = op === 'render' ? RENDER_KEYS : SIMULATE_KEYS;
  const required = op === 'render' ? RENDER_GRANT_FIELDS : SIMULATE_GRANT_FIELDS;
  for (const key of Object.keys(grant)) {
    if (!allowed.has(key))
      fail('TOKEN_INVALID', `execution grant has an unexpected field "${key}"`);
  }
  for (const key of required) {
    if (!Object.hasOwn(grant, key)) fail('TOKEN_INVALID', `execution grant is missing "${key}"`);
  }
  if (!isSha256Hex(grant.token)) fail('TOKEN_INVALID', 'execution grant token is invalid');
  if (!isNonce(grant.nonce)) fail('TOKEN_INVALID', 'execution grant nonce is invalid');
  if (!Number.isSafeInteger(grant.expires_at) || grant.expires_at <= 0)
    fail('TOKEN_INVALID', 'execution grant expires_at is invalid');
  if (!isSha256Hex(grant.topology_fingerprint))
    fail('TOKEN_INVALID', 'execution grant topology_fingerprint is invalid');
  if (!isTimeoutMs(grant.timeout_ms))
    fail('TOKEN_INVALID', 'execution grant timeout_ms is invalid');
  if (op === 'render') {
    if (
      typeof grant.backend !== 'string' ||
      grant.backend.length === 0 ||
      grant.backend.length > 64
    )
      fail('TOKEN_INVALID', 'execution grant backend is invalid');
    if (!isSha256Hex(grant.source_sha256))
      fail('TOKEN_INVALID', 'execution grant source_sha256 is invalid');
  } else {
    if (!SIMULATION_ANALYSIS.includes(grant.analysis))
      fail('TOKEN_INVALID', 'execution grant analysis is invalid');
    if (!isSha256Hex(grant.netlist_sha256))
      fail('TOKEN_INVALID', 'execution grant netlist_sha256 is invalid');
  }
}

/**
 * Verify a grant against the concrete request and mark its nonce consumed.
 *
 * @param {{
 *   secret: string|Buffer,
 *   grant: object,
 *   request: object,
 *   registry: ReturnType<typeof createNonceRegistry>,
 *   now?: () => number,
 * }} options
 * @returns {object} the verified canonical facts
 */
export function verifyGrant({ secret, grant, request, registry, now = Date.now }) {
  if (!isPlainObject(request)) fail('RUNNER_REQUEST_INVALID', 'request binding is invalid');
  const { op } = request;
  if (op !== 'render' && op !== 'simulate')
    fail('RUNNER_REQUEST_INVALID', 'grant request op must be render or simulate');
  requireGrant(grant, op);

  const facts =
    op === 'render'
      ? buildRenderGrantFacts({
          backend: grant.backend,
          expiresAt: grant.expires_at,
          nonce: grant.nonce,
          sourceSha256: grant.source_sha256,
          timeoutMs: grant.timeout_ms,
          topologyFingerprint: grant.topology_fingerprint,
        })
      : buildSimulateGrantFacts({
          analysis: grant.analysis,
          expiresAt: grant.expires_at,
          netlistSha256: grant.netlist_sha256,
          nonce: grant.nonce,
          timeoutMs: grant.timeout_ms,
          topologyFingerprint: grant.topology_fingerprint,
        });

  if (!verifyHmac(secret, facts, grant.token))
    fail('TOKEN_INVALID', 'execution grant signature is invalid');

  const instant = now();
  if (grant.expires_at <= instant) fail('TOKEN_EXPIRED', 'execution grant has expired');
  if (grant.expires_at > instant + MAX_GRANT_TTL_MS)
    fail('TOKEN_INVALID', 'execution grant expiry exceeds the allowed lifetime');

  if (op === 'render') {
    if (grant.backend !== request.backend)
      fail('TOKEN_INVALID', 'execution grant backend does not match the request');
    if (grant.timeout_ms !== request.timeoutMs)
      fail('TOKEN_INVALID', 'execution grant timeout_ms does not match the request');
    if (grant.source_sha256 !== request.sourceSha256)
      fail('SOURCE_MISMATCH', 'execution grant source hash does not match the request');
  } else {
    if (grant.analysis !== request.analysis)
      fail('TOKEN_INVALID', 'execution grant analysis does not match the request');
    if (grant.timeout_ms !== request.timeoutMs)
      fail('TOKEN_INVALID', 'execution grant timeout_ms does not match the request');
    if (grant.netlist_sha256 !== request.netlistSha256)
      fail('NETLIST_MISMATCH', 'execution grant netlist hash does not match the request');
  }

  if (!registry.acquire(grant.nonce, grant.expires_at))
    fail('TOKEN_REUSED', 'execution grant has already been used');
  return facts;
}
