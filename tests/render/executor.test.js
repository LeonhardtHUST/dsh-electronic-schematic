import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectExecutor,
  executeGeneratedSource,
  executionPolicy,
  validateExecutionOptions,
} from '../../src/render/executor.js';

test('executor policy rejects custom command, shell-like options and unsupported backend', () => {
  assert.throws(
    () => validateExecutionOptions({ backend: 'svg' }),
    (error) => error.code === 'RENDER_EXECUTION_UNSUPPORTED',
  );
  assert.throws(
    () => validateExecutionOptions({ backend: 'schemdraw', command: 'evil' }),
    (error) => error.code === 'RENDER_EXECUTION_UNSUPPORTED',
  );
  assert.throws(
    () => validateExecutionOptions({ backend: 'circuitikz', timeoutMs: 10 }),
    (error) => error.code === 'RENDER_EXECUTION_INVALID',
  );
  assert.deepEqual(executionPolicy(), {
    shell: false,
    network: 'disabled-by-process-contract',
    cwd: 'unique-temporary-directory',
    timeoutMs: [100, 120000],
    maxCapturedBytes: 65536,
    sourceLimitBytes: 1000000,
    cleanup: 'always',
  });
});
test('capability detection returns stable missing-dependency status', async () => {
  const result = await detectExecutor('schemdraw', {
    run: async () => ({ ok: false, reason: 'ENOENT' }),
  });
  assert.deepEqual(result, {
    backend: 'schemdraw',
    available: false,
    code: 'RENDER_DEPENDENCY_MISSING',
    executable: 'python',
    reason: 'ENOENT',
  });
});
test('executor never claims execution when dependency is missing', async () => {
  await assert.rejects(
    () => executeGeneratedSource({ backend: 'schemdraw', source: 'print(1)' }),
    (error) =>
      error.code === 'RENDER_DEPENDENCY_MISSING' || error.code === 'RENDER_EXECUTION_FAILED',
  );
});
test('source length is bounded before dependency or subprocess access', async () => {
  await assert.rejects(
    () => executeGeneratedSource({ backend: 'schemdraw', source: 'x'.repeat(1_000_001) }),
    (error) => error.code === 'RENDER_EXECUTION_INVALID',
  );
});
