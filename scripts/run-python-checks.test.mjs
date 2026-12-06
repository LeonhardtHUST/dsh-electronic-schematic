import assert from 'node:assert/strict';
import test from 'node:test';
import { runPythonChecks } from './run-python-checks.mjs';

test('runs the five frozen-evidence python regressions when python3 exists', () => {
  const result = runPythonChecks();
  if (result.skipped) return;
  assert.equal(result.results.length, 5);
  assert.deepEqual(
    result.results.map(({ script }) => script.split('/').at(-1)),
    [
      'test-resistor-geometry.py',
      'test-capacitor-geometry.py',
      'test-inductor-geometry.py',
      'test-voltage-polarity.py',
      'test-plugin-package-scope.py',
    ],
  );
  assert.ok(result.results.every(({ status }) => status === 0));
});
