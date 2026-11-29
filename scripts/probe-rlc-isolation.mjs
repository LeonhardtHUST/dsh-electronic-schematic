#!/usr/bin/env node
/** Linux-only preflight; runs a fixed shell canary, never ngspice or a fixture. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';

const BWRAP = '/usr/bin/bwrap';
const PRLIMIT = '/usr/bin/prlimit';
const TIMEOUT = '/usr/bin/timeout';
const expected = Object.freeze({
  tran: 'b69c71d6150b515a4f5e2efeb63f13af17989a7963173a9fff88048aedc847a5',
  ac: '54fb643d1d090482dd6f08edfd435ba1cdadbb41b3f98c382475388aeef2893b',
});
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const CANARY = [
  'test "$PWD" = /work',
  'test "$HOME" = /home/isolated && test -d "$HOME"',
  'test -z "${DSH_HOME+x}" && test -z "${FIXTURE_HOST_ENV+x}"',
  'test ! -e "$1" && test ! -e /etc/passwd && test ! -e /mnt/d',
  'test -r /input.cir && test ! -w /input.cir && test ! -w /usr',
  'test "$(/usr/bin/readlink /proc/self/ns/net)" != "$2"',
  'test "$(/usr/bin/readlink /proc/self/ns/pid)" != "$3"',
  'test "$(/usr/bin/sha256sum /input.cir)" = "$4  /input.cir"',
  'test "$(ulimit -c)" = 0 && test "$(ulimit -n)" = 64',
  'test "$(ulimit -t)" = 20 && test "$(ulimit -v)" = 524288',
  // /proc reports the file-size limit in bytes independent of shell block units.
  'file_limit=; while read -r a b c soft hard rest; do',
  '  if test "$a $b $c" = "Max file size"; then file_limit="$soft $hard"; fi',
  'done < /proc/self/limits',
  'test "$file_limit" = "4194304 4194304"',
  'test ! -e probe.txt',
  'printf "CANARY_ONLY\\n" > probe.txt',
  'printf "ISOLATION_CANARY_OK\\n"',
].join('\n');

function runCanary(input, work, hidden, digest, namespaces) {
  const proc = spawnSync(
    TIMEOUT,
    [
      '--kill-after=2s',
      '10s',
      PRLIMIT,
      '--as=536870912:536870912',
      '--cpu=20:20',
      '--fsize=4194304:4194304',
      '--core=0:0',
      '--nofile=64:64',
      '--',
      BWRAP,
      '--unshare-all',
      '--die-with-parent',
      '--new-session',
      '--cap-drop',
      'ALL',
      '--ro-bind',
      '/usr',
      '/usr',
      '--symlink',
      'usr/lib',
      '/lib',
      '--symlink',
      'usr/lib64',
      '/lib64',
      '--proc',
      '/proc',
      '--dev',
      '/dev',
      '--size',
      '4194304',
      '--tmpfs',
      '/tmp',
      '--dir',
      '/home/isolated',
      '--ro-bind',
      input,
      '/input.cir',
      '--bind',
      work,
      '/work',
      '--remount-ro',
      '/',
      '--chdir',
      '/work',
      '--clearenv',
      '--setenv',
      'HOME',
      '/home/isolated',
      '--setenv',
      'LC_ALL',
      'C',
      '--setenv',
      'TZ',
      'UTC',
      '--',
      '/usr/bin/sh',
      '-eu',
      '-c',
      CANARY,
      'canary',
      hidden,
      ...namespaces,
      digest,
    ],
    {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 15_000,
      maxBuffer: 4096,
      env: { PATH: '/usr/bin', LC_ALL: 'C', FIXTURE_HOST_ENV: 'hidden' },
    },
  );
  assert.ifError(proc.error);
  assert.equal(proc.status, 0, proc.stderr);
  assert.equal(proc.stdout, 'ISOLATION_CANARY_OK\n');
  assert.equal(proc.stderr, '');
  assert.equal(readFileSync(join(work, 'probe.txt'), 'utf8'), 'CANARY_ONLY\n');
  assert.equal(sha(readFileSync(input)), digest);
}

assert.equal(process.argv.length, 2);
assert.equal(process.platform, 'linux');
const root = realpathSync(tmpdir());
const scratch = mkdtempSync(join(root, 'schematic-rlc-canary-'));
try {
  const namespaces = ['net', 'pid'].map((name) => readlinkSync(`/proc/self/ns/${name}`));
  const hidden = join(scratch, 'host-only');
  writeFileSync(hidden, 'Only outside the sandbox.\n', { flag: 'wx' });
  for (const [mode, digest] of Object.entries(expected)) {
    const data = readFileSync(
      new URL(`../tests/fixtures/rlc-waveform-${mode}.cir`, import.meta.url),
    );
    assert.equal(sha(data), digest);
    const work = join(scratch, `${mode}-work`);
    mkdirSync(work);
    const input = join(scratch, `${mode}.cir`);
    writeFileSync(input, data, { flag: 'wx' });
    runCanary(input, work, hidden, digest, namespaces);
  }
  console.log(
    JSON.stringify(
      {
        scope: 'linux-shell-canary-only',
        fixed_input_mounts: ['tran', 'ac'],
        readonly_input: true,
        per_case_write_dir: true,
        host_path_hidden: true,
        environment_scrubbed: true,
        separate_network_and_pid_namespaces: true,
        observed_rlimits: {
          address_bytes: 536870912,
          file_bytes: 4194304,
          cpu_seconds: 20,
          nofile: 64,
          core_bytes: 0,
        },
        wrapper_wall_limit_seconds: 10,
        solver: 'not-executed',
      },
      null,
      2,
    ),
  );
} finally {
  const owned = realpathSync(scratch);
  assert.equal(owned, scratch);
  assert.equal(dirname(owned), root);
  assert.match(basename(owned), /^schematic-rlc-canary-[A-Za-z0-9]+$/);
  rmSync(owned, { recursive: true });
}
