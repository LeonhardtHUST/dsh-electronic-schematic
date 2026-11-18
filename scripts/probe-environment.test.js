import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { boundedRun, collectEnvironment, verifyManifest } from './probe-environment.mjs';

test('environment probe reports missing executables without claiming capabilities', () => {
  const commands = [];
  const result = collectEnvironment({
    env: {},
    run: (command, args) => {
      commands.push([command, args]);
      return { status: 'BLOCKED', reason: 'ENOENT' };
    },
  });
  assert.equal(result.python.status, 'BLOCKED');
  assert.equal(result.tools.pdflatex.status, 'BLOCKED');
  assert.equal(result.dsh.status, 'BLOCKED');
  assert.equal(commands.length, 6);
  assert.ok(commands.every(([command]) => !['npm', 'pnpm', 'yarn'].includes(command)));
});
test('Python capability response is parsed without assuming renderer dependencies', () => {
  const result = collectEnvironment({
    env: {},
    run: (command) =>
      command === 'python'
        ? {
            status: 'PASS',
            output: '{"version":"3.13","modules":{"schemdraw":null,"yaml":"6","jsonschema":null}}',
          }
        : { status: 'PASS', output: 'version 1' },
  });
  assert.equal(result.python.modules.schemdraw, null);
  assert.equal(result.python.version, '3.13');
});
test('invalid Python probe output fails closed', () => {
  const result = collectEnvironment({
    env: {},
    run: () => ({ status: 'PASS', output: 'not json' }),
  });
  assert.equal(result.python.status, 'BLOCKED');
});
test('fixed child-process probes distinguish success and failures', () => {
  assert.equal(boundedRun(process.execPath, ['-e', 'console.log("ready")']).output, 'ready');
  assert.equal(boundedRun(process.execPath, ['-e', 'process.exit(3)']).status, 'BLOCKED');
});
test('delivery files match original archive manifest', () => {
  // Ignore Python bytecode caches: those are local validation artifacts, not source deliverables.
  const directory = fileURLToPath(new URL('../spec/delivery-v1.0', import.meta.url));
  const report = verifyManifest(directory);
  assert.equal(report.status, 'PASS', JSON.stringify(report.errors));
});
