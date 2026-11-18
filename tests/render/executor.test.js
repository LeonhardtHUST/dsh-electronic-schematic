import test from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import {
  detectExecutor,
  executeGeneratedSource,
  executionPolicy,
  validateExecutionOptions,
} from '../../src/render/executor.js';

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

async function expectCode(promise, code) {
  await assert.rejects(promise, (error) => {
    assert.equal(error.code, code);
    return true;
  });
}

const SOURCE = 'import schemdraw\n';
const ARTIFACT = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>');

function fixture(result, calls = []) {
  return async (input) => {
    calls.push(input);
    return typeof result === 'function' ? result(input) : result;
  };
}

test('execution options are an allowlist and reject unsupported backends', () => {
  assert.deepEqual(validateExecutionOptions({ backend: 'circuitikz' }), {
    backend: 'circuitikz',
    timeoutMs: 30000,
    executable: 'pdflatex',
  });
  assert.throws(
    () => validateExecutionOptions({ backend: 'svg' }),
    (error) => error.code === 'RENDER_EXECUTION_UNSUPPORTED',
  );
  for (const key of ['command', 'cwd', 'env', 'runner', 'path', 'executable']) {
    assert.throws(
      () => validateExecutionOptions({ backend: 'schemdraw', [key]: 'evil' }),
      (error) => {
        assert.equal(error.code, 'RENDER_EXECUTION_UNSUPPORTED');
        assert.equal(error.details.field, key);
        return true;
      },
    );
  }
  for (const timeoutMs of [10, 99, 0, 120001, 1.5, '30000', null]) {
    assert.throws(
      () => validateExecutionOptions({ backend: 'schemdraw', timeoutMs }),
      (error) => error.code === 'RENDER_EXECUTION_INVALID',
    );
  }
  for (const options of [null, [], 'schemdraw']) {
    assert.throws(
      () => validateExecutionOptions(options),
      (error) => error.code === 'RENDER_EXECUTION_INVALID',
    );
  }
});

test('no injected runner is denied without any fallback execution', async () => {
  await expectCode(
    executeGeneratedSource({ backend: 'schemdraw', source: SOURCE }),
    'SANDBOX_DENIED',
  );
  await expectCode(
    executeGeneratedSource({ backend: 'schemdraw', source: SOURCE }, {}),
    'SANDBOX_DENIED',
  );
  await expectCode(
    executeGeneratedSource({ backend: 'schemdraw', source: SOURCE }, { runner: 'runner' }),
    'SANDBOX_DENIED',
  );
});

test('request-side runner, command, cwd, env or path fields are rejected before dispatch', async () => {
  let called = false;
  for (const extra of [
    { runner: async () => ({}) },
    { command: 'evil' },
    { cwd: 'C:\\' },
    { env: { TOKEN: 'x' } },
    { path: 'diagram.py' },
  ]) {
    await assert.rejects(
      executeGeneratedSource(
        { backend: 'schemdraw', source: SOURCE, ...extra },
        {
          runner: async () => {
            called = true;
            return { format: 'svg', artifact: ARTIFACT, version: 'x' };
          },
        },
      ),
      (error) => error.code === 'RENDER_EXECUTION_UNSUPPORTED',
    );
  }
  assert.equal(called, false);
});

test('unknown second-argument controls are rejected', async () => {
  await expectCode(
    executeGeneratedSource(
      { backend: 'schemdraw', source: SOURCE },
      { runner: async () => ({ format: 'svg', artifact: ARTIFACT, version: 'x' }), shell: true },
    ),
    'RENDER_EXECUTION_INVALID',
  );
});

test('successful fixture runner yields digests, base64, size and version', async () => {
  const calls = [];
  const controller = new AbortController();
  const result = await executeGeneratedSource(
    { backend: 'schemdraw', source: SOURCE, timeoutMs: 5000 },
    {
      runner: fixture({ format: 'svg', artifact: ARTIFACT, version: ' schemdraw 0.19.0 ' }, calls),
      signal: controller.signal,
    },
  );
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], {
    backend: 'schemdraw',
    source: SOURCE,
    timeoutMs: 5000,
    signal: controller.signal,
  });
  assert.deepEqual(result, {
    backend: 'schemdraw',
    format: 'svg',
    version: 'schemdraw 0.19.0',
    bytes: ARTIFACT.byteLength,
    sha256: sha256(ARTIFACT),
    source_sha256: sha256(Buffer.from(SOURCE, 'utf8')),
    artifact_base64: ARTIFACT.toString('base64'),
    source_execution: 'executed',
    source_bytes: Buffer.byteLength(SOURCE, 'utf8'),
  });
  assert.equal('artifact' in result, false);
});

test('plain Uint8Array artifacts and circuitikz PDF output are accepted', async () => {
  const artifact = new Uint8Array([0x25, 0x50, 0x44, 0x46]);
  const result = await executeGeneratedSource(
    { backend: 'circuitikz', source: '\\documentclass{standalone}' },
    { runner: fixture({ format: 'pdf', artifact, version: 'pdfTeX 3.14' }) },
  );
  assert.equal(result.format, 'pdf');
  assert.equal(result.bytes, 4);
  assert.equal(result.sha256, sha256(artifact));
  assert.equal(result.artifact_base64, Buffer.from(artifact).toString('base64'));
});

test('source is bounded by UTF-8 bytes, not JavaScript characters', async () => {
  const limit = 1_000_000;
  const exact = await executeGeneratedSource(
    { backend: 'schemdraw', source: 'a'.repeat(limit) },
    { runner: fixture({ format: 'svg', artifact: ARTIFACT, version: 'x' }) },
  );
  assert.equal(exact.source_bytes, limit);
  await expectCode(
    executeGeneratedSource(
      { backend: 'schemdraw', source: '电'.repeat(333_334) },
      { runner: fixture({ format: 'svg', artifact: ARTIFACT, version: 'x' }) },
    ),
    'RENDER_EXECUTION_INVALID',
  );
  await expectCode(
    executeGeneratedSource(
      { backend: 'schemdraw', source: '' },
      { runner: fixture({ format: 'svg', artifact: ARTIFACT, version: 'x' }) },
    ),
    'RENDER_EXECUTION_INVALID',
  );
  await expectCode(
    executeGeneratedSource(
      { backend: 'schemdraw', source: 42 },
      { runner: fixture({ format: 'svg', artifact: ARTIFACT, version: 'x' }) },
    ),
    'RENDER_EXECUTION_INVALID',
  );
});

test('runner results are checked for format, artifact type, emptiness and size', async () => {
  const base = { backend: 'schemdraw', source: SOURCE };
  for (const [result, code] of [
    [null, 'RENDER_EXECUTION_INVALID'],
    [[], 'RENDER_EXECUTION_INVALID'],
    ['svg', 'RENDER_EXECUTION_INVALID'],
    [{ format: 'pdf', artifact: ARTIFACT, version: 'x' }, 'RENDER_EXECUTION_INVALID'],
    [{ format: 'svg', artifact: '<svg/>', version: 'x' }, 'RENDER_EXECUTION_INVALID'],
    [{ format: 'svg', version: 'x' }, 'RENDER_EXECUTION_INVALID'],
    [{ format: 'svg', artifact: ARTIFACT }, 'RENDER_EXECUTION_INVALID'],
    [{ format: 'svg', artifact: ARTIFACT, version: '   ' }, 'RENDER_EXECUTION_INVALID'],
    [{ format: 'svg', artifact: ARTIFACT, version: 'v'.repeat(201) }, 'RENDER_EXECUTION_INVALID'],
    [{ format: 'svg', artifact: Buffer.alloc(0), version: 'x' }, 'RENDER_OUTPUT_MISSING'],
    [
      { format: 'svg', artifact: Buffer.alloc(8 * 1024 * 1024 + 1), version: 'x' },
      'RENDER_OUTPUT_TOO_LARGE',
    ],
  ]) {
    await expectCode(executeGeneratedSource(base, { runner: fixture(result) }), code);
  }
});

test('AbortSignal is forwarded and cancellation never returns an artifact', async () => {
  const preAborted = new AbortController();
  preAborted.abort();
  let called = 0;
  await expectCode(
    executeGeneratedSource(
      { backend: 'schemdraw', source: SOURCE },
      {
        runner: async () => {
          called += 1;
          return { format: 'svg', artifact: ARTIFACT, version: 'x' };
        },
        signal: preAborted.signal,
      },
    ),
    'RENDER_EXECUTION_ABORTED',
  );
  assert.equal(called, 0);

  const abortError = new Error('cancelled');
  abortError.name = 'AbortError';
  await expectCode(
    executeGeneratedSource(
      { backend: 'schemdraw', source: SOURCE },
      {
        runner: async () => {
          throw abortError;
        },
      },
    ),
    'RENDER_EXECUTION_ABORTED',
  );

  const during = new AbortController();
  await expectCode(
    executeGeneratedSource(
      { backend: 'schemdraw', source: SOURCE },
      {
        runner: async () => {
          during.abort();
          return { format: 'svg', artifact: ARTIFACT, version: 'x' };
        },
        signal: during.signal,
      },
    ),
    'RENDER_EXECUTION_ABORTED',
  );

  await expectCode(
    executeGeneratedSource(
      { backend: 'schemdraw', source: SOURCE },
      { runner: async () => ({ format: 'svg', artifact: ARTIFACT, version: 'x' }), signal: {} },
    ),
    'RENDER_EXECUTION_INVALID',
  );
});

test('runner failures are reported without claiming success', async () => {
  await expectCode(
    executeGeneratedSource(
      { backend: 'schemdraw', source: SOURCE },
      {
        runner: async () => {
          throw new Error('boom');
        },
      },
    ),
    'RENDER_EXECUTION_FAILED',
  );
});

test('detectExecutor needs an injected read-only probe', async () => {
  await expectCode(detectExecutor('schemdraw'), 'SANDBOX_DENIED');
  await expectCode(detectExecutor('schemdraw', {}), 'SANDBOX_DENIED');

  const calls = [];
  const missing = await detectExecutor('schemdraw', {
    run: async (executable, args) => {
      calls.push([executable, args]);
      return { ok: false, reason: 'ENOENT' };
    },
  });
  assert.deepEqual(calls, [['python', ['--version']]]);
  assert.deepEqual(missing, {
    backend: 'schemdraw',
    available: false,
    code: 'RENDER_DEPENDENCY_MISSING',
    executable: 'python',
    reason: 'ENOENT',
  });

  const present = await detectExecutor('circuitikz', {
    run: async () => ({ ok: true, output: 'pdfTeX 3.141592653\nkpathsea' }),
  });
  assert.deepEqual(present, {
    backend: 'circuitikz',
    available: true,
    executable: 'pdflatex',
    version: 'pdfTeX 3.141592653',
  });

  const unknown = await detectExecutor('schemdraw', { run: async () => ({ ok: true }) });
  assert.equal(unknown.available, true);
  assert.equal(unknown.version, 'unknown');

  const threw = await detectExecutor('schemdraw', {
    run: async () => {
      const error = new Error('missing');
      error.code = 'ENOENT';
      throw error;
    },
  });
  assert.equal(threw.available, false);
  assert.equal(threw.reason, 'ENOENT');
});

test('policy states that isolation and timeout enforcement are not owned here', () => {
  const policy = executionPolicy();
  assert.equal(policy.execution, 'injected-runner-only');
  assert.equal(policy.runner, 'second-argument');
  assert.equal(policy.processSpawn, false);
  assert.equal(policy.shell, false);
  assert.equal(policy.networkIsolation, 'not-provided-by-executor');
  assert.equal(policy.filesystemIsolation, 'not-provided-by-executor');
  assert.equal(policy.timeoutEnforcement, 'runner-owned');
  assert.equal(policy.cancellation, 'abort-signal-forwarded-to-runner');
  assert.equal(policy.sourceLimitBytes, 1_000_000);
  assert.equal(policy.artifactLimitBytes, 8 * 1024 * 1024);
  assert.deepEqual(policy.backends, ['circuitikz', 'schemdraw']);
  assert.deepEqual(policy.timeoutMs, [100, 120000]);
  assert.equal('network' in policy, false);
  assert.equal('cleanup' in policy, false);
});
