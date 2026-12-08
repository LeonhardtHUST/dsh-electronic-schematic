import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parse } from 'yaml';

const workflow = parse(
  readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8'),
);

const jobs = Object.values(workflow.jobs ?? {});
const steps = jobs.flatMap((job) => job.steps ?? []);

test('CI actions are pinned to full commit SHAs and superseded runs are cancelled', () => {
  assert.equal(workflow.concurrency?.['cancel-in-progress'], true);
  assert.match(workflow.concurrency?.group ?? '', /github\.workflow.*github\.ref/u);
  const uses = steps.map((step) => step.uses).filter(Boolean);
  assert.ok(uses.length >= 2, 'expected the checkout and setup-vp actions');
  for (const use of uses) {
    assert.match(use, /^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/u, `mutable action reference: ${use}`);
  }
});

test('the CI matrix still runs both platforms and every delivery command', () => {
  assert.deepEqual(workflow.jobs.verify.strategy.matrix.os, ['ubuntu-latest', 'windows-latest']);
  const commands = steps.map((step) => step.run).filter(Boolean);
  for (const command of [
    'vp install --frozen-lockfile',
    'vp run test',
    'vp run check',
    'vp run verify:client',
    'vp run check:python',
    'vp run smoke:install',
    'vp run smoke:package',
    'vp exec node scripts/probe-environment.mjs',
  ]) {
    assert.ok(commands.includes(command), `missing CI command: ${command}`);
  }
});
