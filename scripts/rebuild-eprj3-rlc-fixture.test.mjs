import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./rebuild-eprj3-rlc-fixture.mjs', import.meta.url));

test(
  'wrong CLI version and non-absolute input cannot generate a project or dispatch the CLI',
  { skip: process.platform !== 'linux' },
  (t) => {
    const root = realpathSync(tmpdir());
    const dir = mkdtempSync(join(root, 'eprj3-fixture-rebuild-test-'));
    t.after(() => {
      assert.equal(realpathSync(dir), dir);
      assert.equal(dirname(dir), root);
      assert.match(basename(dir), /^eprj3-fixture-rebuild-test-[\w]+$/);
      rmSync(dir, { recursive: true });
    });
    const dist = join(dir, 'dist');
    const cli = join(dist, 'cli.mjs');
    mkdirSync(dist);
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({ name: 'lceda-connect', version: '0.4.2' }),
      { flag: 'wx' },
    );
    writeFileSync(cli, 'process.stdout.write("must not dispatch");', { flag: 'wx' });
    for (const path of [cli, 'redacted-relative-path']) {
      const result = spawnSync(process.execPath, [script, path], {
        encoding: 'utf8',
        env: { ...process.env, TMPDIR: dir },
        timeout: 20_000,
      });
      assert.ifError(result.error);
      assert.equal(result.status, 1);
      assert.equal(result.stdout, '');
      assert.equal(result.stderr, 'EPRJ3_FIXTURE_NOT_VERIFIED (arguments)\n');
      assert.deepEqual(readdirSync(dir).sort(), ['dist', 'package.json']);
    }
  },
);
