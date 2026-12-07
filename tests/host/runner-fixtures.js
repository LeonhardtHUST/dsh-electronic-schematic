/**
 * Hermetic fixtures for the independent-runner contract.
 *
 * These helpers are test-only: a fake runner client (in memory) and a fake
 * Unix-socket runner that speaks the documented NDJSON protocol, signs
 * receipts, and checks grants. No real runner, TeX, Python, or ngspice is used.
 */
import { createHash, createHmac } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { canonicalJson } from '../../src/runner/protocol.js';
import { RUNNER_PROTOCOL, issueGrant, verifyGrantSignature } from '../../src/host/runner-client.js';

export const TEST_SECRET = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90';
export const FAKE_ARTIFACT = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" data-fixture="runner"><text>R1</text></svg>',
  'utf8',
);
export const FAKE_SIGNALS = [
  { name: 'v(vin)', values: [10] },
  { name: 'v(vout)', values: [0] },
];

export function sha256Text(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

export function sha256Bytes(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

export function hmacHex(secret, text) {
  return createHmac('sha256', secret).update(text, 'utf8').digest('hex');
}

function signed(base, facts, secret) {
  return { ...base, receipt: hmacHex(secret, canonicalJson(facts)) };
}

function runnerError(id, code, message) {
  return { id, ok: false, error: { code, message } };
}

/**
 * A complete in-memory runner client with the same surface as the real one.
 * It records calls so tests can prove the backend was or was not reached.
 */
export function createFakeRunnerClient({
  secret = TEST_SECRET,
  now = () => Date.now(),
  ttlMs = 120_000,
} = {}) {
  const calls = { health: 0, render: [], simulate: [], issued: [] };
  const client = {
    describe: () => ({
      configured: true,
      socket_configured: true,
      socket_source: 'env',
      secret_configured: true,
      protocol: RUNNER_PROTOCOL,
      grant_ttl_ms: ttlMs,
    }),
    configured: () => true,
    async health() {
      calls.health += 1;
      return { ok: true, protocol: RUNNER_PROTOCOL, version: 'fake-runner/1.0' };
    },
    issueGrant(facts, options = {}) {
      const grant = issueGrant({
        secret,
        facts,
        now: now(),
        ttlMs: options.ttlMs ?? ttlMs,
      });
      calls.issued.push(grant);
      return grant;
    },
    verifyGrant(grant) {
      return verifyGrantSignature(secret, grant);
    },
    async render(payload) {
      calls.render.push(payload);
      return {
        format: 'svg',
        artifact: FAKE_ARTIFACT,
        version: 'fake-runner/1.0',
        source_sha256: sha256Text(payload.source),
        artifact_sha256: sha256Bytes(FAKE_ARTIFACT),
      };
    },
    async simulate(payload) {
      calls.simulate.push(payload);
      return { status: 'completed', version: 'fake-ngspice/1.0', signals: FAKE_SIGNALS };
    },
  };
  return { client, calls };
}

/**
 * A fake Unix-socket runner. It verifies grants, signs receipts, and enforces
 * nonce reuse/expiry exactly as the documented protocol requires.
 * @param {{secret?: string, handler?: Function}} options
 */
export async function startFakeRunner({ secret = TEST_SECRET, handler } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-fake-runner-'));
  const socketPath = join(dir, 'runner.sock');
  const requests = [];
  const seenNonces = new Set();

  function base(response, id) {
    return { id, ...response };
  }

  function checkGrant(request) {
    const grant = request.grant;
    if (grant === null || typeof grant !== 'object')
      return runnerError(request.id, 'RUNNER_REQUEST_INVALID', 'missing grant');
    if (!verifyGrantSignature(secret, grant))
      return runnerError(request.id, 'TOKEN_INVALID', 'grant token does not verify');
    if (!Number.isSafeInteger(grant.expires_at) || grant.expires_at <= Date.now())
      return runnerError(request.id, 'TOKEN_EXPIRED', 'grant has expired');
    if (seenNonces.has(grant.nonce))
      return runnerError(request.id, 'TOKEN_REUSED', 'grant nonce was already used');
    return null;
  }

  function consumeNonce(request) {
    seenNonces.add(request.grant.nonce);
  }

  function conforming(request) {
    if (request.op === 'ping') {
      return { id: request.id, ok: true, protocol: RUNNER_PROTOCOL, version: 'fake-runner/1.0' };
    }
    if (request.op === 'render') {
      const rejected = checkGrant(request);
      if (rejected) return rejected;
      const sourceSha = sha256Text(request.source);
      if (request.grant.source_sha256 !== sourceSha)
        return runnerError(request.id, 'SOURCE_MISMATCH', 'source hash differs from the grant');
      consumeNonce(request);
      const response = base(
        {
          ok: true,
          format: 'svg',
          version: 'fake-runner/1.0',
          source_sha256: sourceSha,
          artifact_sha256: sha256Bytes(FAKE_ARTIFACT),
          artifact_base64: FAKE_ARTIFACT.toString('base64'),
        },
        request.id,
      );
      return signed(
        response,
        {
          op: 'render',
          format: response.format,
          version: response.version,
          source_sha256: response.source_sha256,
          artifact_sha256: response.artifact_sha256,
        },
        secret,
      );
    }
    if (request.op === 'simulate') {
      const rejected = checkGrant(request);
      if (rejected) return rejected;
      const netlistSha = sha256Text(request.netlist);
      if (request.grant.netlist_sha256 !== netlistSha)
        return runnerError(request.id, 'NETLIST_MISMATCH', 'netlist hash differs from the grant');
      consumeNonce(request);
      const response = base(
        {
          ok: true,
          analysis: request.analysis,
          netlist_sha256: netlistSha,
          status: 'completed',
          version: 'fake-ngspice/1.0',
          signals: FAKE_SIGNALS,
        },
        request.id,
      );
      return signed(
        response,
        {
          op: 'simulate',
          status: response.status,
          version: response.version,
          netlist_sha256: response.netlist_sha256,
          signals: response.signals,
        },
        secret,
      );
    }
    return runnerError(request.id, 'RUNNER_REQUEST_INVALID', 'unknown operation');
  }

  const server = net.createServer((socket) => {
    let buffer = '';
    socket.setEncoding('utf8');
    socket.on('data', (chunk) => {
      buffer += chunk;
      for (;;) {
        const newline = buffer.indexOf('\n');
        if (newline === -1) return;
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        if (line.trim() === '') continue;
        let request;
        try {
          request = JSON.parse(line);
        } catch {
          socket.write(
            `${JSON.stringify({ ok: false, error: { code: 'RUNNER_REQUEST_INVALID' } })}\n`,
          );
          continue;
        }
        requests.push(request);
        const response = handler ? handler({ request, conforming, secret }) : conforming(request);
        if (response === undefined) continue;
        if (response === null) {
          socket.destroy();
          continue;
        }
        socket.write(`${JSON.stringify(response)}\n`);
      }
    });
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(socketPath, () => {
      server.removeListener('error', reject);
      resolve();
    });
  });
  return {
    socketPath,
    requests,
    seenNonces,
    conforming,
    async close() {
      await new Promise((resolve) => server.close(resolve));
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
