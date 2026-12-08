/**
 * Wire protocol and shared primitives for the standalone schematic runner.
 *
 * The runner is deliberately independent from the plugin: it accepts one
 * newline-delimited JSON request per line over a Unix socket and executes only
 * the fixed backend commands this plugin generates. Nothing in this module
 * spawns a process or reads a credential from a request.
 *
 * Grants are HMAC-SHA256 over canonical JSON:
 *   render   facts: {backend, expires_at, nonce, source_sha256, timeout_ms,
 *                    topology_fingerprint}
 *   simulate facts: {analysis, expires_at, netlist_sha256, nonce, timeout_ms,
 *                    topology_fingerprint}
 */
import { Buffer } from 'node:buffer';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export const RUNNER_PROTOCOL_VERSION = 'dsh-schematic-runner/1';
export const RUNNER_PROTOCOL = RUNNER_PROTOCOL_VERSION;
export const RUNNER_VERSION = '0.1.0';
/** The per-user directory keeps unrelated users out of the socket namespace. */
export function defaultSocketPath(env = process.env) {
  const uid = typeof process.getuid === 'function' ? process.getuid() : null;
  const configured = typeof env.XDG_RUNTIME_DIR === 'string' ? env.XDG_RUNTIME_DIR.trim() : '';
  const base = configured.startsWith('/') ? configured.replace(/\/+$/u, '') : '/tmp';
  const directory = uid === null ? 'dsh-schematic-runner' : `dsh-schematic-runner-${uid}`;
  return `${base}/${directory}/runner.sock`;
}

export const DEFAULT_SOCKET_PATH = defaultSocketPath();

// Keep these aligned with the plugin-side execution contract.
export const SOURCE_LIMIT_BYTES = 1_000_000;
export const NETLIST_LIMIT_BYTES = 64 * 1024;
export const ARTIFACT_LIMIT_BYTES = 8 * 1024 * 1024;
export const VERSION_LIMIT = 200;
export const TIMEOUT_MIN_MS = 100;
export const TIMEOUT_MAX_MS = 120_000;
export const MAX_GRANT_TTL_MS = 10 * 60 * 1000;
export const MAX_LINE_BYTES = 2 * 1024 * 1024;
export const MAX_ID_LENGTH = 128;
export const MAX_NONCE_LENGTH = 128;
export const MAX_SOCKET_PATH_BYTES = 100;

export const RENDER_BACKENDS = Object.freeze(['circuitikz', 'schemdraw']);
export const SIMULATION_ANALYSIS = Object.freeze(['op']);
export const SIMULATION_STATUS = 'completed';

/** Request field allowlists. `command`, `cwd` and `env` are never accepted. */
export const PING_REQUEST_FIELDS = Object.freeze(['id', 'op']);
export const RENDER_REQUEST_FIELDS = Object.freeze([
  'id',
  'op',
  'backend',
  'source',
  'timeout_ms',
  'grant',
]);
export const SIMULATE_REQUEST_FIELDS = Object.freeze([
  'id',
  'op',
  'analysis',
  'netlist',
  'timeout_ms',
  'grant',
]);
export const RENDER_GRANT_FIELDS = Object.freeze([
  'token',
  'backend',
  'expires_at',
  'nonce',
  'source_sha256',
  'timeout_ms',
  'topology_fingerprint',
]);
export const SIMULATE_GRANT_FIELDS = Object.freeze([
  'token',
  'analysis',
  'expires_at',
  'netlist_sha256',
  'nonce',
  'timeout_ms',
  'topology_fingerprint',
]);
export const FORBIDDEN_CONTROL_FIELDS = Object.freeze([
  'command',
  'argv',
  'args',
  'cwd',
  'env',
  'executable',
  'shell',
  'runner',
]);

/** Stable wire error codes. Every failure maps into this set. */
export const RUNNER_WIRE_ERROR_CODES = Object.freeze([
  'RUNNER_DENIED',
  'TOKEN_INVALID',
  'TOKEN_REUSED',
  'TOKEN_EXPIRED',
  'SOURCE_MISMATCH',
  'NETLIST_MISMATCH',
  'RUNNER_REQUEST_INVALID',
  'RUNNER_BACKEND_FAILED',
]);

export class RunnerError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'RunnerError';
    this.code = code;
  }
}

export function fail(code, message) {
  throw new RunnerError(code, message);
}

export function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/** Deterministic JSON with recursively sorted object keys (same as core). */
export function canonicalJson(value) {
  return JSON.stringify(sortKeys(value));
}

function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, sortKeys(value[key])]),
    );
  }
  return value;
}

/** SHA-256 hex over UTF-8 text or raw bytes. */
export function sha256Hex(value) {
  const hash = createHash('sha256');
  hash.update(typeof value === 'string' ? Buffer.from(value, 'utf8') : value);
  return hash.digest('hex');
}

export function isSha256Hex(value) {
  return typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value);
}

export function isVersionText(value) {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.length <= VERSION_LIMIT &&
    ![...value].some((character) => {
      const code = character.codePointAt(0);
      return code < 32 || code === 127;
    })
  );
}

export function isTimeoutMs(value) {
  return Number.isSafeInteger(value) && value >= TIMEOUT_MIN_MS && value <= TIMEOUT_MAX_MS;
}

export function isNonce(value) {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= MAX_NONCE_LENGTH &&
    ![...value].some((character) => {
      const code = character.codePointAt(0);
      return code <= 32 || code === 127;
    })
  );
}

export function isRequestId(value) {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= MAX_ID_LENGTH &&
    ![...value].some((character) => {
      const code = character.codePointAt(0);
      return code < 32 || code === 127;
    })
  );
}

function assertExpiry(expiresAt) {
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= 0)
    fail('TOKEN_INVALID', 'grant expires_at is invalid');
}
function assertTopology(topologyFingerprint) {
  if (!isSha256Hex(topologyFingerprint))
    fail('TOKEN_INVALID', 'grant topology_fingerprint is invalid');
}
function assertTimeout(timeoutMs) {
  if (!isTimeoutMs(timeoutMs)) fail('TOKEN_INVALID', 'grant timeout_ms is invalid');
}
function assertNonce(nonce) {
  if (!isNonce(nonce)) fail('TOKEN_INVALID', 'grant nonce is invalid');
}

/** Canonical render grant facts signed by the plugin. */
export function buildRenderGrantFacts({
  backend,
  expiresAt,
  nonce,
  sourceSha256,
  timeoutMs,
  topologyFingerprint,
}) {
  if (typeof backend !== 'string' || backend.length === 0 || backend.length > 64)
    fail('TOKEN_INVALID', 'grant backend is invalid');
  assertExpiry(expiresAt);
  assertNonce(nonce);
  if (!isSha256Hex(sourceSha256)) fail('TOKEN_INVALID', 'grant source_sha256 is invalid');
  assertTimeout(timeoutMs);
  assertTopology(topologyFingerprint);
  return Object.freeze({
    backend,
    expires_at: expiresAt,
    nonce,
    source_sha256: sourceSha256,
    timeout_ms: timeoutMs,
    topology_fingerprint: topologyFingerprint,
  });
}

/** Canonical simulate grant facts signed by the plugin. */
export function buildSimulateGrantFacts({
  analysis,
  expiresAt,
  netlistSha256,
  nonce,
  timeoutMs,
  topologyFingerprint,
}) {
  if (!SIMULATION_ANALYSIS.includes(analysis)) fail('TOKEN_INVALID', 'grant analysis is invalid');
  assertExpiry(expiresAt);
  assertNonce(nonce);
  if (!isSha256Hex(netlistSha256)) fail('TOKEN_INVALID', 'grant netlist_sha256 is invalid');
  assertTimeout(timeoutMs);
  assertTopology(topologyFingerprint);
  return Object.freeze({
    analysis,
    expires_at: expiresAt,
    netlist_sha256: netlistSha256,
    nonce,
    timeout_ms: timeoutMs,
    topology_fingerprint: topologyFingerprint,
  });
}

/** Normalize the environment secret to raw UTF-8 key bytes. */
export function toSecretKey(secret) {
  const key = Buffer.isBuffer(secret)
    ? secret
    : typeof secret === 'string'
      ? Buffer.from(secret, 'utf8')
      : null;
  if (!key || key.length < 32)
    fail('RUNNER_REQUEST_INVALID', 'runner secret must be at least 32 UTF-8 bytes');
  return key;
}

/** HMAC-SHA256 hex over canonical JSON, keyed by the UTF-8 secret. */
export function signHmac(secret, value) {
  return createHmac('sha256', toSecretKey(secret))
    .update(canonicalJson(value), 'utf8')
    .digest('hex');
}

export function verifyHmac(secret, value, token) {
  if (!isSha256Hex(token)) return false;
  const expected = signHmac(secret, value);
  const left = Buffer.from(expected, 'hex');
  const right = Buffer.from(token, 'hex');
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Receipt payload for render: op + format + version + both digests. */
export function renderReceiptFacts({ format, version, sourceSha256, artifactSha256 }) {
  if (format !== 'svg') fail('RUNNER_REQUEST_INVALID', 'render receipt format is invalid');
  if (!isSha256Hex(sourceSha256))
    fail('RUNNER_REQUEST_INVALID', 'render receipt source digest is invalid');
  if (!isSha256Hex(artifactSha256))
    fail('RUNNER_REQUEST_INVALID', 'render receipt artifact digest is invalid');
  if (!isVersionText(version)) fail('RUNNER_REQUEST_INVALID', 'render receipt version is invalid');
  return Object.freeze({
    op: 'render',
    format,
    version,
    source_sha256: sourceSha256,
    artifact_sha256: artifactSha256,
  });
}

/** Receipt payload for simulate: op + status + version + netlist hash + signals. */
export function simulationReceiptFacts({ version, netlistSha256, signals }) {
  if (!isSha256Hex(netlistSha256))
    fail('RUNNER_REQUEST_INVALID', 'simulation receipt netlist digest is invalid');
  if (!isVersionText(version))
    fail('RUNNER_REQUEST_INVALID', 'simulation receipt version is invalid');
  return Object.freeze({
    op: 'simulate',
    status: SIMULATION_STATUS,
    version,
    netlist_sha256: netlistSha256,
    signals: validateOperatingPointSignals(signals),
  });
}

export function computeReceipt(secret, facts) {
  return signHmac(secret, facts);
}

export function verifyReceipt(secret, facts, receipt) {
  return verifyHmac(secret, facts, receipt);
}

const SIGNAL_NAME = /^[A-Za-z_][A-Za-z0-9_.()#-]*$/u;

/** Validate and normalize a fixed operating-point signal list. */
export function validateOperatingPointSignals(signals) {
  if (!Array.isArray(signals) || signals.length === 0)
    fail('RUNNER_BACKEND_FAILED', 'simulation produced no operating-point signals');
  if (signals.length > 256) fail('RUNNER_BACKEND_FAILED', 'simulation produced too many signals');
  const seen = new Set();
  let samples = 0;
  return signals.map((signal) => {
    if (!isPlainObject(signal))
      fail('RUNNER_BACKEND_FAILED', 'simulation signal must be an object');
    for (const key of Object.keys(signal)) {
      if (key !== 'name' && key !== 'values')
        fail('RUNNER_BACKEND_FAILED', `simulation signal has an unexpected field "${key}"`);
    }
    if (
      typeof signal.name !== 'string' ||
      signal.name.length === 0 ||
      signal.name.length > 128 ||
      !SIGNAL_NAME.test(signal.name)
    )
      fail('RUNNER_BACKEND_FAILED', 'simulation signal name is invalid');
    if (seen.has(signal.name)) fail('RUNNER_BACKEND_FAILED', 'duplicate simulation signal name');
    seen.add(signal.name);
    if (!Array.isArray(signal.values) || signal.values.length !== 1)
      fail('RUNNER_BACKEND_FAILED', 'operating-point signals must have exactly one value');
    if (!Number.isFinite(signal.values[0]))
      fail('RUNNER_BACKEND_FAILED', 'simulation signal value is not finite');
    samples += 1;
    if (samples > 1_000_000)
      fail('RUNNER_BACKEND_FAILED', 'simulation sample count exceeds the limit');
    return Object.freeze({ name: signal.name, values: Object.freeze([signal.values[0]]) });
  });
}

/**
 * Read the shared secret from the environment. The exact string (no trimming)
 * is the HMAC key, matching the plugin-side client.
 */
export function parseRunnerSecret(value) {
  if (typeof value !== 'string' || value.length === 0)
    fail('RUNNER_REQUEST_INVALID', 'DSH_SCHEMATIC_RUNNER_SECRET is required');
  toSecretKey(value);
  return value;
}

/**
 * Parse the socket path. An unset variable uses the documented default; an
 * explicitly empty value is a configuration error rather than a silent default.
 */
export function parseSocketPath(value, { env = process.env } = {}) {
  if (value === undefined) return defaultSocketPath(env);
  if (typeof value !== 'string' || value.trim().length === 0)
    fail('RUNNER_REQUEST_INVALID', 'DSH_SCHEMATIC_RUNNER_SOCKET must not be empty');
  const path = value.trim();
  if (!path.startsWith('/') || path.includes('\u0000'))
    fail('RUNNER_REQUEST_INVALID', 'DSH_SCHEMATIC_RUNNER_SOCKET must be an absolute Unix path');
  if (Buffer.byteLength(path, 'utf8') > MAX_SOCKET_PATH_BYTES)
    fail('RUNNER_REQUEST_INVALID', 'DSH_SCHEMATIC_RUNNER_SOCKET is too long for a Unix socket');
  return path;
}
