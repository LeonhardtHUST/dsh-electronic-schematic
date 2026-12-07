/**
 * Backend execution wiring for generated sources.
 *
 * The default runtime is the independent operator-managed runner reached over a
 * Unix socket (`runner-client.js`). This plugin starts no backend process on
 * that path and never falls back to direct execution. The legacy bubblewrap
 * implementation below is retained only as an operator-reviewable reference:
 * it is not wired by `createExecutionRuntime` and is not the default path.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRunnerClient } from './runner-client.js';

const ARTIFACT_LIMIT_BYTES = 8 * 1024 * 1024;
const OUTPUT_LIMIT_BYTES = 256 * 1024;
const DEFAULT_PATH = '/usr/bin:/bin:/usr/local/bin';

function isEnabled(readConfig) {
  try {
    return readConfig()?.allowBackendExecution === true;
  } catch {
    return false;
  }
}

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function abortExecution() {
  const error = new Error('execution aborted');
  error.name = 'AbortError';
  return error;
}

function budget(deadline) {
  const remaining = deadline - Date.now();
  if (remaining <= 0) throw fail('RENDER_EXECUTION_FAILED', 'execution budget exhausted');
  return remaining;
}

function collect(stream, state) {
  if (!stream) return;
  stream.on('data', (chunk) => {
    const remaining = OUTPUT_LIMIT_BYTES - state.length;
    if (remaining > 0) state.chunks.push(chunk.subarray(0, remaining));
    state.length += chunk.length;
  });
}

function runProcess(command, args, { timeoutMs, signal, env }) {
  return new Promise((resolve, reject) => {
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
      reject(error);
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
      killTimer = setTimeout(() => finish(reject, error), 3000);
    };
    const onAbort = () => {
      const error = new Error('execution aborted');
      error.name = 'AbortError';
      terminate(error);
    };
    const timer = setTimeout(() => {
      terminate(fail('RENDER_EXECUTION_FAILED', `command timed out after ${timeoutMs} ms`));
    }, timeoutMs);
    if (signal) {
      if (signal.aborted) return onAbort();
      signal.addEventListener('abort', onAbort, { once: true });
    }
    child.on('error', (error) => finish(reject, error));
    child.on('close', (code, signalName) => {
      const result = {
        code,
        signal: signalName,
        stdout: Buffer.concat(outState.chunks).toString('utf8'),
        stderr: Buffer.concat(errState.chunks).toString('utf8'),
      };
      if (termination !== null) finish(reject, termination);
      else finish(resolve, result);
    });
  });
}

function assertExit(result, label) {
  if (result.code !== 0) {
    const detail = (result.stderr || result.stdout).trim().split('\n').slice(-4).join(' | ');
    const error = fail(
      'RENDER_EXECUTION_FAILED',
      `${label} exited with ${result.code ?? result.signal}${detail ? `: ${detail.slice(0, 300)}` : ''}`,
    );
    throw error;
  }
}

/** Fixed bubblewrap argv; exported for unit tests and operator review. */
export function buildBwrapArgs({ workdir, command, args, schemdrawPath }) {
  const bound = [
    '/usr',
    '/lib',
    '/lib64',
    '/bin',
    '/etc/fonts',
    '/etc/texmf',
    '/var/lib/texmf',
  ].filter((path) => existsSync(path));
  // Whitelist system roots; never bind the user's home or the repository root.
  const bwrap = [];
  for (const path of bound) bwrap.push('--ro-bind', path, path);
  bwrap.push(
    '--dev',
    '/dev',
    '--proc',
    '/proc',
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
    bwrap.push('--ro-bind', schemdrawPath, '/opt/schemdraw');
    bwrap.push('--setenv', 'PYTHONPATH', '/opt/schemdraw');
  }
  bwrap.push('--', command, ...args);
  return bwrap;
}

function requireBinary(command, pathEnv = DEFAULT_PATH) {
  // Read-only version probe; generated source is only ever passed to the
  // sandboxed invocation below, never to this host-side probe.
  const probe = spawnSync(command, ['--version'], {
    encoding: 'utf8',
    timeout: 5000,
    env: { PATH: pathEnv },
  });
  if (probe.error || probe.status !== 0) {
    throw fail('RENDER_UNAVAILABLE', `required backend command is unavailable: ${command}`);
  }
  return `${command}: ${(probe.stdout || probe.stderr || '').split('\n')[0].slice(0, 120)}`;
}

/**
 * Legacy bubblewrap runtime. Not wired by `createExecutionRuntime`; the default
 * path is the independent runner. Kept for operator review and compatibility.
 * @param {{readConfig: () => object, env?: NodeJS.ProcessEnv}} options
 */
export function createLegacyBwrapRuntime({ readConfig, env = process.env }) {
  const enabled = () => isEnabled(readConfig);
  const bwrap = env.DSH_SCHEMATIC_BWRAP || 'bwrap';
  const latex = env.DSH_SCHEMATIC_LATEX || 'latex';
  const dvisvgm = env.DSH_SCHEMATIC_DVISVGM || 'dvisvgm';
  const python = env.DSH_SCHEMATIC_PYTHON || 'python3';
  const ngspice = env.DSH_SCHEMATIC_NGSPICE || 'ngspice';
  const schemdrawPath = env.DSH_SCHEMATIC_SCHEMDRAW_PATH || '';

  async function runSandboxed(workdir, command, args, timeoutMs, signal) {
    if (signal?.aborted) throw abortExecution();
    requireBinary(bwrap, env.PATH ?? DEFAULT_PATH);
    // Fixed POSIX shell wrapper only applies resource limits, then execs the
    // fixed backend command. It does not interpolate request data.
    const limits =
      'ulimit -v 2097152 2>/dev/null || exit 126; ulimit -f 16384 2>/dev/null || exit 126; ulimit -t 120 2>/dev/null || exit 126; ulimit -n 64 2>/dev/null || exit 126; exec "$@"';
    const bwrapArgs = buildBwrapArgs({
      workdir,
      command: '/bin/sh',
      args: ['-c', limits, 'sh', command, ...args],
      schemdrawPath: command === python ? schemdrawPath : '',
    });
    // Do not pass the plugin process environment into the wrapper; the
    // sandboxed command already starts with --clearenv.
    return runProcess(bwrap, bwrapArgs, {
      timeoutMs,
      signal,
      env: { PATH: env.PATH ?? DEFAULT_PATH },
    });
  }

  async function renderRunner({ backend, source, timeoutMs, signal }) {
    if (!enabled()) throw fail('SANDBOX_DENIED', 'backend execution is disabled in settings');
    if (signal?.aborted) throw abortExecution();
    const deadline = Date.now() + timeoutMs;
    const workdir = mkdtempSync(join(tmpdir(), 'dsh-render-'));
    try {
      if (backend === 'circuitikz') {
        writeFileSync(join(workdir, 'diagram.tex'), source, 'utf8');
        const tex = await runSandboxed(
          workdir,
          latex,
          ['-interaction=nonstopmode', '-halt-on-error', '-no-shell-escape', 'diagram.tex'],
          budget(deadline),
          signal,
        );
        assertExit(tex, 'latex');
        const svgRun = await runSandboxed(
          workdir,
          dvisvgm,
          ['--bbox=min', '--output=diagram.svg', 'diagram.dvi'],
          budget(deadline),
          signal,
        );
        assertExit(svgRun, 'dvisvgm');
        const artifact = readBounded(join(workdir, 'diagram.svg'));
        const version =
          /This is pdfTeX, Version ([^\s]+)/u.exec(tex.stdout)?.[1]?.slice(0, 120) ?? 'pdfTeX';
        return { format: 'svg', artifact, version };
      }
      if (backend === 'schemdraw') {
        requireBinary(python, env.PATH ?? DEFAULT_PATH);
        const probe = await runSandboxed(
          workdir,
          python,
          ['-c', 'import schemdraw; print(schemdraw.__version__)'],
          Math.min(15_000, budget(deadline)),
          signal,
        );
        assertExit(probe, 'schemdraw probe');
        writeFileSync(join(workdir, 'diagram.py'), source, 'utf8');
        const run = await runSandboxed(
          workdir,
          python,
          ['-B', 'diagram.py'],
          budget(deadline),
          signal,
        );
        assertExit(run, 'schemdraw');
        const artifact = readBounded(join(workdir, 'diagram.svg'));
        return { format: 'svg', artifact, version: `schemdraw ${probe.stdout.trim()}` };
      }
      throw fail('RENDER_EXECUTION_FAILED', `unsupported backend: ${backend}`);
    } finally {
      try {
        rmSync(workdir, { recursive: true, force: true });
      } catch {
        // Cleanup must not replace the backend result or its error.
      }
    }
  }

  async function simulationRunner({ netlist, timeoutMs = 30_000, signal }) {
    if (!enabled()) throw fail('SIMULATION_AUTH_REQUIRED', 'backend execution is disabled');
    if (signal?.aborted) throw abortExecution();
    const deadline = Date.now() + timeoutMs;
    const workdir = mkdtempSync(join(tmpdir(), 'dsh-sim-'));
    try {
      const deck = netlist.replace(/\n\.end\n?$/u, '\n.op\n.end\n');
      writeFileSync(join(workdir, 'run.cir'), deck, 'utf8');
      const probe = await runSandboxed(
        workdir,
        ngspice,
        ['--version'],
        Math.min(10_000, budget(deadline)),
        signal,
      );
      const run = await runSandboxed(workdir, ngspice, ['-b', 'run.cir'], budget(deadline), signal);
      assertExit(run, 'ngspice');
      const text = `${run.stdout}\n${run.stderr}`;
      const versionText = `${probe.stdout}\n${probe.stderr}`;
      const signals = [];
      const seen = new Set();
      const add = (name, value) => {
        if (seen.has(name)) return;
        seen.add(name);
        signals.push({ name, values: [value] });
      };
      const voltagePart = text.split(/Node\s+Voltage/iu)[1]?.split(/Source\s+Current/iu)[0] ?? '';
      for (const match of voltagePart.matchAll(
        /^\s*([A-Za-z_][\w().#-]*)\s+(-?[0-9.]+e[+-]?[0-9]+)\s*$/gmu,
      )) {
        add(`v(${match[1].toLowerCase()})`, Number(match[2]));
      }
      const currentPart = text.split(/Source\s+Current/iu)[1] ?? '';
      for (const match of currentPart.matchAll(
        /^\s*([A-Za-z_][\w().#-]*#branch)\s+(-?[0-9.]+e[+-]?[0-9]+)\s*$/gmu,
      )) {
        add(`i(${match[1].slice(0, -7).toLowerCase()})`, Number(match[2]));
      }
      if (!signals.length)
        throw fail('SIMULATION_FAILED', 'ngspice produced no operating-point signals');
      const version = /ngspice-\d+/u.exec(versionText)?.[0] ?? 'ngspice';
      return { status: 'completed', version, signals };
    } finally {
      try {
        rmSync(workdir, { recursive: true, force: true });
      } catch {
        // Cleanup must not replace the backend result or its error.
      }
    }
  }

  return {
    authorizeRender: async () => enabled(),
    authorizeSimulation: async () => enabled(),
    renderRunner,
    simulationRunner,
  };
}

function readBounded(path) {
  const info = lstatSync(path);
  if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1)
    throw fail('RENDER_OUTPUT_MISSING', 'backend artifact is not a regular single-link file');
  if (info.size <= 0) throw fail('RENDER_OUTPUT_MISSING', 'backend produced no artifact');
  if (info.size > ARTIFACT_LIMIT_BYTES)
    throw fail('RENDER_OUTPUT_TOO_LARGE', `artifact exceeds ${ARTIFACT_LIMIT_BYTES} bytes`);
  return readFileSync(path);
}

/**
 * Create the execution callbacks consumed by `createOperations`.
 *
 * The only backend path is the independent runner. `renderRunner` and
 * `simulationRunner` forward one already-authorized request; authorization,
 * hashing and receipt verification live in `operations.js` and
 * `runner-client.js`. A missing socket/secret is `RUNNER_UNAVAILABLE`; this
 * runtime never falls back to the legacy bubblewrap implementation.
 *
 * @param {{readConfig: () => object, env?: NodeJS.ProcessEnv, runnerClient?: object}} options
 */
export function createExecutionRuntime({ readConfig, env = process.env, runnerClient } = {}) {
  const client = runnerClient ?? createRunnerClient({ readConfig, env });

  async function renderRunner({ backend, source, timeoutMs, grant, signal } = {}) {
    return client.render({ backend, source, timeoutMs, grant, signal });
  }

  async function simulationRunner({
    analysis,
    netlist,
    netlist_sha256,
    timeoutMs,
    grant,
    signal,
  } = {}) {
    return client.simulate({ analysis, netlist, netlist_sha256, timeoutMs, grant, signal });
  }

  return { renderRunner, simulationRunner, runnerClient: client };
}
