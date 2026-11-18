import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';

export class RenderExecutionError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'RenderExecutionError';
    this.code = code;
    this.details = details;
  }
}
const fail = (code, message, details) => {
  throw new RenderExecutionError(code, message, details);
};
const KNOWN = Object.freeze({ circuitikz: ['pdflatex', 'dvisvgm'], schemdraw: ['python'] });
function digest(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}
function executableFor(backend) {
  return KNOWN[backend]?.[0];
}
export function validateExecutionOptions(options = {}) {
  if (!options || typeof options !== 'object' || Array.isArray(options))
    fail('RENDER_EXECUTION_INVALID', 'execution options must be an object');
  const backend = options.backend;
  if (!['circuitikz', 'schemdraw'].includes(backend))
    fail('RENDER_EXECUTION_UNSUPPORTED', `backend cannot execute: ${String(backend)}`);
  if (options.command !== undefined || options.cwd !== undefined || options.env !== undefined)
    fail('RENDER_EXECUTION_UNSUPPORTED', 'custom command, cwd and environment are not accepted');
  const timeoutMs = options.timeoutMs ?? 30_000;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 120_000)
    fail('RENDER_EXECUTION_INVALID', 'timeoutMs must be between 100 and 120000');
  return { backend, timeoutMs, executable: executableFor(backend) };
}
export async function detectExecutor(backend, { run = defaultProbe } = {}) {
  const { executable } = validateExecutionOptions({ backend });
  const version = await run(executable, ['--version']);
  if (!version.ok)
    return {
      backend,
      available: false,
      code: 'RENDER_DEPENDENCY_MISSING',
      executable,
      reason: version.reason,
    };
  return {
    backend,
    available: true,
    executable,
    version: version.output.split(/\r?\n/u)[0].slice(0, 500),
  };
}
async function defaultProbe(executable, args) {
  return new Promise((resolveResult) => {
    const child = spawn(executable, args, {
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', (chunk) => {
      output += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      output += chunk.toString();
    });
    child.once('error', (error) =>
      resolveResult({ ok: false, reason: error.code ?? 'spawn-error' }),
    );
    child.once('exit', (code) =>
      resolveResult({ ok: code === 0, output: output.slice(0, 4096), reason: `exit:${code}` }),
    );
  });
}
function runBounded(executable, args, cwd, timeoutMs) {
  return new Promise((resolveResult) => {
    const child = spawn(executable, args, {
      shell: false,
      cwd,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '',
      stderr = '',
      settled = false;
    const finish = (value) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolveResult(value);
      }
    };
    const timer = setTimeout(() => {
      child.kill();
      finish({ ok: false, reason: 'timeout' });
    }, timeoutMs);
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
      if (stdout.length > 65536) child.kill();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
      if (stderr.length > 65536) child.kill();
    });
    child.once('error', (error) => finish({ ok: false, reason: error.code ?? 'spawn-error' }));
    child.once('exit', (code) =>
      finish({
        ok: code === 0,
        code,
        stdout: stdout.slice(0, 65536),
        stderr: stderr.slice(0, 65536),
      }),
    );
  });
}
async function writeSource(root, backend, source) {
  const name = backend === 'circuitikz' ? 'diagram.tex' : 'diagram.py';
  const path = join(root, name);
  await writeFile(path, source, { encoding: 'utf8', flag: 'wx' });
  return { path, name };
}
export async function executeGeneratedSource({ backend, source, ...options }) {
  const normalized = validateExecutionOptions({ backend, ...options });
  if (typeof source !== 'string' || source.length === 0 || source.length > 1_000_000)
    fail('RENDER_EXECUTION_INVALID', 'generated source must be a non-empty string under 1 MiB');
  const capability = await detectExecutor(backend);
  if (!capability.available)
    fail(capability.code, `${normalized.executable} is unavailable`, capability);
  const root = await mkdtemp(join(tmpdir(), 'dsh-schematic-render-'));
  try {
    const input = await writeSource(root, backend, source);
    let command, args;
    if (backend === 'circuitikz') {
      command = normalized.executable;
      args = [input.name];
    } else {
      command = normalized.executable;
      args = [input.name];
    }
    const result = await runBounded(command, args, root, normalized.timeoutMs);
    if (!result.ok)
      fail('RENDER_EXECUTION_FAILED', 'renderer execution failed', {
        backend,
        reason: result.reason,
        stderr: result.stderr?.slice(0, 2048),
      });
    const outputPath =
      backend === 'circuitikz' ? join(root, 'diagram.pdf') : join(root, 'diagram.svg');
    let output;
    try {
      output = await readFile(outputPath);
    } catch {
      fail('RENDER_OUTPUT_MISSING', 'renderer exited without the expected output', {
        backend,
        outputPath: 'diagram.' + (backend === 'circuitikz' ? 'pdf' : 'svg'),
      });
    }
    return {
      backend,
      source_execution: 'executed',
      executable: normalized.executable,
      format: backend === 'circuitikz' ? 'pdf' : 'svg',
      bytes: output.byteLength,
      sha256: digest(output),
      artifact: output,
    };
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
export function executionPolicy() {
  return {
    shell: false,
    network: 'disabled-by-process-contract',
    cwd: 'unique-temporary-directory',
    timeoutMs: [100, 120000],
    maxCapturedBytes: 65536,
    sourceLimitBytes: 1000000,
    cleanup: 'always',
  };
}
