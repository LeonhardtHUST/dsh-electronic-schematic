import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from './unix-test.mjs';
import { createFixedExecutor } from '../../src/runner/executors.js';
import { readRunnerConfig, startRunnerFromEnv } from '../../src/runner/cli.js';
import { DEFAULT_SOCKET_PATH } from '../../src/runner/protocol.js';
import { createRunnerServer } from '../../src/runner/server.js';
import { connectClient, renderArtifact, SECRET } from './harness.mjs';

function tempDir(t) {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-runner-cli-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function throwsCode(fn, code, messagePattern) {
  assert.throws(fn, (error) => {
    assert.equal(error.code, code, error.message);
    if (messagePattern) assert.match(error.message, messagePattern);
    return true;
  });
}

test('configuration parsing refuses missing/short secrets and empty sockets', () => {
  assert.equal(
    readRunnerConfig({ DSH_SCHEMATIC_RUNNER_SECRET: SECRET }).socketPath,
    DEFAULT_SOCKET_PATH,
  );
  assert.equal(readRunnerConfig({ DSH_SCHEMATIC_RUNNER_SECRET: SECRET }).secret, SECRET);
  throwsCode(() => readRunnerConfig({}), 'RUNNER_REQUEST_INVALID', /SECRET/u);
  throwsCode(
    () =>
      readRunnerConfig({
        DSH_SCHEMATIC_RUNNER_SECRET: 'short',
        DSH_SCHEMATIC_RUNNER_SOCKET: '/tmp/x.sock',
      }),
    'RUNNER_REQUEST_INVALID',
    /secret/iu,
  );
  throwsCode(
    () =>
      readRunnerConfig({
        DSH_SCHEMATIC_RUNNER_SECRET: SECRET,
        DSH_SCHEMATIC_RUNNER_SOCKET: '',
      }),
    'RUNNER_REQUEST_INVALID',
    /SOCKET/u,
  );
});

test('startRunnerFromEnv starts a ping-only daemon with restrictive socket permissions', async (t) => {
  const dir = tempDir(t);
  const socketPath = join(dir, 'runner.sock');
  const server = await startRunnerFromEnv({
    env: {
      ...process.env,
      DSH_SCHEMATIC_RUNNER_SECRET: SECRET,
      DSH_SCHEMATIC_RUNNER_SOCKET: socketPath,
    },
    logger: () => {},
  });
  t.after(() => server.close());
  assert.equal(statSync(socketPath).mode & 0o777, 0o600);
  const client = await connectClient(socketPath);
  t.after(() => client.destroy());
  client.send({ id: 'cli-ping', op: 'ping' });
  const response = await client.next();
  assert.equal(response.ok, true);
  assert.equal(response.protocol, 'dsh-schematic-runner/1');
});

test('close is idempotent and removes the socket', async (t) => {
  const dir = tempDir(t);
  const socketPath = join(dir, 'runner.sock');
  const server = createRunnerServer({
    secret: SECRET,
    socketPath,
    executor: async () => ({ format: 'svg', artifact: renderArtifact(), version: 'fake-1' }),
  });
  await server.start();
  assert.equal(existsSync(socketPath), true);
  await Promise.all([server.close(), server.close()]);
  assert.equal(existsSync(socketPath), false);
  await server.close();
});

test('startup refuses a missing socket directory', async () => {
  const server = createRunnerServer({
    secret: SECRET,
    socketPath: '/nonexistent-runner-dir/runner.sock',
    executor: createFixedExecutor(),
  });
  await assert.rejects(server.start(), { code: 'RUNNER_REQUEST_INVALID' });
});

test('startup refuses a socket path that is already live', async (t) => {
  const dir = tempDir(t);
  const socketPath = join(dir, 'runner.sock');
  const first = createRunnerServer({
    secret: SECRET,
    socketPath,
    executor: async () => ({ format: 'svg', artifact: renderArtifact(), version: 'fake-1' }),
  });
  t.after(() => first.close());
  await first.start();

  const second = createRunnerServer({
    secret: SECRET,
    socketPath,
    executor: async () => ({ format: 'svg', artifact: renderArtifact(), version: 'fake-1' }),
  });
  t.after(() => second.close());
  await assert.rejects(second.start(), { code: 'RUNNER_DENIED' });
});
