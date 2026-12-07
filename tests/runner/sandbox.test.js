import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { linkSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from './unix-test.mjs';
import { createFixedExecutor } from '../../src/runner/executors.js';
import { ARTIFACT_LIMIT_BYTES } from '../../src/runner/protocol.js';
import {
  assertBwrapAvailable,
  assertSvgArtifact,
  buildBwrapArgs,
  createWorkdir,
  readArtifact,
  removeWorkdir,
  runBwrapCommand,
  validateArtifactBuffer,
} from '../../src/runner/sandbox.js';
import { NETLIST, RENDER_SOURCE } from './harness.mjs';

const bwrapVersion = spawnSync('bwrap', ['--version'], { encoding: 'utf8', timeout: 5000 });
const bwrapUsable =
  !bwrapVersion.error &&
  bwrapVersion.status === 0 &&
  spawnSync(
    'bwrap',
    [
      '--ro-bind',
      '/usr',
      '/usr',
      '--ro-bind',
      '/bin',
      '/bin',
      '--ro-bind',
      '/lib',
      '/lib',
      '--ro-bind',
      '/lib64',
      '/lib64',
      '--dev',
      '/dev',
      '--proc',
      '/proc',
      '--unshare-net',
      '--',
      '/bin/true',
    ],
    { encoding: 'utf8', timeout: 5000 },
  ).status === 0;

function fixtureDir(t) {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-runner-sandbox-'));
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

test('the bubblewrap argv is fixed and does not expose the repository or home', (t) => {
  const dir = fixtureDir(t);
  const args = buildBwrapArgs({
    workdir: dir,
    command: 'latex',
    args: ['-no-shell-escape', 'diagram.tex'],
  });
  for (const flag of [
    '--unshare-net',
    '--unshare-pid',
    '--unshare-ipc',
    '--unshare-uts',
    '--unshare-cgroup',
    '--die-with-parent',
    '--new-session',
    '--clearenv',
  ]) {
    assert.equal(args.includes(flag), true, flag);
  }
  assert.equal(args[args.indexOf('--cap-drop') + 1], 'ALL');
  assert.equal(args.includes(dir), true);
  assert.equal(args[args.indexOf('--bind') + 1], dir);
  assert.equal(args.includes('/root'), false);
  assert.equal(args.includes('/home'), false);
  assert.equal(args.includes('/mnt'), false);
  const separator = args.indexOf('--');
  assert.equal(separator > 0, true);
  assert.deepEqual(args.slice(separator + 1), ['latex', '-no-shell-escape', 'diagram.tex']);
});

test('proc mode can switch to a private tmpfs', (t) => {
  const dir = fixtureDir(t);
  const args = buildBwrapArgs({ workdir: dir, command: 'latex', args: [], procMode: 'tmpfs' });
  assert.deepEqual(args.slice(args.indexOf('--tmpfs'), args.indexOf('--tmpfs') + 2), [
    '--tmpfs',
    '/proc',
  ]);
  assert.equal(args.includes('--proc'), false);
  const none = buildBwrapArgs({ workdir: dir, command: 'latex', args: [], procMode: 'none' });
  assert.equal(none.includes('--proc'), false);
  assert.equal(none.includes('/proc'), false);
});

test('bubblewrap absence fails closed before any backend runs', async () => {
  const env = { ...process.env, DSH_SCHEMATIC_BWRAP: '/nonexistent/bwrap' };
  throwsCode(() => assertBwrapAvailable(env), 'RUNNER_BACKEND_FAILED', /bubblewrap/u);
  const executor = createFixedExecutor({ env });
  await assert.rejects(
    executor({
      op: 'render',
      backend: 'circuitikz',
      source: RENDER_SOURCE,
      timeoutMs: 1000,
    }),
    (error) => {
      assert.equal(error.code, 'RUNNER_BACKEND_FAILED');
      assert.match(error.message, /bubblewrap/u);
      return true;
    },
  );
});

test('simulation analysis is validated before bubblewrap is probed', async () => {
  const executor = createFixedExecutor({
    env: { ...process.env, DSH_SCHEMATIC_BWRAP: '/nonexistent/bwrap' },
  });
  await assert.rejects(
    executor({
      op: 'simulate',
      analysis: 'tran',
      netlist: NETLIST,
      timeoutMs: 1000,
    }),
    { code: 'RUNNER_REQUEST_INVALID' },
  );
});

test('a symbolic-link artifact is rejected instead of followed', (t) => {
  const dir = fixtureDir(t);
  const target = join(dir, 'target.svg');
  writeFileSync(target, RENDER_SOURCE, 'utf8');
  const artifact = join(dir, 'diagram.svg');
  symlinkSync(target, artifact);
  throwsCode(() => readArtifact(artifact), 'RUNNER_BACKEND_FAILED', /symbolic link/u);
});

test('a hard-link artifact is rejected', (t) => {
  const dir = fixtureDir(t);
  const target = join(dir, 'target.svg');
  writeFileSync(target, RENDER_SOURCE, 'utf8');
  const artifact = join(dir, 'diagram.svg');
  linkSync(target, artifact);
  throwsCode(() => readArtifact(artifact), 'RUNNER_BACKEND_FAILED', /hard link/u);
});

test('artifact size and file-type checks fail closed', (t) => {
  const dir = fixtureDir(t);
  const empty = join(dir, 'empty.svg');
  writeFileSync(empty, '');
  throwsCode(() => readArtifact(empty), 'RUNNER_BACKEND_FAILED', /empty/u);

  const oversized = join(dir, 'oversized.svg');
  writeFileSync(oversized, Buffer.alloc(ARTIFACT_LIMIT_BYTES + 1, 0x20));
  throwsCode(() => readArtifact(oversized), 'RUNNER_BACKEND_FAILED', /exceeds/u);

  throwsCode(() => readArtifact(dir), 'RUNNER_BACKEND_FAILED', /regular file/u);
  throwsCode(() => readArtifact(join(dir, 'missing.svg')), 'RUNNER_BACKEND_FAILED', /no artifact/u);
});

test('in-memory SVG artifacts are type-checked', (t) => {
  const dir = fixtureDir(t);
  const valid = join(dir, 'valid.svg');
  writeFileSync(valid, RENDER_SOURCE, 'utf8');
  const bytes = readArtifact(valid);
  assert.equal(bytes.toString('utf8'), RENDER_SOURCE);
  assert.equal(validateArtifactBuffer(bytes, { format: 'svg' }), bytes);

  throwsCode(
    () => assertSvgArtifact(Buffer.from([0xff, 0xfe, 0x3c, 0x73, 0x76, 0x67])),
    'RUNNER_BACKEND_FAILED',
    /UTF-8/u,
  );
  throwsCode(
    () =>
      assertSvgArtifact(
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>x</script></svg>'),
      ),
    'RUNNER_BACKEND_FAILED',
    /script/u,
  );
  throwsCode(() => assertSvgArtifact(Buffer.from('not an svg')), 'RUNNER_BACKEND_FAILED', /SVG/u);
});

test(
  'a real bubblewrap sandbox can write a bounded artifact',
  { skip: !bwrapUsable, timeout: 20_000 },
  async () => {
    const workdir = createWorkdir('dsh-runner-bwrap-');
    try {
      const result = await runBwrapCommand({
        workdir,
        command: '/bin/sh',
        args: ['-c', 'printf %s "<svg xmlns=\\"http://www.w3.org/2000/svg\\"></svg>" > out.svg'],
        timeoutMs: 10_000,
      });
      assert.equal(result.code, 0, result.stderr);
      const bytes = readArtifact(join(workdir, 'out.svg'));
      assert.match(bytes.toString('utf8'), /<svg/u);
    } finally {
      removeWorkdir(workdir);
    }
  },
);
