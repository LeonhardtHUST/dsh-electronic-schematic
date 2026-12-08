import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from './unix-test.mjs';
import { createFixedExecutor } from '../../src/runner/executors.js';
import { readRunnerConfig, startRunnerFromEnv } from '../../src/runner/cli.js';
import { defaultSocketPath } from '../../src/runner/protocol.js';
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
  const defaultConfig = readRunnerConfig({ DSH_SCHEMATIC_RUNNER_SECRET: SECRET });
  assert.equal(defaultConfig.socketPath, defaultSocketPath({}));
  assert.match(defaultConfig.socketPath, /\/dsh-schematic-runner-\d+\/runner\.sock$/u);
  assert.equal(defaultConfig.socketPathIsDefault, true);
  assert.equal(defaultConfig.secret, SECRET);
  assert.equal(
    readRunnerConfig({
      DSH_SCHEMATIC_RUNNER_SECRET: SECRET,
      XDG_RUNTIME_DIR: '/run/user/1234',
    }).socketPath,
    `/run/user/1234/dsh-schematic-runner-${process.getuid()}/runner.sock`,
  );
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

test('the default path creates a private per-user directory and a 0600 socket', async () => {
  const base = mkdtempSync(join(tmpdir(), 'dsh-runner-private-'));
  const uid = process.getuid();
  const env = { ...process.env, DSH_SCHEMATIC_RUNNER_SECRET: SECRET, XDG_RUNTIME_DIR: base };
  delete env.DSH_SCHEMATIC_RUNNER_SOCKET;
  let server;
  try {
    server = await startRunnerFromEnv({ env, logger: () => {} });
    const dir = join(base, `dsh-schematic-runner-${uid}`);
    assert.equal(statSync(dir).mode & 0o777, 0o700);
    assert.equal(statSync(join(dir, 'runner.sock')).mode & 0o777, 0o600);
  } finally {
    if (server) await server.close();
    rmSync(base, { recursive: true, force: true });
  }
});

test('startup refuses a group-writable parent directory', async (t) => {
  const dir = tempDir(t);
  const shared = join(dir, 'shared');
  mkdirSync(shared, { mode: 0o770 });
  chmodSync(shared, 0o770);
  const server = createRunnerServer({
    secret: SECRET,
    socketPath: join(shared, 'runner.sock'),
    executor: createFixedExecutor(),
  });
  await assert.rejects(server.start(), { code: 'RUNNER_REQUEST_INVALID' });
});

test('startup refuses an existing default directory that is not 0700', async () => {
  const base = mkdtempSync(join(tmpdir(), 'dsh-runner-mode-'));
  const uid = process.getuid();
  const dir = join(base, `dsh-schematic-runner-${uid}`);
  mkdirSync(dir, { mode: 0o755 });
  chmodSync(dir, 0o755);
  const env = { ...process.env, DSH_SCHEMATIC_RUNNER_SECRET: SECRET, XDG_RUNTIME_DIR: base };
  delete env.DSH_SCHEMATIC_RUNNER_SOCKET;
  try {
    await assert.rejects(startRunnerFromEnv({ env, logger: () => {} }), {
      code: 'RUNNER_REQUEST_INVALID',
    });
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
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
