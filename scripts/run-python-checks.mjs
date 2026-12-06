#!/usr/bin/env node
/** Run the stdlib-only Python evidence regressions on any platform.
 * The scripts never execute renderers or solvers; they read frozen evidence.
 */
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scripts = [
  'docs/evidence/rlc-backends/test-resistor-geometry.py',
  'docs/evidence/rlc-backends/test-capacitor-geometry.py',
  'docs/evidence/rlc-backends/test-inductor-geometry.py',
  'docs/evidence/rlc-backends/test-voltage-polarity.py',
  'scripts/test-plugin-package-scope.py',
];

export function pythonInterpreter() {
  for (const candidate of [process.env.LCEDA_PYTHON, 'python3', 'python']) {
    if (!candidate) continue;
    const probe = spawnSync(candidate, ['-B', '-c', 'import sys; print(sys.version_info[0])'], {
      encoding: 'utf8',
    });
    if (probe.status === 0 && probe.stdout.trim() === '3') return candidate;
  }
  return null;
}

export function runPythonChecks({ requirePython = false } = {}) {
  const python = pythonInterpreter();
  if (!python) {
    if (requirePython) throw new Error('PYTHON3_REQUIRED');
    return { skipped: true, results: [] };
  }
  const results = [];
  for (const script of scripts) {
    const result = spawnSync(python, ['-B', script], { encoding: 'utf8' });
    results.push({ script, status: result.status });
    if (result.status !== 0) {
      process.stderr.write(result.stdout ?? '');
      process.stderr.write(result.stderr ?? '');
      throw new Error(`python check failed: ${script}`);
    }
  }
  return { skipped: false, results };
}

if (process.argv[1] && realpathSync(resolve(process.argv[1])) === fileURLToPath(import.meta.url)) {
  const requirePython = process.argv.includes('--require');
  try {
    const { skipped, results } = runPythonChecks({ requirePython });
    process.stdout.write(
      `${skipped ? 'skipped (no python3)' : `passed ${results.length} python checks`}\n`,
    );
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
