#!/usr/bin/env node
/** Rebuild only the committed synthetic RLC fixture, without opening the EDA client. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseUniqueJson } from '../src/core/json-text.js';
import { readBounded, readUniqueJson } from './bounded-read.mjs';
import { toEprj3Design } from './export-eprj3-design.mjs';

const VERSION = '0.4.4';
const MAX_CAPTURE = 1024 * 1024;
const fixture = fileURLToPath(new URL('../docs/evidence/eprj3-passive/', import.meta.url));
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
let phase = 'arguments';
let work;
try {
  const [cliPath] = process.argv.slice(2);
  assert.equal(process.platform, 'linux', 'run the offline fixture on the tested Linux/WSL2 path');
  assert.equal(process.argv.length, 3);
  assert.ok(cliPath && isAbsolute(cliPath));
  const cli = realpathSync(cliPath);
  assert.equal(basename(cli), 'cli.mjs');
  assert.equal(basename(dirname(cli)), 'dist');
  const manifest = readUniqueJson(
    join(dirname(dirname(cli)), 'package.json'),
    64 * 1024,
    'installed sidecar manifest',
  );
  assert.equal(manifest.name, 'lceda-connect');
  assert.equal(manifest.version, VERSION);

  phase = 'fixed-inputs';
  const expected = readUniqueJson(
    join(fixture, 'readback-rlc-v0.4.4.json'),
    64 * 1024,
    'fixed readback',
  );
  const ir = readBounded(join(fixture, 'rlc-passive.ir.json'), 64 * 1024, 'fixed source IR');
  const footprints = readBounded(
    join(fixture, 'rlc-passive.footprints.json'),
    4096,
    'fixed packages',
  );
  assert.equal(sha(ir), expected.sha256.ir);
  assert.equal(sha(footprints), expected.sha256.footprints);
  const design = toEprj3Design(
    parseUniqueJson(ir.toString('utf8')),
    parseUniqueJson(footprints.toString('utf8')),
  );
  const designText = `${JSON.stringify(design, null, 2)}\n`;
  assert.equal(sha(designText), expected.sha256.design);

  work = mkdtempSync(join(realpathSync(tmpdir()), 'schematic-eprj3-client-fixture-'));
  const project = join(work, 'project');
  const home = join(work, 'home');
  const designPath = join(work, 'design.json');
  mkdirSync(home, { mode: 0o700 });
  writeFileSync(designPath, designText, { flag: 'wx' });
  const env = {
    HOME: home,
    TMPDIR: work,
    PATH: process.env.PATH ?? '/usr/bin:/bin',
    LANG: 'C.UTF-8',
    EPRJ3_DETERMINISTIC: '1',
  };
  function run(name, script, args, output = `${name}.log`) {
    phase = name;
    const result = spawnSync(process.execPath, [script, ...args], {
      cwd: work,
      env,
      encoding: 'utf8',
      timeout: 60_000,
      maxBuffer: MAX_CAPTURE,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    if (result.stdout) writeFileSync(join(work, output), result.stdout, { flag: 'wx' });
    if (result.stderr) writeFileSync(join(work, `${name}.stderr`), result.stderr, { flag: 'wx' });
    assert.ifError(result.error);
    assert.equal(result.status, 0);
    return result.stdout;
  }
  assert.equal(run('version', cli, ['--version']).trim(), `lceda-connect v${VERSION}`);
  const build = [
    'eprj3',
    'run',
    'build',
    '--',
    '--design',
    designPath,
    '--dir',
    project,
    '--schematic-only',
  ];
  run('dry-run', cli, [...build, '--dry-run']);
  assert.equal(existsSync(project), false);
  run('build', cli, build);
  run('validate', cli, ['eprj3', 'validate', project, '--json'], 'validate.json');
  run('netlist', cli, ['eprj3', 'netlist', project, '--json'], 'netlist.json');
  run('independent-readback', join(fixture, 'verify.mjs'), [work, '--rlc'], 'readback.json');
  phase = 'compare-readback';
  assert.deepEqual(
    readUniqueJson(join(work, 'readback.json'), 64 * 1024, 'actual readback'),
    expected,
  );
  console.log(
    JSON.stringify(
      {
        scope: 'fixed-offline-project-only',
        version: VERSION,
        project_index: join(project, 'dsh-passive-fixture.eprj3'),
        readback: join(work, 'readback.json'),
        archive_match: true,
        client_readback: 'not-performed',
      },
      null,
      2,
    ),
  );
} catch (error) {
  console.error(`EPRJ3_FIXTURE_NOT_VERIFIED (${phase})${work ? `; logs: ${work}` : ''}`);
  // Local input paths and child output stay out of the CLI error envelope.
  if (error?.code === 'ETIMEDOUT') console.error('Subprocess timed out.');
  process.exitCode = 1;
}
