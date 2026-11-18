/**
 * Controlled backend execution boundary.
 *
 * The executor owns no process, filesystem, or network capability. It validates
 * a request plus an artifact returned by a trusted runner that the Host injects
 * as the second argument. Sandboxing, timeout enforcement, and network policy
 * belong to that runner and the Host; this module must not claim them.
 */
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';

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

const SOURCE_LIMIT_BYTES = 1_000_000;
const ARTIFACT_LIMIT_BYTES = 8 * 1024 * 1024;
const VERSION_LIMIT = 200;
const TIMEOUT_MIN_MS = 100;
const TIMEOUT_MAX_MS = 120_000;
const DEFAULT_TIMEOUT_MS = 30_000;

/** Output formats a backend may produce; the runner must pick one of them. */
const BACKEND_FORMATS = Object.freeze({
  circuitikz: Object.freeze(['pdf', 'svg', 'png']),
  schemdraw: Object.freeze(['svg', 'png']),
});

/** Expected executables, used only as read-only labels by detectExecutor. */
const BACKEND_EXECUTABLES = Object.freeze({
  circuitikz: 'pdflatex',
  schemdraw: 'python',
});

// Request fields are an allowlist: runner, command, cwd, env, paths, etc. are
// rejected even if a caller forwards an unexpected object.
const REQUEST_KEYS = new Set(['backend', 'source', 'timeoutMs']);
const CONTROL_KEYS = new Set(['runner', 'signal']);

function isPlainObject(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function digest(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

export function validateExecutionOptions(options = {}) {
  if (!isPlainObject(options))
    fail('RENDER_EXECUTION_INVALID', 'execution options must be an object');
  for (const key of Object.keys(options)) {
    if (!REQUEST_KEYS.has(key))
      fail('RENDER_EXECUTION_UNSUPPORTED', `execution option is not accepted: ${key}`, {
        field: key,
      });
  }
  const backend = options.backend;
  if (typeof backend !== 'string' || !Object.hasOwn(BACKEND_FORMATS, backend))
    fail('RENDER_EXECUTION_UNSUPPORTED', 'backend must be circuitikz or schemdraw');
  const timeoutMs = options.timeoutMs === undefined ? DEFAULT_TIMEOUT_MS : options.timeoutMs;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < TIMEOUT_MIN_MS || timeoutMs > TIMEOUT_MAX_MS)
    fail(
      'RENDER_EXECUTION_INVALID',
      `timeoutMs must be between ${TIMEOUT_MIN_MS} and ${TIMEOUT_MAX_MS}`,
    );
  return { backend, timeoutMs, executable: BACKEND_EXECUTABLES[backend] };
}

function validateControl(control) {
  if (!isPlainObject(control))
    fail('RENDER_EXECUTION_INVALID', 'executor control must be an object');
  for (const key of Object.keys(control)) {
    if (!CONTROL_KEYS.has(key))
      fail('RENDER_EXECUTION_INVALID', `executor control is not accepted: ${key}`, { field: key });
  }
  if (typeof control.runner !== 'function')
    fail(
      'SANDBOX_DENIED',
      'generated source execution requires an injected trusted runner; the executor starts no process',
    );
  const { signal } = control;
  if (
    signal !== undefined &&
    (typeof signal !== 'object' ||
      signal === null ||
      typeof signal.aborted !== 'boolean' ||
      typeof signal.addEventListener !== 'function')
  )
    fail('RENDER_EXECUTION_INVALID', 'signal must be an AbortSignal');
  return { runner: control.runner, signal };
}

function validateSource(source) {
  if (typeof source !== 'string' || source.length === 0)
    fail('RENDER_EXECUTION_INVALID', 'generated source must be a non-empty string');
  const sourceBytes = Buffer.byteLength(source, 'utf8');
  if (sourceBytes > SOURCE_LIMIT_BYTES)
    fail('RENDER_EXECUTION_INVALID', `generated source exceeds ${SOURCE_LIMIT_BYTES} UTF-8 bytes`, {
      sourceBytes,
      sourceLimitBytes: SOURCE_LIMIT_BYTES,
    });
  return sourceBytes;
}

function validateRunnerResult(result, backend) {
  if (!isPlainObject(result))
    fail('RENDER_EXECUTION_INVALID', 'runner must return a result object', { backend });
  const { format, artifact, version } = result;
  if (typeof format !== 'string' || !BACKEND_FORMATS[backend].includes(format))
    fail('RENDER_EXECUTION_INVALID', `runner returned an unsupported ${backend} format`, {
      backend,
      format: typeof format === 'string' ? format.slice(0, 32) : typeof format,
    });
  if (!(artifact instanceof Uint8Array))
    fail('RENDER_EXECUTION_INVALID', 'runner artifact must be a Uint8Array or Buffer', {
      backend,
    });
  if (artifact.byteLength === 0)
    fail('RENDER_OUTPUT_MISSING', 'runner produced an empty artifact', { backend });
  if (artifact.byteLength > ARTIFACT_LIMIT_BYTES)
    fail('RENDER_OUTPUT_TOO_LARGE', `runner artifact exceeds ${ARTIFACT_LIMIT_BYTES} bytes`, {
      backend,
      artifactBytes: artifact.byteLength,
      artifactLimitBytes: ARTIFACT_LIMIT_BYTES,
    });
  if (typeof version !== 'string' || version.trim().length === 0)
    fail('RENDER_EXECUTION_INVALID', 'runner must report a non-empty backend version', {
      backend,
    });
  if (version.length > VERSION_LIMIT)
    fail('RENDER_EXECUTION_INVALID', `runner version exceeds ${VERSION_LIMIT} characters`, {
      backend,
    });
  return { format, artifact, version: version.trim() };
}

/**
 * Execute generated source through an injected runner.
 *
 * @param {{backend: string, source: string, timeoutMs?: number}} request
 * @param {{runner?: Function, signal?: AbortSignal}} control trusted Host wiring
 */
export async function executeGeneratedSource(request, control = {}) {
  if (!isPlainObject(request))
    fail('RENDER_EXECUTION_INVALID', 'execution request must be an object');
  const normalized = validateExecutionOptions(request);
  const { source } = request;
  const sourceBytes = validateSource(source);
  const { runner, signal } = validateControl(control);
  if (signal?.aborted)
    fail('RENDER_EXECUTION_ABORTED', 'execution was aborted before the runner was invoked', {
      backend: normalized.backend,
    });

  let raw;
  try {
    raw = await runner(
      Object.freeze({
        backend: normalized.backend,
        source: request.source,
        timeoutMs: normalized.timeoutMs,
        signal,
      }),
    );
  } catch (error) {
    if (error instanceof RenderExecutionError) throw error;
    if (error?.name === 'AbortError' || error?.code === 'ABORT_ERR')
      fail('RENDER_EXECUTION_ABORTED', 'execution was aborted by the runner', {
        backend: normalized.backend,
      });
    fail('RENDER_EXECUTION_FAILED', 'renderer runner failed', {
      backend: normalized.backend,
      reason: error?.code ?? error?.name ?? 'runner-error',
    });
  }

  if (signal?.aborted)
    fail(
      'RENDER_EXECUTION_ABORTED',
      'execution was aborted before the runner artifact was accepted',
      { backend: normalized.backend },
    );

  const output = validateRunnerResult(raw, normalized.backend);
  const artifact = Buffer.from(output.artifact);
  return {
    backend: normalized.backend,
    format: output.format,
    version: output.version,
    bytes: output.artifact.byteLength,
    sha256: digest(output.artifact),
    source_sha256: digest(Buffer.from(request.source, 'utf8')),
    artifact_base64: artifact.toString('base64'),
    source_execution: 'executed',
    source_bytes: sourceBytes,
  };
}

/**
 * Read-only dependency probe. The probe function must be injected; this module
 * never starts a process on its own and never treats a missing probe as
 * a positive capability.
 */
export async function detectExecutor(backend, probe = {}) {
  const normalized = validateExecutionOptions({ backend });
  if (!isPlainObject(probe) || typeof probe.run !== 'function')
    fail('SANDBOX_DENIED', 'dependency probing requires an injected read-only probe');
  const { executable } = normalized;
  let result;
  try {
    result = await probe.run(executable, ['--version']);
  } catch (error) {
    return {
      backend,
      available: false,
      code: 'RENDER_DEPENDENCY_MISSING',
      executable,
      reason: error?.code ?? 'probe-error',
    };
  }
  if (!isPlainObject(result) || result.ok !== true)
    return {
      backend,
      available: false,
      code: 'RENDER_DEPENDENCY_MISSING',
      executable,
      reason:
        isPlainObject(result) && typeof result.reason === 'string'
          ? result.reason.slice(0, 200)
          : 'probe-failed',
    };
  const output = typeof result.output === 'string' ? result.output : '';
  return {
    backend,
    available: true,
    executable,
    version: output.split(/\r?\n/u)[0].slice(0, 500) || 'unknown',
  };
}

export function executionPolicy() {
  return Object.freeze({
    execution: 'injected-runner-only',
    runner: 'second-argument',
    processSpawn: false,
    shell: false,
    networkIsolation: 'not-provided-by-executor',
    filesystemIsolation: 'not-provided-by-executor',
    timeoutEnforcement: 'runner-owned',
    cancellation: 'abort-signal-forwarded-to-runner',
    sourceLimitBytes: SOURCE_LIMIT_BYTES,
    artifactLimitBytes: ARTIFACT_LIMIT_BYTES,
    backends: Object.freeze(Object.keys(BACKEND_FORMATS)),
    timeoutMs: Object.freeze([TIMEOUT_MIN_MS, TIMEOUT_MAX_MS]),
  });
}
