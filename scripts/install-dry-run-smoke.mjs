#!/usr/bin/env node
/** End-to-end smoke for the installer's documented dry-run: plan only, no writes.
 * Runs the real CLI in a temporary home, so it exercises argument parsing,
 * profile inspection and plan rendering without touching a DSH profile.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('..', import.meta.url));

export function installDryRunSmoke() {
  const root = mkdtempSync(join(tmpdir(), 'dsh-install-smoke-'));
  const home = join(root, 'dsh-home');
  try {
    const result = spawnSync(
      process.execPath,
      [
        join(repo, 'scripts', 'install-plugin.mjs'),
        '--profile',
        'smoke',
        '--dsh-home',
        home,
        '--dry-run',
        '--json',
      ],
      { cwd: repo, encoding: 'utf8', timeout: 60_000 },
    );
    if (result.status !== 0)
      throw new Error(`installer dry-run failed: ${result.stderr || result.stdout}`);
    const payload = JSON.parse(result.stdout);
    if (payload.action !== 'dry-run' || payload.dry_run !== true || payload.artifact !== null)
      throw new Error('installer dry-run did not report a plan-only action');
    if (!Array.isArray(payload.plan) || payload.plan.length < 3)
      throw new Error('installer dry-run plan is incomplete');
    if (!payload.plan.some((step) => step.includes('verify:client')))
      throw new Error('installer plan is missing the client verification step');
    if (!payload.plan.some((step) => step.includes('plugin --profile smoke add')))
      throw new Error('installer plan is missing the plugin install step');
    if (payload.checks.length !== 0 || payload.executed.length !== 0)
      throw new Error('dry-run executed or verified something');
    // The temporary DSH home must still be absent: no profile directories, no artifacts.
    if (existsSync(home)) throw new Error('dry-run created the DSH home directory');
    return payload;
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    installDryRunSmoke();
    process.stdout.write('install dry-run smoke OK\n');
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
