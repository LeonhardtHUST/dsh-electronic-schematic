/**
 * Client for the independent schematic runner.
 *
 * The runner is a separate operator-managed process reached over a Unix socket
 * with newline-delimited JSON. This module never spawns a backend and never
 * falls back to bubblewrap or direct execution: a missing socket/secret, an
 * unreachable runner, a bad hash, or an unverifiable receipt all fail closed.
 *
 * Trust model: the Host and the runner share one HMAC-SHA256 secret read from
 * `DSH_SCHEMATIC_RUNNER_SECRET` (UTF-8 bytes, never persisted in the profile).
 * The Host signs one-shot grants; the runner signs response receipts. Both
 * sides canonicalize with the same recursive key ordering, so any changed field
 * breaks verification.
 */
import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import net from 'node:net';
// The wire contract is shared with the runner implementation so canonical JSON,
// the protocol string and grant field sets cannot drift between the two sides.
import {
  RENDER_GRANT_FIELDS,
  RUNNER_PROTOCOL_VERSION,
  RUNNER_WIRE_ERROR_CODES,
  SIMULATE_GRANT_FIELDS,
  canonicalJson,
} from '../runner/protocol.js';

export const RUNNER_PROTOCOL = RUNNER_PROTOCOL_VERSION;
export const RUNNER_SOCKET_ENV = 'DSH_SCHEMATIC_RUNNER_SOCKET';
export const RUNNER_SECRET_ENV = 'DSH_SCHEMATIC_RUNNER_SECRET';
export const GRANT_TTL_MS = 120_000;
export { RENDER_GRANT_FIELDS };
export const SIMULATION_GRANT_FIELDS = SIMULATE_GRANT_FIELDS;

const HEX_64 = /^[a-f0-9]{64}$/u;
const NONCE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const MIN_SECRET_LENGTH = 32;
const MAX_RESPONSE_BYTES = 16 * 1024 * 1024;
const HEALTH_TIMEOUT_MS = 2000;
const DEFAULT_TIMEOUT_MS = 30_000;
const TIMEOUT_GRACE_MS = 5000;
const MIN_TIMEOUT_MS = 100;
const MAX_TIMEOUT_MS = 120_000;
const VERSION_LIMIT = 200;

/** Stable codes the runner may return; anything else is a generic failure. */
const RUNNER_PASSTHROUGH_CODES = new Set(RUNNER_WIRE_ERROR_CODES);

export class RunnerClientError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = 'RunnerClientError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

const fail = (code, message, details) => {
  throw new RunnerClientError(code, message, details);
};

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function sha256Hex(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function hmacHex(secret, text) {
  return createHmac('sha256', secret).update(text, 'utf8').digest('hex');
}

function safeEqualHex(expected, received) {
  if (typeof expected !== 'string' || typeof received !== 'string') return false;
  if (!HEX_64.test(expected) || !HEX_64.test(received)) return false;
  try {
    return timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(received, 'hex'));
  } catch {
    return false;
  }
}

/** Facts signed by a grant: every field except the token itself. */
export function grantFacts(grant) {
  const { token: _token, ...facts } = grant;
  return facts;
}

/** Sign a complete grant object (facts plus token) with the shared secret. */
export function signGrant(secret, facts) {
  if (typeof secret !== 'string' || secret === '')
    fail('RUNNER_UNAVAILABLE', `runner secret is not configured (${RUNNER_SECRET_ENV})`);
  if (!isRecord(facts)) fail('RUNNER_REQUEST_INVALID', 'grant facts must be an object');
  return hmacHex(secret, canonicalJson(facts));
}

/**
 * Build one one-shot grant. `facts` must already contain the binding fields
 * (backend/source hash or analysis/netlist hash, timeout and topology) and must
 * not contain `token`, `nonce`, or `expires_at`.
 */
export function issueGrant({ secret, facts, now = Date.now(), ttlMs = GRANT_TTL_MS }) {
  if (!isRecord(facts)) fail('RUNNER_REQUEST_INVALID', 'grant facts must be an object');
  for (const field of ['token', 'nonce', 'expires_at']) {
    if (Object.hasOwn(facts, field))
      fail('RUNNER_REQUEST_INVALID', `grant facts must not carry ${field}`);
  }
  const nonce = randomUUID();
  const expires_at = now + ttlMs;
  const complete = { ...facts, nonce, expires_at };
  return { ...complete, token: signGrant(secret, complete) };
}

/** Constant-time check of a complete grant object against the shared secret. */
export function verifyGrantSignature(secret, grant) {
  if (typeof secret !== 'string' || secret === '')
    fail('RUNNER_UNAVAILABLE', `runner secret is not configured (${RUNNER_SECRET_ENV})`);
  if (!isRecord(grant)) return false;
  if (!HEX_64.test(grant.token ?? '')) return false;
  return safeEqualHex(signGrant(secret, grantFacts(grant)), grant.token);
}

function stringValue(value) {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : '';
}

/** The secret is the exact environment string: the runner uses the same bytes. */
function secretValue(value) {
  return typeof value === 'string' && value.length > 0 ? value : '';
}

/** Resolve the configured endpoint. The secret is kept internal. */
function endpoint({ env, readConfig }) {
  const envSocket = stringValue(env?.[RUNNER_SOCKET_ENV]);
  let configSocket = '';
  try {
    configSocket = stringValue(readConfig?.()?.runnerSocket);
  } catch {
    configSocket = '';
  }
  const socket = envSocket || configSocket;
  const secret = secretValue(env?.[RUNNER_SECRET_ENV]);
  return {
    socket,
    socket_source: envSocket ? 'env' : configSocket ? 'config' : 'unset',
    secret,
    configured: socket !== '' && secret !== '',
  };
}

/** Public, secret-free description of the configured runner. */
export function describeRunnerEndpoint(options = {}) {
  const resolved = endpoint({ env: options.env ?? process.env, readConfig: options.readConfig });
  return {
    configured: resolved.configured,
    socket_configured: resolved.socket !== '',
    socket_source: resolved.socket_source,
    secret_configured: resolved.secret !== '',
    protocol: RUNNER_PROTOCOL,
    grant_ttl_ms: GRANT_TTL_MS,
  };
}

function requireSecret(resolved) {
  if (resolved.secret === '')
    fail('RUNNER_UNAVAILABLE', `runner secret is not configured (${RUNNER_SECRET_ENV})`);
  if (Buffer.byteLength(resolved.secret, 'utf8') < MIN_SECRET_LENGTH)
    fail('RUNNER_UNAVAILABLE', `runner secret is shorter than ${MIN_SECRET_LENGTH} UTF-8 bytes`);
  return resolved.secret;
}

function requireSocket(resolved) {
  if (resolved.socket === '')
    fail(
      'RUNNER_UNAVAILABLE',
      `runner socket is not configured (${RUNNER_SOCKET_ENV} or runnerSocket)`,
    );
  return resolved.socket;
}

function abortedError() {
  const error = new Error('runner request aborted');
  error.name = 'AbortError';
  error.code = 'ABORT_ERR';
  return error;
}

/** One NDJSON exchange over one short-lived Unix socket connection. */
function exchange({ socketPath, payload, timeoutMs, signal }) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let sent = false;
    let timer = null;
    let socket;
    let buffer = '';
    let received = 0;
    const cleanup = () => {
      if (timer !== null) clearTimeout(timer);
      signal?.removeEventListener?.('abort', onAbort);
    };
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      cleanup();
      try {
        socket?.destroy();
      } catch {
        // A closed connection must not replace the result.
      }
      fn(value);
    };
    const unavailable = (reason) =>
      new RunnerClientError('RUNNER_UNAVAILABLE', `runner is unavailable: ${reason}`);
    const onAbort = () => finish(reject, abortedError());
    try {
      socket = net.connect({ path: socketPath });
    } catch (error) {
      reject(unavailable(error?.code ?? 'connect-error'));
      return;
    }
    socket.setEncoding('utf8');
    timer = setTimeout(
      () =>
        finish(
          reject,
          new RunnerClientError('RUNNER_TIMEOUT', `runner did not answer within ${timeoutMs} ms`),
        ),
      timeoutMs,
    );
    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }
    socket.on('connect', () => {
      sent = true;
      try {
        socket.write(`${JSON.stringify(payload)}\n`);
      } catch {
        finish(reject, new RunnerClientError('RUNNER_REQUEST_FAILED', 'runner write failed'));
      }
    });
    socket.on('data', (chunk) => {
      buffer += chunk;
      received += Buffer.byteLength(chunk, 'utf8');
      if (received > MAX_RESPONSE_BYTES) {
        finish(
          reject,
          new RunnerClientError(
            'RUNNER_RESPONSE_INVALID',
            'runner response exceeds the size limit',
          ),
        );
        return;
      }
      const newline = buffer.indexOf('\n');
      if (newline === -1) return;
      let parsed;
      try {
        parsed = JSON.parse(buffer.slice(0, newline));
      } catch {
        finish(
          reject,
          new RunnerClientError('RUNNER_RESPONSE_INVALID', 'runner response is not valid JSON'),
        );
        return;
      }
      finish(resolve, parsed);
    });
    socket.on('error', (error) => {
      const code = error?.code ?? 'runner-error';
      if (!sent || ['ENOENT', 'ECONNREFUSED', 'EACCES', 'EPERM', 'ENOTSOCK'].includes(code)) {
        finish(reject, unavailable(code));
        return;
      }
      finish(
        reject,
        new RunnerClientError('RUNNER_REQUEST_FAILED', `runner request failed: ${code}`),
      );
    });
    socket.on('close', () => {
      if (settled) return;
      finish(
        reject,
        sent
          ? new RunnerClientError(
              'RUNNER_REQUEST_FAILED',
              'runner closed the connection without a response',
            )
          : unavailable('connection closed before the request was sent'),
      );
    });
  });
}

function safeMessage(value) {
  const text = typeof value === 'string' ? value.trim() : '';
  const cleaned = [...text]
    .filter((character) => {
      const code = character.codePointAt(0);
      return code >= 32 && code !== 127;
    })
    .join('');
  return cleaned.slice(0, 300) || 'runner refused the request';
}

function runnerError(response) {
  const raw = isRecord(response.error) ? response.error : {};
  const code =
    typeof raw.code === 'string' && RUNNER_PASSTHROUGH_CODES.has(raw.code)
      ? raw.code
      : 'RUNNER_REQUEST_FAILED';
  return new RunnerClientError(code, safeMessage(raw.message));
}

/** Receipt facts are the runner-visible result fields, not the whole response. */
function renderReceiptFacts(response) {
  return {
    op: 'render',
    format: response.format,
    version: response.version,
    source_sha256: response.source_sha256,
    artifact_sha256: response.artifact_sha256,
  };
}

function simulateReceiptFacts(response) {
  return {
    op: 'simulate',
    status: response.status,
    version: response.version,
    netlist_sha256: response.netlist_sha256,
    signals: response.signals,
  };
}

function verifyReceipt(secret, facts, receipt) {
  if (!HEX_64.test(typeof receipt === 'string' ? receipt : '')) return false;
  return safeEqualHex(hmacHex(secret, canonicalJson(facts)), receipt);
}

function validateTimeout(timeoutMs) {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < MIN_TIMEOUT_MS || timeoutMs > MAX_TIMEOUT_MS)
    fail(
      'RUNNER_REQUEST_INVALID',
      `timeoutMs must be an integer between ${MIN_TIMEOUT_MS} and ${MAX_TIMEOUT_MS}`,
    );
  return timeoutMs;
}

function requireGrantObject(grant) {
  if (!isRecord(grant))
    fail(
      'RUNNER_REQUEST_INVALID',
      'runner request requires the grant object from confirm_execution',
    );
  return grant;
}

/**
 * Create one runner client.
 * @param {{env?: NodeJS.ProcessEnv, readConfig?: () => object, now?: () => number}} options
 */
export function createRunnerClient({
  env = process.env,
  readConfig = () => ({}),
  now = Date.now,
  timeoutGraceMs = TIMEOUT_GRACE_MS,
} = {}) {
  const resolve = () => endpoint({ env, readConfig });

  function describe() {
    return describeRunnerEndpoint({ env, readConfig });
  }

  function configured() {
    return resolve().configured;
  }

  function issue(facts, { ttlMs = GRANT_TTL_MS } = {}) {
    const resolved = resolve();
    return issueGrant({ secret: requireSecret(resolved), facts, now: now(), ttlMs });
  }

  function verify(grant) {
    const resolved = resolve();
    return verifyGrantSignature(requireSecret(resolved), grant);
  }

  async function request(payload, { timeoutMs = DEFAULT_TIMEOUT_MS, signal } = {}) {
    const resolved = resolve();
    const socket = requireSocket(resolved);
    const secret = requireSecret(resolved);
    const id = randomUUID();
    const body = { id, ...payload };
    const response = await exchange({
      socketPath: socket,
      payload: body,
      timeoutMs: timeoutMs + timeoutGraceMs,
      signal,
    });
    if (!isRecord(response))
      fail('RUNNER_RESPONSE_INVALID', 'runner response must be a JSON object');
    if (response.id !== id)
      fail('RUNNER_RESPONSE_INVALID', 'runner response id does not match the request');
    if (response.ok !== true) throw runnerError(response);
    return { response, secret };
  }

  async function health({ signal, timeoutMs = HEALTH_TIMEOUT_MS } = {}) {
    const resolved = resolve();
    requireSocket(resolved);
    requireSecret(resolved);
    const { response } = await request({ op: 'ping' }, { timeoutMs, signal });
    if (response.protocol !== undefined && response.protocol !== RUNNER_PROTOCOL)
      fail('RUNNER_RESPONSE_INVALID', 'runner protocol does not match the plugin protocol');
    return {
      ok: true,
      protocol: typeof response.protocol === 'string' ? response.protocol : null,
      version:
        typeof response.version === 'string' ? response.version.trim().slice(0, VERSION_LIMIT) : '',
    };
  }

  async function render({ backend, source, timeoutMs, grant, signal } = {}) {
    if (backend !== 'circuitikz' && backend !== 'schemdraw')
      fail('RUNNER_REQUEST_INVALID', 'runner backend must be circuitikz or schemdraw');
    if (typeof source !== 'string' || source === '')
      fail('RUNNER_REQUEST_INVALID', 'runner source must be a non-empty string');
    validateTimeout(timeoutMs ?? DEFAULT_TIMEOUT_MS);
    requireGrantObject(grant);
    const { response, secret } = await request(
      { op: 'render', backend, source, timeout_ms: timeoutMs ?? DEFAULT_TIMEOUT_MS, grant },
      { timeoutMs, signal },
    );
    const sourceSha = sha256Hex(Buffer.from(source, 'utf8'));
    if (response.source_sha256 !== sourceSha)
      fail('RUNNER_SOURCE_MISMATCH', 'runner rendered different source bytes than requested');
    if (typeof response.format !== 'string' || !['pdf', 'png', 'svg'].includes(response.format))
      fail('RUNNER_RESPONSE_INVALID', 'runner returned an unsupported artifact format');
    if (typeof response.version !== 'string' || response.version.trim() === '')
      fail('RUNNER_RESPONSE_INVALID', 'runner must report a non-empty backend version');
    if (response.version.length > VERSION_LIMIT)
      fail('RUNNER_RESPONSE_INVALID', 'runner version exceeds the limit');
    if (typeof response.artifact_base64 !== 'string' || response.artifact_base64 === '')
      fail('RUNNER_RESPONSE_INVALID', 'runner response is missing the artifact');
    const artifact = Buffer.from(response.artifact_base64, 'base64');
    if (artifact.byteLength === 0) fail('RUNNER_RESPONSE_INVALID', 'runner artifact is empty');
    const artifactSha = sha256Hex(artifact);
    if (response.artifact_sha256 !== artifactSha)
      fail('RUNNER_ARTIFACT_MISMATCH', 'runner artifact does not match artifact_sha256');
    if (!verifyReceipt(secret, renderReceiptFacts(response), response.receipt))
      fail('RUNNER_RECEIPT_INVALID', 'runner receipt does not verify');
    return {
      format: response.format,
      artifact,
      version: response.version.trim(),
      source_sha256: sourceSha,
      artifact_sha256: artifactSha,
    };
  }

  async function simulate({ analysis, netlist, netlist_sha256, timeoutMs, grant, signal } = {}) {
    if (analysis !== 'op') fail('RUNNER_REQUEST_INVALID', 'runner simulation analysis must be op');
    if (typeof netlist !== 'string' || netlist.trim() === '')
      fail('RUNNER_REQUEST_INVALID', 'runner netlist must be a non-empty string');
    const netlistSha = sha256Hex(Buffer.from(netlist, 'utf8'));
    const declared = netlist_sha256 ?? netlistSha;
    if (!HEX_64.test(declared) || declared !== netlistSha)
      fail('RUNNER_REQUEST_INVALID', 'netlist does not match netlist_sha256');
    validateTimeout(timeoutMs ?? DEFAULT_TIMEOUT_MS);
    requireGrantObject(grant);
    const { response, secret } = await request(
      { op: 'simulate', analysis, netlist, timeout_ms: timeoutMs ?? DEFAULT_TIMEOUT_MS, grant },
      { timeoutMs, signal },
    );
    if (response.netlist_sha256 !== netlistSha)
      fail('RUNNER_NETLIST_MISMATCH', 'runner simulated a different netlist than requested');
    if (response.analysis !== analysis)
      fail('RUNNER_RESPONSE_INVALID', 'runner response analysis does not match the request');
    if (response.status !== 'completed')
      fail('RUNNER_RESPONSE_INVALID', 'runner simulation did not complete');
    if (typeof response.version !== 'string' || response.version.trim() === '')
      fail('RUNNER_RESPONSE_INVALID', 'runner must report a non-empty simulator version');
    if (!Array.isArray(response.signals) || response.signals.length === 0)
      fail('RUNNER_RESPONSE_INVALID', 'runner returned no simulation signals');
    if (!verifyReceipt(secret, simulateReceiptFacts(response), response.receipt))
      fail('RUNNER_RECEIPT_INVALID', 'runner receipt does not verify');
    return {
      status: 'completed',
      version: response.version.trim(),
      signals: response.signals,
      ...(response.time === undefined ? {} : { time: response.time }),
    };
  }

  return { describe, configured, health, render, simulate, issueGrant: issue, verifyGrant: verify };
}

export { NONCE as RUNNER_NONCE_PATTERN, HEX_64 as RUNNER_HEX_PATTERN };
