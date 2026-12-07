/**
 * Fixed-command sandbox execution for the standalone runner.
 *
 * This module intentionally reimplements the narrow bubblewrap wrapper used by
 * the plugin instead of importing `src/host/execution.js`: the runner is
 * deployed as its own process and must not depend on the plugin's Host layer.
 * It accepts only a command and argv chosen by this module, never request data.
 */
import { Buffer } from 'node:buffer';
import { spawn, spawnSync } from 'node:child_process';
import {
  closeSync,
  constants,
  existsSync,
  fstatSync,
  lstatSync,
  mkdtempSync,
  openSync,
  readSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { ARTIFACT_LIMIT_BYTES, fail, RunnerError } from './protocol.js';

export const DEFAULT_PATH = '/usr/bin:/bin:/usr/local/bin';
const OUTPUT_LIMIT_BYTES = 256 * 1024;

/** Operator-controlled binary names. Nothing here is read from a request. */
export function resolveBinaries(env = process.env) {
  return {
    bwrap: env.DSH_SCHEMATIC_BWRAP || 'bwrap',
    latex: env.DSH_SCHEMATIC_LATEX || 'latex',
    dvisvgm: env.DSH_SCHEMATIC_DVISVGM || 'dvisvgm',
    python: env.DSH_SCHEMATIC_PYTHON || 'python3',
    ngspice: env.DSH_SCHEMATIC_NGSPICE || 'ngspice',
    schemdrawPath: env.DSH_SCHEMATIC_SCHEMDRAW_PATH || '',
    procMode: env.DSH_SCHEMATIC_BWRAP_PROC || 'mount',
    path: env.PATH || DEFAULT_PATH,
  };
}

function probe(command, args, path) {
  return spawnSync(command, args, {
    encoding: 'utf8',
    timeout: 5000,
    env: { PATH: path },
    windowsHide: true,
  });
}

/** Fail closed when bubblewrap itself is unavailable. */
export function assertBwrapAvailable(env = process.env) {
  const { bwrap, path } = resolveBinaries(env);
  const result = probe(bwrap, ['--version'], path);
  if (result.error || result.status !== 0) {
    fail('RUNNER_BACKEND_FAILED', `bubblewrap is unavailable: ${bwrap}`);
  }
  return result;
}

/**
 * Fixed bubblewrap argv. Exported so operators and tests can review the sandbox
 * boundary without executing it. Request data never reaches this layout.
 */
export function buildBwrapArgs({ workdir, command, args, schemdrawPath, procMode = 'mount' }) {
  if (typeof workdir !== 'string' || !workdir.startsWith('/'))
    fail('RUNNER_REQUEST_INVALID', 'sandbox workdir must be absolute');
  if (typeof command !== 'string' || command.length === 0)
    fail('RUNNER_REQUEST_INVALID', 'sandbox command must be a non-empty string');
  if (!Array.isArray(args) || args.some((arg) => typeof arg !== 'string'))
    fail('RUNNER_REQUEST_INVALID', 'sandbox args must be strings');

  const bound = [
    '/usr',
    '/lib',
    '/lib64',
    '/bin',
    '/etc/fonts',
    '/etc/texmf',
    '/var/lib/texmf',
  ].filter((path) => existsSync(path));
  if (!['mount', 'tmpfs', 'none'].includes(procMode))
    fail('RUNNER_REQUEST_INVALID', 'bwrap proc mode must be mount, tmpfs or none');
  const bwrap = [];
  // Whitelist system roots; never bind the user's home or the repository root.
  for (const path of bound) bwrap.push('--ro-bind', path, path);
  bwrap.push(
    '--dev',
    '/dev',
    ...(procMode === 'mount'
      ? ['--proc', '/proc']
      : procMode === 'tmpfs'
        ? ['--tmpfs', '/proc']
        : []),
    '--tmpfs',
    '/tmp',
    '--bind',
    workdir,
    '/work',
    '--chdir',
    '/work',
    '--unshare-net',
    '--unshare-pid',
    '--unshare-ipc',
    '--unshare-uts',
    '--unshare-cgroup',
    '--cap-drop',
    'ALL',
    '--die-with-parent',
    '--new-session',
    '--clearenv',
    '--setenv',
    'PATH',
    DEFAULT_PATH,
    '--setenv',
    'HOME',
    '/work',
    '--setenv',
    'TMPDIR',
    '/tmp',
    '--setenv',
    'PYTHONDONTWRITEBYTECODE',
    '1',
  );
  if (schemdrawPath) {
    if (!existsSync(schemdrawPath))
      fail('RUNNER_BACKEND_FAILED', 'configured Schemdraw path does not exist');
    bwrap.push('--ro-bind', schemdrawPath, '/opt/schemdraw');
    bwrap.push('--setenv', 'PYTHONPATH', '/opt/schemdraw');
  }
  bwrap.push('--', command, ...args);
  return bwrap;
}

function collect(stream, state) {
  if (!stream) return;
  stream.on('data', (chunk) => {
    const remaining = OUTPUT_LIMIT_BYTES - state.length;
    if (remaining > 0) state.chunks.push(chunk.subarray(0, remaining));
    state.length += chunk.length;
  });
}

/**
 * Spawn one fixed command, enforce a timeout and an abort signal, and bound the
 * captured output. The child is always killed with SIGKILL; bubblewrap's
 * `--die-with-parent` propagates that to the sandboxed backend.
 */
export function runProcess(command, args, { timeoutMs, signal, env, label = command }) {
  return new Promise((resolvePromise, rejectPromise) => {
    if (signal?.aborted) {
      rejectPromise(new RunnerError('RUNNER_DENIED', 'execution was cancelled'));
      return;
    }
    let settled = false;
    let termination = null;
    let killTimer = null;
    const outState = { chunks: [], length: 0 };
    const errState = { chunks: [], length: 0 };
    let child;
    try {
      child = spawn(command, args, {
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });
    } catch (error) {
      rejectPromise(error);
      return;
    }
    collect(child.stdout, outState);
    collect(child.stderr, errState);

    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (killTimer !== null) clearTimeout(killTimer);
      signal?.removeEventListener?.('abort', onAbort);
      fn(value);
    };
    const kill = () => {
      try {
        child.kill('SIGKILL');
      } catch {
        // already gone
      }
    };
    const terminate = (error) => {
      if (termination !== null) return;
      termination = error;
      kill();
      // Wait briefly for close so cleanup does not run against a live process.
      killTimer = setTimeout(() => finish(rejectPromise, error), 3000);
    };
    const onAbort = () => {
      terminate(new RunnerError('RUNNER_DENIED', 'execution was cancelled'));
    };
    const timer = setTimeout(() => {
      terminate(
        new RunnerError('RUNNER_BACKEND_FAILED', `${label} timed out after ${timeoutMs} ms`),
      );
    }, timeoutMs);
    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }
    child.on('error', (error) => {
      finish(rejectPromise, error);
    });
    child.on('close', (code, signalName) => {
      const result = {
        code,
        signal: signalName,
        stdout: Buffer.concat(outState.chunks).toString('utf8'),
        stderr: Buffer.concat(errState.chunks).toString('utf8'),
      };
      if (termination !== null) finish(rejectPromise, termination);
      else finish(resolvePromise, result);
    });
  });
}

/**
 * Run a fixed command inside the bubblewrap sandbox. The binary is re-probed on
 * every call so a runner that loses bubblewrap fails closed instead of falling
 * back to direct host execution.
 */
export async function runBwrapCommand({
  workdir,
  command,
  args,
  timeoutMs,
  signal,
  env = process.env,
  schemdrawPath = '',
  label = command,
}) {
  const binaries = resolveBinaries(env);
  assertBwrapAvailable(env);
  // Fixed POSIX shell wrapper applies resource limits, then execs the fixed
  // command. It interpolates no request data.
  const limits =
    'ulimit -v 2097152 2>/dev/null || exit 126; ulimit -f 16384 2>/dev/null || exit 126; ulimit -t 120 2>/dev/null || exit 126; ulimit -n 64 2>/dev/null || exit 126; exec "$@"';
  const bwrapArgs = buildBwrapArgs({
    workdir,
    command: '/bin/sh',
    args: ['-c', limits, 'sh', command, ...args],
    schemdrawPath,
    procMode: binaries.procMode,
  });
  try {
    return await runProcess(binaries.bwrap, bwrapArgs, {
      timeoutMs,
      signal,
      // Never pass the daemon environment (which holds the shared secret) into
      // the sandbox launcher.
      env: { PATH: binaries.path },
      label,
    });
  } catch (error) {
    if (error instanceof RunnerError) throw error;
    if (error?.code === 'ENOENT')
      fail('RUNNER_BACKEND_FAILED', `bubblewrap is unavailable: ${binaries.bwrap}`);
    fail(
      'RUNNER_BACKEND_FAILED',
      `backend command could not start: ${error?.code ?? error?.message ?? 'unknown error'}`,
    );
  }
}

export function assertExit(result, label) {
  if (result.code === 0) return result;
  const detail = (result.stderr || result.stdout || '').trim().split('\n').slice(-4).join(' | ');
  fail(
    'RUNNER_BACKEND_FAILED',
    `${label} exited with ${result.code ?? result.signal}${detail ? `: ${detail.slice(0, 300)}` : ''}`,
  );
}

export function createWorkdir(prefix = 'dsh-schematic-runner-') {
  return mkdtempSync(join(tmpdir(), prefix));
}

/** Remove only a workdir this process created under the system temp root. */
export function removeWorkdir(workdir) {
  if (typeof workdir !== 'string') return;
  const root = resolve(tmpdir());
  const target = resolve(workdir);
  if (target === root || !target.startsWith(`${root}${sep}`)) return;
  try {
    rmSync(target, { recursive: true, force: true, maxRetries: 3 });
  } catch {
    // Cleanup must not replace the backend result or its error.
  }
}

/**
 * Read an artifact without following links. The file must be a regular,
 * single-link file of a bounded size; symbolic links and hard links are
 * rejected before their target bytes are read.
 */
export function readArtifact(path, { limit = ARTIFACT_LIMIT_BYTES } = {}) {
  const noFollow = constants.O_NOFOLLOW ?? 0;
  const nonBlock = constants.O_NONBLOCK ?? 0;
  // Reject links and special files before opening. FIFOs in particular would
  // otherwise block open() forever; O_NONBLOCK below closes that race.
  let before;
  try {
    before = lstatSync(path);
  } catch (error) {
    if (error.code === 'ENOENT') fail('RUNNER_BACKEND_FAILED', 'backend produced no artifact');
    fail('RUNNER_BACKEND_FAILED', 'backend artifact could not be inspected');
  }
  if (before.isSymbolicLink())
    fail('RUNNER_BACKEND_FAILED', 'backend artifact must not be a symbolic link');
  if (!before.isFile()) fail('RUNNER_BACKEND_FAILED', 'backend artifact is not a regular file');
  let fd;
  try {
    fd = openSync(path, constants.O_RDONLY | noFollow | nonBlock);
  } catch (error) {
    if (error.code === 'ELOOP')
      fail('RUNNER_BACKEND_FAILED', 'backend artifact must not be a symbolic link');
    if (error.code === 'ENOENT') fail('RUNNER_BACKEND_FAILED', 'backend produced no artifact');
    fail('RUNNER_BACKEND_FAILED', 'backend artifact could not be opened');
  }
  try {
    const info = fstatSync(fd);
    if (!info.isFile()) fail('RUNNER_BACKEND_FAILED', 'backend artifact is not a regular file');
    if (info.nlink !== 1)
      fail('RUNNER_BACKEND_FAILED', 'backend artifact must have exactly one hard link');
    if (info.size <= 0) fail('RUNNER_BACKEND_FAILED', 'backend produced an empty artifact');
    if (info.size > limit) fail('RUNNER_BACKEND_FAILED', `backend artifact exceeds ${limit} bytes`);
    const buffer = Buffer.alloc(info.size);
    let offset = 0;
    while (offset < buffer.length) {
      const read = readSync(fd, buffer, offset, buffer.length - offset, offset);
      if (read <= 0) fail('RUNNER_BACKEND_FAILED', 'backend artifact ended unexpectedly');
      offset += read;
    }
    // A file that grew after fstat would be truncated silently; reject instead.
    if (readSync(fd, Buffer.alloc(1), 0, 1, offset) > 0)
      fail('RUNNER_BACKEND_FAILED', `backend artifact exceeds ${limit} bytes`);
    return buffer;
  } finally {
    closeSync(fd);
  }
}

/** Validate an in-memory artifact returned by an injected executor. */
export function validateArtifactBuffer(value, { format, limit = ARTIFACT_LIMIT_BYTES }) {
  if (!(value instanceof Uint8Array))
    fail('RUNNER_BACKEND_FAILED', 'executor artifact must be a Uint8Array or Buffer');
  const buffer = Buffer.isBuffer(value) ? value : Buffer.from(value);
  if (buffer.length === 0) fail('RUNNER_BACKEND_FAILED', 'executor produced an empty artifact');
  if (buffer.length > limit)
    fail('RUNNER_BACKEND_FAILED', `executor artifact exceeds ${limit} bytes`);
  if (format === 'svg') assertSvgArtifact(buffer);
  return buffer;
}

/** Type check for SVG: valid UTF-8, an `<svg` root near the start, no script. */
export function assertSvgArtifact(buffer) {
  const text = buffer.toString('utf8');
  if (!Buffer.from(text, 'utf8').equals(buffer))
    fail('RUNNER_BACKEND_FAILED', 'SVG artifact is not valid UTF-8 text');
  if (text.includes('\u0000')) fail('RUNNER_BACKEND_FAILED', 'SVG artifact contains NUL bytes');
  const head = text.replace(/^\uFEFF/u, '').trimStart();
  const index = head.search(/<svg(?:\s|>)/iu);
  if (index < 0 || index > 4096)
    fail('RUNNER_BACKEND_FAILED', 'artifact does not look like an SVG document');
  if (/<script(?:\s|>)/iu.test(text))
    fail('RUNNER_BACKEND_FAILED', 'SVG artifact contains script content');
  if (/javascript:/iu.test(text))
    fail('RUNNER_BACKEND_FAILED', 'SVG artifact contains a javascript URL');
}

export function isAbortError(error) {
  return (
    error?.name === 'AbortError' || error?.code === 'ABORT_ERR' || error?.code === 'RUNNER_DENIED'
  );
}
