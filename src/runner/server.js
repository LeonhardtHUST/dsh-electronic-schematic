/**
 * NDJSON-over-Unix-socket server for the standalone schematic runner.
 *
 * One request per line. The server validates the request allowlist, verifies
 * the one-time grant, executes exactly one fixed backend operation, validates
 * the result, and returns a signed receipt. It never reads credentials from a
 * request and never falls back to direct execution when sandboxing is missing.
 */
import { Buffer } from 'node:buffer';
import { chmodSync, lstatSync, mkdirSync, unlinkSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import { dirname } from 'node:path';
import { createNonceRegistry, verifyGrant } from './auth.js';
import {
  computeReceipt,
  fail,
  FORBIDDEN_CONTROL_FIELDS,
  isPlainObject,
  isRequestId,
  isTimeoutMs,
  isVersionText,
  MAX_LINE_BYTES,
  NETLIST_LIMIT_BYTES,
  parseSocketPath,
  PING_REQUEST_FIELDS,
  RENDER_BACKENDS,
  RENDER_REQUEST_FIELDS,
  renderReceiptFacts,
  RUNNER_PROTOCOL_VERSION,
  RUNNER_VERSION,
  RUNNER_WIRE_ERROR_CODES,
  RunnerError,
  sha256Hex,
  SIMULATE_REQUEST_FIELDS,
  SIMULATION_ANALYSIS,
  SIMULATION_STATUS,
  simulationReceiptFacts,
  SOURCE_LIMIT_BYTES,
  toSecretKey,
  validateOperatingPointSignals,
} from './protocol.js';
import { validateArtifactBuffer } from './sandbox.js';

const PING_KEYS = new Set(PING_REQUEST_FIELDS);
const RENDER_KEYS = new Set(RENDER_REQUEST_FIELDS);
const SIMULATE_KEYS = new Set(SIMULATE_REQUEST_FIELDS);
const CONTROL_KEYS = new Set(FORBIDDEN_CONTROL_FIELDS);
const WIRE_CODES = new Set(RUNNER_WIRE_ERROR_CODES);

export const DEFAULT_MAX_CONNECTIONS = 16;
export const DEFAULT_MAX_QUEUED_LINES = 8;

/**
 * Validate the request allowlist and normalize the operation. Request fields
 * such as `command`, `cwd` and `env` are rejected even when an operator adds
 * them to an otherwise valid request.
 */
export function validateRunnerRequest(value) {
  if (!isPlainObject(value)) fail('RUNNER_REQUEST_INVALID', 'request must be a JSON object');
  if (!isRequestId(value.id))
    fail('RUNNER_REQUEST_INVALID', 'request id must be a non-empty printable string');
  if (value.op === undefined) fail('RUNNER_REQUEST_INVALID', 'request op is required');
  if (value.op !== 'render' && value.op !== 'simulate' && value.op !== 'ping')
    fail('RUNNER_REQUEST_INVALID', 'op must be render, simulate or ping');

  const allowed =
    value.op === 'render' ? RENDER_KEYS : value.op === 'simulate' ? SIMULATE_KEYS : PING_KEYS;
  for (const key of Object.keys(value)) {
    if (CONTROL_KEYS.has(key))
      fail('RUNNER_REQUEST_INVALID', `request field "${key}" is not accepted`);
    if (!allowed.has(key))
      fail('RUNNER_REQUEST_INVALID', `request has an unexpected field "${key}"`);
  }

  if (value.op === 'ping') return { id: value.id, op: 'ping' };

  if (!isTimeoutMs(value.timeout_ms))
    fail('RUNNER_REQUEST_INVALID', 'timeout_ms must be an integer between 100 and 120000');

  if (value.op === 'render') {
    if (typeof value.backend !== 'string' || !RENDER_BACKENDS.includes(value.backend))
      fail('RUNNER_REQUEST_INVALID', 'backend must be circuitikz or schemdraw');
    if (typeof value.source !== 'string' || value.source.length === 0)
      fail('RUNNER_REQUEST_INVALID', 'render source must be a non-empty string');
    if (Buffer.byteLength(value.source, 'utf8') > SOURCE_LIMIT_BYTES)
      fail('RUNNER_REQUEST_INVALID', `render source exceeds ${SOURCE_LIMIT_BYTES} UTF-8 bytes`);
    if (value.source.includes('\u0000'))
      fail('RUNNER_REQUEST_INVALID', 'render source must not contain NUL bytes');
    return {
      id: value.id,
      op: 'render',
      backend: value.backend,
      source: value.source,
      timeoutMs: value.timeout_ms,
      sourceSha256: sha256Hex(value.source),
      grant: value.grant,
    };
  }

  if (!SIMULATION_ANALYSIS.includes(value.analysis))
    fail('RUNNER_REQUEST_INVALID', 'analysis must be op');
  if (typeof value.netlist !== 'string' || value.netlist.length === 0)
    fail('RUNNER_REQUEST_INVALID', 'simulation netlist must be a non-empty string');
  if (Buffer.byteLength(value.netlist, 'utf8') > NETLIST_LIMIT_BYTES)
    fail('RUNNER_REQUEST_INVALID', `simulation netlist exceeds ${NETLIST_LIMIT_BYTES} UTF-8 bytes`);
  if (value.netlist.includes('\u0000'))
    fail('RUNNER_REQUEST_INVALID', 'simulation netlist must not contain NUL bytes');
  return {
    id: value.id,
    op: 'simulate',
    analysis: 'op',
    netlist: value.netlist,
    timeoutMs: value.timeout_ms,
    netlistSha256: sha256Hex(value.netlist),
    grant: value.grant,
  };
}

function validateRenderResult(result, sourceSha256) {
  if (!isPlainObject(result)) fail('RUNNER_BACKEND_FAILED', 'executor returned no result object');
  if (result.format !== 'svg') fail('RUNNER_BACKEND_FAILED', 'render artifact must be svg');
  if (!isVersionText(result.version))
    fail('RUNNER_BACKEND_FAILED', 'executor returned an invalid backend version');
  const artifact = validateArtifactBuffer(result.artifact, { format: 'svg' });
  return {
    format: 'svg',
    artifact,
    version: result.version.trim(),
    sourceSha256,
    artifactSha256: sha256Hex(artifact),
  };
}

function validateSimulateResult(result, netlistSha256) {
  if (!isPlainObject(result)) fail('RUNNER_BACKEND_FAILED', 'executor returned no result object');
  if (!isVersionText(result.version))
    fail('RUNNER_BACKEND_FAILED', 'executor returned an invalid backend version');
  return {
    version: result.version.trim(),
    signals: validateOperatingPointSignals(result.signals),
    netlistSha256,
  };
}

function mapError(error) {
  if (error instanceof RunnerError && WIRE_CODES.has(error.code))
    return { code: error.code, message: error.message };
  if (error?.name === 'AbortError') return { code: 'RUNNER_DENIED', message: 'request denied' };
  return { code: 'RUNNER_REQUEST_INVALID', message: 'runner request failed' };
}

function canConnect(path) {
  return new Promise((resolvePromise) => {
    const socket = createConnection(path);
    let settled = false;
    const done = (value) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolvePromise(value);
    };
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
    socket.setTimeout(500, () => done(false));
  });
}

function checkSocketParent(socketPath, { createParent = false, strict = false } = {}) {
  const parent = dirname(socketPath);
  if (createParent) {
    try {
      mkdirSync(parent, { recursive: true, mode: 0o700 });
    } catch {
      fail('RUNNER_REQUEST_INVALID', 'runner socket directory could not be created');
    }
  }
  let info;
  try {
    info = lstatSync(parent);
  } catch {
    fail('RUNNER_REQUEST_INVALID', 'runner socket directory does not exist');
  }
  if (!info.isDirectory())
    fail('RUNNER_REQUEST_INVALID', 'runner socket parent is not a directory');
  const uid = typeof process.getuid === 'function' ? process.getuid() : null;
  if (uid !== null && info.uid !== uid)
    fail('RUNNER_REQUEST_INVALID', 'runner socket directory is owned by another user');
  // The default path is created as 0700. An explicitly configured parent may be
  // group-accessible (for example systemd RuntimeDirectory 0750), but it must
  // never be writable by group or others, or they could replace the socket.
  const forbidden = strict ? 0o077 : 0o022;
  if ((info.mode & forbidden) !== 0)
    fail(
      'RUNNER_REQUEST_INVALID',
      strict
        ? 'runner socket directory must be private (0700)'
        : 'runner socket directory must not be group/other writable',
    );
}

async function prepareSocketPath(socketPath, options = {}) {
  checkSocketParent(socketPath, options);
  let info;
  try {
    info = lstatSync(socketPath);
  } catch (error) {
    if (error.code === 'ENOENT') return;
    fail('RUNNER_REQUEST_INVALID', 'runner socket path cannot be inspected');
  }
  if (!info.isSocket())
    fail('RUNNER_REQUEST_INVALID', 'runner socket path exists and is not a socket');
  const uid = typeof process.getuid === 'function' ? process.getuid() : null;
  if (uid !== null && info.uid !== uid)
    fail('RUNNER_REQUEST_INVALID', 'runner socket path is owned by another user');
  if (await canConnect(socketPath))
    fail('RUNNER_DENIED', 'another runner is already listening on this socket');
  try {
    unlinkSync(socketPath);
  } catch {
    fail('RUNNER_REQUEST_INVALID', 'stale runner socket could not be removed');
  }
}

function abortDeferred(signal) {
  let onAbort;
  const promise = new Promise((_, rejectPromise) => {
    onAbort = () => rejectPromise(new RunnerError('RUNNER_DENIED', 'request denied'));
    if (signal.aborted) onAbort();
    else signal.addEventListener('abort', onAbort, { once: true });
  });
  return {
    promise,
    dispose() {
      signal.removeEventListener('abort', onAbort);
    },
  };
}

/**
 * Create a runner server. `executor` is injected so tests can run without TeX,
 * Schemdraw or ngspice; the production CLI injects the fixed-command executor.
 */
export function createRunnerServer({
  secret,
  socketPath,
  executor,
  now = Date.now,
  logger = () => {},
  maxConnections = DEFAULT_MAX_CONNECTIONS,
  maxQueuedLines = DEFAULT_MAX_QUEUED_LINES,
  ensureParent = false,
} = {}) {
  const secretKey = toSecretKey(secret);
  const resolvedSocket = parseSocketPath(socketPath);
  if (typeof executor !== 'function')
    fail('RUNNER_REQUEST_INVALID', 'runner executor must be a function');
  if (typeof now !== 'function') fail('RUNNER_REQUEST_INVALID', 'runner clock must be a function');
  if (!Number.isSafeInteger(maxConnections) || maxConnections < 1)
    fail('RUNNER_REQUEST_INVALID', 'maxConnections must be a positive integer');
  if (!Number.isSafeInteger(maxQueuedLines) || maxQueuedLines < 1)
    fail('RUNNER_REQUEST_INVALID', 'maxQueuedLines must be a positive integer');

  const registry = createNonceRegistry({ now });
  const connections = new Set();
  let server = null;
  let listening = false;
  let closing = false;
  let closed = false;
  let closePromise = null;
  let socketIdentity = null;

  function log(entry) {
    try {
      logger(entry);
    } catch {
      // Logging must never take the daemon down.
    }
  }

  function send(connection, payload) {
    if (!connection.alive || connection.socket.destroyed) return;
    try {
      connection.socket.write(`${JSON.stringify(payload)}\n`);
    } catch {
      // A disappearing client must not crash the daemon.
    }
  }

  function sendError(connection, id, error) {
    const mapped = mapError(error);
    if (!(error instanceof RunnerError) || !WIRE_CODES.has(error.code)) {
      log({
        event: 'runner-error',
        id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
    send(connection, {
      id: isRequestId(id) ? id : null,
      ok: false,
      error: mapped,
    });
  }

  async function executeRequest(request, connection) {
    const controller = new AbortController();
    connection.active = controller;
    const timedOut = { value: false };
    const timer = setTimeout(() => {
      timedOut.value = true;
      controller.abort();
    }, request.timeoutMs);
    const deferred = abortDeferred(controller.signal);
    // Both promises may settle after the race is already decided; consume the
    // late rejection so a timeout/disconnect cannot become an unhandled error.
    deferred.promise.catch(() => {});
    const execution = Promise.resolve().then(() =>
      executor({
        op: request.op,
        backend: request.backend,
        analysis: request.analysis,
        source: request.source,
        netlist: request.netlist,
        timeoutMs: request.timeoutMs,
        signal: controller.signal,
      }),
    );
    // The race below may settle first; keep a late rejection from becoming an
    // unhandled rejection while the backend is still being killed.
    execution.catch(() => {});
    try {
      return await Promise.race([execution, deferred.promise]);
    } catch (error) {
      if (timedOut.value)
        throw new RunnerError(
          'RUNNER_BACKEND_FAILED',
          `execution timed out after ${request.timeoutMs} ms`,
        );
      if (closing || !connection.alive || connection.closing)
        throw new RunnerError('RUNNER_DENIED', 'request denied');
      throw error;
    } finally {
      clearTimeout(timer);
      deferred.dispose();
      if (connection.active === controller) connection.active = null;
    }
  }

  async function handleLine(connection, line) {
    const started = Date.now();
    let id = null;
    try {
      let value;
      try {
        value = JSON.parse(line);
      } catch {
        fail('RUNNER_REQUEST_INVALID', 'request is not valid JSON');
      }
      if (isPlainObject(value) && isRequestId(value.id)) id = value.id;
      const request = validateRunnerRequest(value);

      if (request.op === 'ping') {
        send(connection, {
          id: request.id,
          ok: true,
          protocol: RUNNER_PROTOCOL_VERSION,
          version: RUNNER_VERSION,
        });
        log({ event: 'request', id: request.id, op: 'ping', ok: true });
        return;
      }

      const facts = verifyGrant({
        secret: secretKey,
        grant: request.grant,
        request:
          request.op === 'render'
            ? {
                op: 'render',
                backend: request.backend,
                timeoutMs: request.timeoutMs,
                sourceSha256: request.sourceSha256,
              }
            : {
                op: 'simulate',
                analysis: request.analysis,
                timeoutMs: request.timeoutMs,
                netlistSha256: request.netlistSha256,
              },
        registry,
        now,
      });

      const raw = await executeRequest(request, connection);
      if (!connection.alive || connection.socket.destroyed) return;

      if (request.op === 'render') {
        const result = validateRenderResult(raw, request.sourceSha256);
        const receipt = computeReceipt(
          secretKey,
          renderReceiptFacts({
            format: result.format,
            version: result.version,
            sourceSha256: result.sourceSha256,
            artifactSha256: result.artifactSha256,
          }),
        );
        send(connection, {
          id: request.id,
          ok: true,
          format: result.format,
          version: result.version,
          source_sha256: result.sourceSha256,
          artifact_sha256: result.artifactSha256,
          artifact_base64: result.artifact.toString('base64'),
          receipt,
        });
      } else {
        const result = validateSimulateResult(raw, request.netlistSha256);
        const receipt = computeReceipt(
          secretKey,
          simulationReceiptFacts({
            version: result.version,
            netlistSha256: result.netlistSha256,
            signals: result.signals,
          }),
        );
        send(connection, {
          id: request.id,
          ok: true,
          analysis: 'op',
          netlist_sha256: result.netlistSha256,
          status: SIMULATION_STATUS,
          version: result.version,
          signals: result.signals,
          receipt,
        });
      }
      log({
        event: 'request',
        id: request.id,
        op: request.op,
        ok: true,
        duration_ms: Date.now() - started,
        // Grant facts are safe to log; the token, source and artifact are not.
        nonce: facts.nonce,
      });
    } catch (error) {
      sendError(connection, id, error);
      log({
        event: 'request',
        id,
        ok: false,
        code: mapError(error).code,
        duration_ms: Date.now() - started,
      });
    }
  }

  async function drain(connection) {
    if (connection.processing) return;
    connection.processing = true;
    try {
      while (connection.alive && !connection.closing && connection.queue.length > 0) {
        const line = connection.queue.shift();
        await handleLine(connection, line);
      }
    } finally {
      connection.processing = false;
      if (connection.ending && connection.queue.length === 0 && connection.alive)
        connection.socket.end();
    }
  }

  function enqueue(connection, line) {
    if (!connection.alive || connection.closing) return;
    if (connection.queue.length >= maxQueuedLines) {
      sendError(
        connection,
        null,
        new RunnerError('RUNNER_DENIED', 'too many queued requests on this connection'),
      );
      connection.closing = true;
      connection.socket.end();
      return;
    }
    connection.queue.push(line);
    void drain(connection);
  }

  function closeOversized(connection) {
    if (connection.closing) return;
    connection.closing = true;
    connection.buffer = '';
    sendError(
      connection,
      null,
      new RunnerError('RUNNER_REQUEST_INVALID', 'request line is too large'),
    );
    connection.socket.end();
  }

  function onData(connection, chunk) {
    if (connection.closing) return;
    connection.buffer += chunk;
    if (connection.buffer.length > MAX_LINE_BYTES && !connection.buffer.includes('\n')) {
      closeOversized(connection);
      return;
    }
    let index;
    while (!connection.closing && (index = connection.buffer.indexOf('\n')) >= 0) {
      let line = connection.buffer.slice(0, index);
      connection.buffer = connection.buffer.slice(index + 1);
      if (line.endsWith('\r')) line = line.slice(0, -1);
      if (line.trim().length === 0) continue;
      if (Buffer.byteLength(line, 'utf8') > MAX_LINE_BYTES) {
        closeOversized(connection);
        return;
      }
      enqueue(connection, line);
    }
    if (!connection.closing && connection.buffer.length > MAX_LINE_BYTES)
      closeOversized(connection);
  }

  function onConnection(socket) {
    if (closing) {
      socket.destroy();
      return;
    }
    if (connections.size >= maxConnections) {
      socket.end(
        `${JSON.stringify({
          id: null,
          ok: false,
          error: { code: 'RUNNER_DENIED', message: 'runner is at capacity' },
        })}\n`,
      );
      return;
    }
    socket.setEncoding('utf8');
    const connection = {
      socket,
      alive: true,
      closing: false,
      ending: false,
      processing: false,
      queue: [],
      buffer: '',
      active: null,
    };
    connections.add(connection);
    socket.on('data', (chunk) => onData(connection, chunk));
    socket.on('end', () => {
      connection.ending = true;
      const tail = connection.buffer.trim();
      connection.buffer = '';
      if (tail.length > 0 && !connection.closing) {
        if (Buffer.byteLength(tail, 'utf8') > MAX_LINE_BYTES) closeOversized(connection);
        else enqueue(connection, tail);
      } else {
        void drain(connection);
      }
    });
    socket.on('close', () => {
      connection.alive = false;
      connection.active?.abort();
      connections.delete(connection);
    });
    socket.on('error', () => {});
  }

  function start() {
    if (listening) return Promise.resolve(resolvedSocket);
    if (closed) fail('RUNNER_REQUEST_INVALID', 'runner server is already closed');
    return new Promise((resolvePromise, rejectPromise) => {
      prepareSocketPath(resolvedSocket, { createParent: ensureParent, strict: ensureParent })
        .then(() => {
          server = createServer({ allowHalfOpen: false }, onConnection);
          server.once('error', rejectPromise);
          server.listen(resolvedSocket, () => {
            server.removeListener('error', rejectPromise);
            try {
              chmodSync(resolvedSocket, 0o600);
              const info = lstatSync(resolvedSocket);
              socketIdentity = { dev: info.dev, ino: info.ino };
            } catch {
              server.close();
              rejectPromise(
                new RunnerError('RUNNER_REQUEST_INVALID', 'runner socket permissions failed'),
              );
              return;
            }
            listening = true;
            resolvePromise(resolvedSocket);
          });
        })
        .catch(rejectPromise);
    });
  }

  function finishClose() {
    if (socketIdentity) {
      try {
        const info = lstatSync(resolvedSocket);
        if (info.isSocket() && info.dev === socketIdentity.dev && info.ino === socketIdentity.ino)
          unlinkSync(resolvedSocket);
      } catch {
        // The socket may already be gone.
      }
    }
    socketIdentity = null;
    listening = false;
    closed = true;
  }

  function close() {
    if (closePromise !== null) return closePromise;
    closing = true;
    for (const connection of connections) {
      connection.closing = true;
      connection.active?.abort();
      connection.socket.destroy();
    }
    connections.clear();
    if (!server) {
      finishClose();
      closePromise = Promise.resolve();
      return closePromise;
    }
    closePromise = new Promise((resolvePromise) => {
      server.close(() => {
        finishClose();
        resolvePromise();
      });
    });
    return closePromise;
  }

  return Object.freeze({
    start,
    close,
    get socketPath() {
      return resolvedSocket;
    },
    get listening() {
      return listening;
    },
  });
}
