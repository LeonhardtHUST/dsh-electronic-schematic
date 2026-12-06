import assert from 'node:assert/strict';
import test from 'node:test';
import { installDryRunSmoke } from './install-dry-run-smoke.mjs';

test('installer dry-run reports a plan and writes nothing', () => {
  const payload = installDryRunSmoke();
  assert.equal(payload.action, 'dry-run');
  assert.equal(payload.artifact, null);
  assert.ok(payload.plan.some((step) => step.includes('verify:client')));
  assert.ok(payload.plan.some((step) => step.includes('plugin --profile smoke add')));
  assert.deepEqual(payload.executed, []);
  assert.deepEqual(payload.checks, []);
});
