#!/usr/bin/env node
/** Pack the plugin in a temporary directory and check its contents with the
 * independent scope verifier. Uses the real packer; never installs anything.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { commandInvocation } from './install-plugin.mjs';
import { pythonInterpreter } from './run-python-checks.mjs';

const repo = fileURLToPath(new URL('..', import.meta.url));

export function packageScopeSmoke() {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-pack-smoke-'));
  try {
    // The packaged artifact must contain the built client, and this smoke may
    // run before the workflow's own verify:client step.
    const buildInvocation = commandInvocation('vp', ['run', 'verify:client']);
    const build = spawnSync(buildInvocation.file, buildInvocation.args, {
      cwd: repo,
      encoding: 'utf8',
      shell: buildInvocation.shell,
      windowsVerbatimArguments: buildInvocation.windowsVerbatimArguments,
      timeout: 180_000,
    });
    if (build.status !== 0) throw new Error(`client build failed: ${build.stderr || build.stdout}`);
    const invocation = commandInvocation('vp', ['pm', 'pack', '--pack-destination', dir]);
    const pack = spawnSync(invocation.file, invocation.args, {
      cwd: repo,
      encoding: 'utf8',
      shell: invocation.shell,
      windowsVerbatimArguments: invocation.windowsVerbatimArguments,
      timeout: 120_000,
    });
    if (pack.status !== 0) throw new Error(`vp pm pack failed: ${pack.stderr || pack.stdout}`);
    const tarballs = readdirSync(dir).filter((name) => name.endsWith('.tgz'));
    if (tarballs.length !== 1) throw new Error(`expected one tarball, found ${tarballs.length}`);
    const python = pythonInterpreter();
    if (!python) throw new Error('PYTHON3_REQUIRED');
    const verify = spawnSync(
      python,
      [
        '-B',
        join(repo, 'scripts', 'verify-plugin-package-scope.py'),
        join(dir, tarballs[0]),
        '--match-checkout',
      ],
      { cwd: repo, encoding: 'utf8', timeout: 120_000 },
    );
    if (verify.status !== 0)
      throw new Error(`package scope verification failed: ${verify.stderr || verify.stdout}`);
    const report = JSON.parse(verify.stdout);
    if (report.scope !== 'regular-paths-and-selected-checkout-bytes-no-licensing-verdict')
      throw new Error('unexpected verifier scope');
    if (report.runtime_release !== false || report.glyph_technical_notes_present !== true)
      throw new Error('package does not keep the expected notes or release state');
    if (!(report.archive_members > 0 && report.archive_bytes > 0))
      throw new Error('package report is empty');
    return report;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const report = packageScopeSmoke();
    process.stdout.write(
      `package scope smoke OK: ${report.archive_members} members, ${report.archive_bytes} bytes\n`,
    );
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
