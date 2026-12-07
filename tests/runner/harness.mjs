/**
 * Shared fixtures for the standalone runner tests.
 *
 * These helpers use only fake artifacts and injected executor results; no test
 * requires TeX, dvisvgm, Schemdraw or ngspice.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { createConnection } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  buildRenderGrantFacts,
  buildSimulateGrantFacts,
  sha256Hex,
  signHmac,
} from '../../src/runner/protocol.js';
import { createRunnerServer } from '../../src/runner/server.js';

export const SECRET = 'runner-test-secret-0123456789abcdef';
export const TOPOLOGY = sha256Hex('fixture-topology');
export const RENDER_SOURCE =
  '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>';
export const NETLIST = '* fixture\nV1 vin 0 10\nR1 vin 0 100\n.end\n';

export function renderArtifact() {
  return Buffer.from(RENDER_SOURCE, 'utf8');
}

export function simulationSignals() {
  return [
    { name: 'v(vin)', values: [10] },
    { name: 'i(v1)', values: [-0.1] },
  ];
}

export function renderGrant({
  secret = SECRET,
  backend = 'circuitikz',
  source = RENDER_SOURCE,
  timeoutMs = 5000,
  expiresAt = Date.now() + 60_000,
  nonce = randomUUID(),
  topologyFingerprint = TOPOLOGY,
} = {}) {
  const facts = buildRenderGrantFacts({
    backend,
    expiresAt,
    nonce,
    sourceSha256: sha256Hex(source),
    timeoutMs,
    topologyFingerprint,
  });
  return { ...facts, token: signHmac(secret, facts) };
}

export function simulateGrant({
  secret = SECRET,
  analysis = 'op',
  netlist = NETLIST,
  timeoutMs = 5000,
  expiresAt = Date.now() + 60_000,
  nonce = randomUUID(),
  topologyFingerprint = TOPOLOGY,
} = {}) {
  const facts = buildSimulateGrantFacts({
    analysis,
    expiresAt,
    netlistSha256: sha256Hex(netlist),
    nonce,
    timeoutMs,
    topologyFingerprint,
  });
  return { ...facts, token: signHmac(secret, facts) };
}

export async function startTestServer(
  t,
  { executor, now, secret = SECRET, maxConnections, maxQueuedLines } = {},
) {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-runner-test-'));
  const socketPath = join(dir, 'runner.sock');
  const server = createRunnerServer({
    secret,
    socketPath,
    executor,
    now,
    maxConnections,
    maxQueuedLines,
  });
  t.after(async () => {
    await server.close();
    rmSync(dir, { recursive: true, force: true });
  });
  await server.start();
  return { server, socketPath, dir, secret };
}

export async function connectClient(socketPath) {
  const socket = createConnection(socketPath);
  socket.setEncoding('utf8');
  await new Promise((resolvePromise, rejectPromise) => {
    socket.once('connect', resolvePromise);
    socket.once('error', rejectPromise);
  });
  let buffer = '';
  const queued = [];
  const waiters = [];
  let closed = false;
  const failWaiters = (error) => {
    while (waiters.length > 0) waiters.shift().reject(error);
  };
  socket.on('data', (chunk) => {
    buffer += chunk;
    let index;
    while ((index = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, index);
      buffer = buffer.slice(index + 1);
      if (line.trim().length === 0) continue;
      let parsed;
      try {
        parsed = JSON.parse(line);
      } catch {
        parsed = { parse_error: line };
      }
      const waiter = waiters.shift();
      if (waiter) waiter.resolve(parsed);
      else queued.push(parsed);
    }
  });
  socket.on('close', () => {
    closed = true;
    failWaiters(new Error('socket closed before a response arrived'));
  });
  socket.on('error', () => {
    closed = true;
    failWaiters(new Error('socket error before a response arrived'));
  });

  return {
    socket,
    next(timeoutMs = 5000) {
      if (queued.length > 0) return Promise.resolve(queued.shift());
      return new Promise((resolvePromise, rejectPromise) => {
        const timer = setTimeout(
          () => rejectPromise(new Error('timed out waiting for a runner response')),
          timeoutMs,
        );
        waiters.push({
          resolve(value) {
            clearTimeout(timer);
            resolvePromise(value);
          },
          reject(error) {
            clearTimeout(timer);
            rejectPromise(error);
          },
        });
      });
    },
    send(value) {
      socket.write(`${JSON.stringify(value)}\n`);
    },
    writeRaw(value) {
      socket.write(value);
    },
    end() {
      socket.end();
    },
    destroy() {
      socket.destroy();
    },
    get closed() {
      return closed;
    },
  };
}

export function expectWireError(response, code, messagePattern) {
  assert.equal(response.ok, false, JSON.stringify(response));
  assert.equal(response.error.code, code, JSON.stringify(response));
  if (messagePattern) assert.match(response.error.message, messagePattern);
  return response.error;
}
