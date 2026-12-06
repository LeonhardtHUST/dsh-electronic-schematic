import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  InstallError,
  artifactFileName,
  commandInvocation,
  evaluateInstall,
  formatSummary,
  inspectProfileManifest,
  installPlugin,
  main,
  parseArgs,
  renderCommand,
  sha256Hex,
} from './install-plugin.mjs';

const REPO = resolve(fileURLToPath(new URL('..', import.meta.url)));
const REPO_MANIFEST_PATH = join(REPO, 'package.json');
const REPO_CLIENT_PATH = join(REPO, 'dist', 'client.js');
const PROFILE = 'e2e';
// Anchor the fake home exactly as the CLI does on this platform.
const DSH_HOME = resolve('/virtual/dsh-home');
const PROFILE_DIR = join(DSH_HOME, 'profiles', PROFILE);
const PROFILE_MANIFEST_PATH = join(PROFILE_DIR, 'package.json');
const ARTIFACTS_DIR = join(REPO, '.dsh-install');
const PACKED_TARBALL_PATH = join(ARTIFACTS_DIR, 'dsh-electronic-schematic-0.1.0.tgz');
const INSTALLED_CLIENT_PATH = join(
  PROFILE_DIR,
  'node_modules',
  'dsh-electronic-schematic',
  'dist',
  'client.js',
);
const PACKAGE_NAME = 'dsh-electronic-schematic';
const OLD_SPEC = 'file:/old/dsh-electronic-schematic-0.1.0-deadbeef.tgz';
const DUMP_CONFIG =
  'composition:\n  - id: dsh-electronic-schematic\n    name: dsh-electronic-schematic\n';

const PACKAGE_TEXT = JSON.stringify({
  name: PACKAGE_NAME,
  version: '0.1.0',
  dsh: { bundle: { patch: './cordis.patch.yml' } },
});

const OLD_PROFILE_TEXT = JSON.stringify({
  name: 'dsh-profile-e2e',
  private: true,
  dependencies: { [PACKAGE_NAME]: OLD_SPEC },
  dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', PACKAGE_NAME] } },
});

function enoent(path) {
  const error = new Error(`ENOENT: ${path}`);
  error.code = 'ENOENT';
  return error;
}

/** In-memory fs + command runner; never touches a real profile, dsh, or network. */
function createHarness(overrides = {}) {
  const {
    packageText = PACKAGE_TEXT,
    profileText = null,
    localClient = 'local-client-bytes',
    installedClient = localClient,
    packBytes = 'tarball-bytes-v1',
    installCode = 0,
    installOutput = 'added dsh-electronic-schematic',
    dumpConfig = DUMP_CONFIG,
    dumpCode = 0,
    afterInstall = null,
  } = overrides;
  const files = new Map();
  if (packageText !== null) files.set(REPO_MANIFEST_PATH, Buffer.from(packageText));
  if (localClient !== null) files.set(REPO_CLIENT_PATH, Buffer.from(localClient));
  if (profileText !== null) files.set(PROFILE_MANIFEST_PATH, Buffer.from(profileText));
  const calls = [];
  const logs = [];
  const mkdirs = [];
  const renames = [];
  const deps = {
    run: async (command, args, runOptions = {}) => {
      calls.push({ command, args: [...args], options: runOptions });
      if (command === 'vp' && args[0] === 'run') {
        return { code: 0, stdout: 'client bundle OK\n', stderr: '' };
      }
      if (command === 'vp' && args[0] === 'pm') {
        const destination = args[3];
        files.set(join(destination, 'dsh-electronic-schematic-0.1.0.tgz'), Buffer.from(packBytes));
        return { code: 0, stdout: 'Tarball Details\n', stderr: '' };
      }
      if (command === 'dsh' && args[0] === 'plugin') {
        if (installCode !== 0) return { code: installCode, stdout: '', stderr: installOutput };
        const spec = args.at(-1);
        const initial = files.has(PROFILE_MANIFEST_PATH)
          ? JSON.parse(files.get(PROFILE_MANIFEST_PATH).toString('utf8'))
          : {
              name: 'dsh-profile-e2e',
              private: true,
              dsh: { profile: { bundles: ['@deepseek-ai/dsh-base'] } },
            };
        const bundles = Array.isArray(initial.dsh?.profile?.bundles)
          ? [...initial.dsh.profile.bundles]
          : [];
        if (!bundles.includes(PACKAGE_NAME)) bundles.push(PACKAGE_NAME);
        let manifest = {
          ...initial,
          dependencies: { ...initial.dependencies, [PACKAGE_NAME]: `file:${spec}` },
          dsh: { ...initial.dsh, profile: { ...initial.dsh?.profile, bundles } },
        };
        if (afterInstall !== null) manifest = afterInstall(manifest, { spec });
        files.set(PROFILE_MANIFEST_PATH, Buffer.from(JSON.stringify(manifest)));
        if (installedClient !== null) {
          files.set(INSTALLED_CLIENT_PATH, Buffer.from(installedClient));
        }
        return { code: 0, stdout: `${installOutput}\n`, stderr: '' };
      }
      if (command === 'dsh' && args.includes('--dump-config')) {
        return {
          code: dumpCode,
          stdout: dumpCode === 0 ? dumpConfig : '',
          stderr: dumpCode === 0 ? '' : 'dump failed',
        };
      }
      throw new Error(`unexpected command: ${command} ${args.join(' ')}`);
    },
    readText: async (path) => {
      const bytes = files.get(path);
      if (!bytes) throw enoent(path);
      return bytes.toString('utf8');
    },
    readBytes: async (path) => {
      const bytes = files.get(path);
      if (!bytes) throw enoent(path);
      return Buffer.from(bytes);
    },
    statFile: async (path) =>
      files.has(path) ? { isFile: true, size: files.get(path).length } : null,
    rename: async (from, to) => {
      const bytes = files.get(from);
      if (!bytes) throw enoent(from);
      renames.push([from, to]);
      files.set(to, bytes);
      files.delete(from);
    },
    mkdirp: async (path) => {
      mkdirs.push(path);
    },
    env: { PATH: '/usr/bin', DSH_HOME: '/ignored-by-script' },
    stderr: (text) => logs.push(text),
  };
  return { files, calls, logs, mkdirs, renames, deps };
}

function optionsFor(argv = [], context = {}) {
  return parseArgs(argv.length > 0 ? argv : ['--profile', PROFILE, '--dsh-home', DSH_HOME], {
    env: {},
    cwd: REPO,
    homedir: '/virtual/home',
    repoRoot: REPO,
    ...context,
  });
}

function cliEnv() {
  const env = { ...process.env };
  delete env.DSH_PROFILE;
  delete env.DSH_HOME;
  return env;
}

const SCRIPT = fileURLToPath(new URL('./install-plugin.mjs', import.meta.url));

/** Collect main() output without touching the real stdout/stderr. */
async function runMain(argv, deps) {
  const stdout = [];
  const stderr = [];
  const code = await main(argv, {
    deps,
    stdout: (text) => stdout.push(text),
    stderr: (text) => stderr.push(text),
    env: {},
    cwd: REPO,
    homedir: '/virtual/home',
    repoRoot: REPO,
  });
  return { code, stdout, stderr };
}

test('parseArgs：默认值来自显式参数', () => {
  const options = parseArgs(['--profile', PROFILE], {
    env: {},
    cwd: '/work',
    homedir: '/home/tester',
    repoRoot: '/repo',
  });
  assert.equal(options.profile, PROFILE);
  assert.equal(options.dshHome, resolve('/home/tester/.dsh'));
  assert.equal(options.dsh, 'dsh');
  assert.equal(options.artifactsDir, resolve('/repo/.dsh-install'));
  assert.equal(options.from, undefined);
  assert.equal(options.skipBuild, false);
  assert.equal(options.dryRun, false);
  assert.equal(options.json, false);
  assert.equal(options.verify, true);
  assert.equal(options.help, false);
});

test('parseArgs：DSH_HOME 可缺省，但 $DSH_PROFILE 不再作为目标 profile', () => {
  const options = parseArgs(['--profile', PROFILE], {
    env: { DSH_PROFILE: 'web', DSH_HOME: 'relative/home' },
    cwd: '/work',
    homedir: '/home/tester',
    repoRoot: '/repo',
  });
  assert.equal(options.profile, PROFILE);
  assert.equal(options.dshHome, resolve('/work', 'relative/home'));
  assert.equal(options.artifactsDir, resolve('/repo/.dsh-install'));
  assert.throws(
    () =>
      parseArgs([], {
        env: { DSH_PROFILE: 'web', DSH_HOME: '/real/dsh-home' },
        cwd: '/work',
        homedir: '/home/tester',
        repoRoot: '/repo',
      }),
    (error) =>
      error instanceof InstallError &&
      error.code === 'USAGE' &&
      error.exitCode === 2 &&
      /explicit target/u.test(error.message),
  );
});

test('parseArgs：--flag=value 形式与全部选项', () => {
  const options = parseArgs(
    [
      '--profile=probe',
      '--from',
      './release.tgz',
      '--artifacts',
      'out',
      '--dsh-home=/abs/home',
      '--dsh',
      '/opt/dsh',
      '--skip-build',
      '--dry-run',
      '--json',
      '--no-verify',
    ],
    { env: {}, cwd: '/work', homedir: '/home/tester', repoRoot: '/repo' },
  );
  assert.equal(options.profile, 'probe');
  assert.equal(options.from, resolve('/work', './release.tgz'));
  assert.equal(options.artifactsDir, resolve('/work', 'out'));
  assert.equal(options.dshHome, resolve('/abs/home'));
  assert.equal(options.dsh, '/opt/dsh');
  assert.equal(options.skipBuild, true);
  assert.equal(options.dryRun, true);
  assert.equal(options.json, true);
  assert.equal(options.verify, false);
});

test('parseArgs：用法错误统一为 exit 2', () => {
  const base = { env: {}, cwd: '/work', homedir: '/home/tester', repoRoot: '/repo' };
  const invalid = [
    [],
    ['--bogus'],
    ['--profile'],
    ['--profile', ''],
    ['--profile', '../evil'],
    ['--profile', 'a/b'],
    ['--profile', 'a', '--profile', 'b'],
    ['--json=1'],
    ['positional'],
  ];
  for (const argv of invalid) {
    assert.throws(
      () => parseArgs(argv, base),
      (error) => error instanceof InstallError && error.code === 'USAGE' && error.exitCode === 2,
      `expected USAGE for ${JSON.stringify(argv)}`,
    );
  }
  const help = parseArgs(['--help'], base);
  assert.equal(help.help, true);
  const separator = parseArgs(['--', '--profile', PROFILE], base);
  assert.equal(separator.profile, PROFILE);
});

test('artifactFileName 与 renderCommand：内容哈希命名与安全引用', () => {
  assert.equal(
    artifactFileName(PACKAGE_NAME, '0.1.0', 'abcdef0123456789'),
    `${PACKAGE_NAME}-0.1.0-abcdef012345.tgz`,
  );
  assert.equal(
    renderCommand('vp', ['pm', 'pack', '--pack-destination', '/tmp/a b']),
    "vp pm pack --pack-destination '/tmp/a b'",
  );
  assert.equal(renderCommand('dsh', ["/tmp/it's.tgz"]), `dsh '/tmp/it'\\''s.tgz'`);
});

test('inspectProfileManifest：缺失、正常与损坏的清单', () => {
  assert.deepEqual(inspectProfileManifest(null, PACKAGE_NAME), {
    exists: false,
    spec: null,
    bundled: false,
  });
  assert.deepEqual(inspectProfileManifest(OLD_PROFILE_TEXT, PACKAGE_NAME), {
    exists: true,
    spec: OLD_SPEC,
    bundled: true,
  });
  assert.throws(
    () => inspectProfileManifest('{not json', PACKAGE_NAME),
    (error) => error.code === 'PROFILE_MANIFEST_INVALID',
  );
  assert.throws(
    () => inspectProfileManifest('[]', PACKAGE_NAME),
    (error) => error.code === 'PROFILE_MANIFEST_INVALID',
  );
});

test('全新安装：打包为哈希文件名、安装并全部校验通过', async () => {
  const harness = createHarness();
  const result = await installPlugin(optionsFor(), harness.deps);
  const expectedSha = sha256Hex(Buffer.from('tarball-bytes-v1'));
  const expectedName = `${PACKAGE_NAME}-0.1.0-${expectedSha.slice(0, 12)}.tgz`;
  assert.equal(result.action, 'installed');
  assert.equal(result.dry_run, false);
  assert.equal(result.verified, true);
  assert.equal(result.artifact.basename, expectedName);
  assert.equal(result.artifact.path, join(ARTIFACTS_DIR, expectedName));
  assert.equal(result.artifact.sha256, expectedSha);
  assert.equal(result.artifact.bytes, Buffer.byteLength('tarball-bytes-v1'));
  assert.deepEqual(result.previous, { exists: false, spec: null, bundled: false });
  assert.deepEqual(
    result.checks.map((check) => [check.name, check.status]),
    [
      ['profile_manifest', 'pass'],
      ['dependency', 'pass'],
      ['bundle', 'pass'],
      ['dump_config', 'pass'],
      ['client_artifact', 'pass'],
    ],
  );
  assert.deepEqual(
    harness.calls.map((call) => call.args[0]),
    ['run', 'pm', 'plugin', '--profile'],
  );
  assert.deepEqual(harness.calls[0].args, ['run', 'verify:client']);
  assert.deepEqual(harness.calls[1].args, ['pm', 'pack', '--pack-destination', ARTIFACTS_DIR]);
  assert.deepEqual(harness.calls[2].args, [
    'plugin',
    '--profile',
    PROFILE,
    'add',
    result.artifact.path,
  ]);
  assert.equal(harness.calls[2].options.env.DSH_HOME, DSH_HOME);
  assert.deepEqual(harness.calls[3].args, ['--profile', PROFILE, '--dump-config']);
  assert.equal(harness.calls[3].options.env.DSH_HOME, DSH_HOME);
  assert.deepEqual(harness.mkdirs, [ARTIFACTS_DIR]);
  assert.deepEqual(harness.renames, [[PACKED_TARBALL_PATH, result.artifact.path]]);
  assert.ok(harness.logs.some((line) => line.includes('$ vp run verify:client')));
  const manifest = JSON.parse(harness.files.get(PROFILE_MANIFEST_PATH).toString('utf8'));
  assert.equal(manifest.dependencies[PACKAGE_NAME], `file:${result.artifact.path}`);
  assert.ok(manifest.dsh.profile.bundles.includes(PACKAGE_NAME));
});

test('覆盖安装：报告旧规格并替换依赖，不重复 bundle', async () => {
  const harness = createHarness({ profileText: OLD_PROFILE_TEXT });
  const result = await installPlugin(optionsFor(), harness.deps);
  assert.equal(result.action, 'replaced');
  assert.deepEqual(result.previous, { exists: true, spec: OLD_SPEC, bundled: true });
  assert.equal(result.verified, true);
  const manifest = JSON.parse(harness.files.get(PROFILE_MANIFEST_PATH).toString('utf8'));
  assert.equal(manifest.dependencies[PACKAGE_NAME], `file:${result.artifact.path}`);
  assert.equal(manifest.dsh.profile.bundles.filter((entry) => entry === PACKAGE_NAME).length, 1);
});

test('安装失败：INSTALL_FAILED 且不再执行校验命令', async () => {
  const harness = createHarness({
    installCode: 7,
    installOutput: 'ERR_PNPM_FETCH_404',
  });
  await assert.rejects(installPlugin(optionsFor(), harness.deps), (error) => {
    assert.ok(error instanceof InstallError);
    assert.equal(error.code, 'INSTALL_FAILED');
    assert.equal(error.exitCode, 1);
    assert.match(error.detail, /ERR_PNPM_FETCH_404/);
    assert.equal(error.result.ok, false);
    return true;
  });
  assert.equal(harness.calls.filter((call) => call.args.includes('--dump-config')).length, 0);
});

test('校验失败：清单缺少依赖', async () => {
  const harness = createHarness({
    afterInstall: (manifest) => ({ ...manifest, dependencies: {} }),
  });
  await assert.rejects(installPlugin(optionsFor(), harness.deps), (error) => {
    assert.equal(error.code, 'VERIFY_FAILED');
    assert.deepEqual(
      error.result.checks.filter((check) => check.status === 'fail').map((check) => check.name),
      ['dependency'],
    );
    assert.equal(error.result.ok, false);
    return true;
  });
});

test('校验失败：bundles 缺少插件', async () => {
  const harness = createHarness({
    afterInstall: (manifest) => ({
      ...manifest,
      dsh: { profile: { bundles: ['@deepseek-ai/dsh-base'] } },
    }),
  });
  await assert.rejects(installPlugin(optionsFor(), harness.deps), (error) => {
    assert.equal(error.code, 'VERIFY_FAILED');
    assert.deepEqual(
      error.result.checks.filter((check) => check.status === 'fail').map((check) => check.name),
      ['bundle'],
    );
    return true;
  });
});

test('校验失败：dump-config 未包含插件 id', async () => {
  const harness = createHarness({ dumpConfig: '  - id: other-plugin\n' });
  await assert.rejects(installPlugin(optionsFor(), harness.deps), (error) => {
    assert.equal(error.code, 'VERIFY_FAILED');
    assert.deepEqual(
      error.result.checks.filter((check) => check.status === 'fail').map((check) => check.name),
      ['dump_config'],
    );
    return true;
  });
});

test('校验失败：dump-config 命令失败', async () => {
  const harness = createHarness({ dumpCode: 3 });
  await assert.rejects(installPlugin(optionsFor(), harness.deps), (error) => {
    assert.equal(error.code, 'VERIFY_FAILED');
    const check = error.result.checks.find((entry) => entry.name === 'dump_config');
    assert.equal(check.status, 'fail');
    assert.match(check.detail, /exited with 3/);
    return true;
  });
});

test('校验失败：已安装 client 哈希与本地构建不一致', async () => {
  const harness = createHarness({ installedClient: 'stale-client-bytes' });
  await assert.rejects(installPlugin(optionsFor(), harness.deps), (error) => {
    assert.equal(error.code, 'VERIFY_FAILED');
    assert.deepEqual(
      error.result.checks.filter((check) => check.status === 'fail').map((check) => check.name),
      ['client_artifact'],
    );
    return true;
  });
});

test('--dry-run：不执行命令、不写 artifact、不改 profile', async () => {
  const harness = createHarness({ profileText: OLD_PROFILE_TEXT });
  const before = [...harness.files].map(([path, bytes]) => [path, bytes.toString('base64')]);
  const result = await installPlugin(
    optionsFor(['--profile', PROFILE, '--dsh-home', DSH_HOME, '--dry-run']),
    harness.deps,
  );
  assert.equal(result.action, 'dry-run');
  assert.equal(result.dry_run, true);
  assert.equal(result.artifact, null);
  assert.equal(result.previous.spec, OLD_SPEC);
  assert.deepEqual(result.plan, [
    renderCommand('vp', ['run', 'verify:client']),
    renderCommand('vp', ['pm', 'pack', '--pack-destination', ARTIFACTS_DIR]),
    renderCommand('dsh', [
      'plugin',
      '--profile',
      PROFILE,
      'add',
      join(ARTIFACTS_DIR, `${PACKAGE_NAME}-0.1.0-<sha12>.tgz`),
    ]),
    renderCommand('dsh', ['--profile', PROFILE, '--dump-config']),
  ]);
  assert.equal(harness.calls.length, 0);
  assert.deepEqual(harness.mkdirs, []);
  assert.deepEqual(harness.renames, []);
  assert.deepEqual(
    [...harness.files].map(([path, bytes]) => [path, bytes.toString('base64')]),
    before,
  );
});

test('--dry-run 配合 --skip-build/--no-verify 只列出会执行的动作', async () => {
  const harness = createHarness();
  const result = await installPlugin(
    optionsFor([
      '--profile',
      PROFILE,
      '--dsh-home',
      DSH_HOME,
      '--dry-run',
      '--skip-build',
      '--no-verify',
    ]),
    harness.deps,
  );
  assert.deepEqual(result.plan, [
    renderCommand('vp', ['pm', 'pack', '--pack-destination', ARTIFACTS_DIR]),
    renderCommand('dsh', [
      'plugin',
      '--profile',
      PROFILE,
      'add',
      join(ARTIFACTS_DIR, `${PACKAGE_NAME}-0.1.0-<sha12>.tgz`),
    ]),
  ]);
  assert.equal(harness.calls.length, 0);
});

test('--from：使用给定 tarball，跳过构建与打包', async () => {
  const fromPath = join(REPO, 'release', 'custom.tgz');
  const harness = createHarness();
  harness.files.set(fromPath, Buffer.from('custom-tarball'));
  const result = await installPlugin(
    optionsFor(['--profile', PROFILE, '--dsh-home', DSH_HOME, '--from', fromPath]),
    harness.deps,
  );
  assert.equal(result.artifact.path, fromPath);
  assert.equal(result.artifact.sha256, sha256Hex(Buffer.from('custom-tarball')));
  assert.equal(
    harness.calls.some((call) => call.command === 'vp'),
    false,
  );
  assert.deepEqual(
    harness.calls.map((call) => call.args[0]),
    ['plugin', '--profile'],
  );
  const clientCheck = result.checks.find((check) => check.name === 'client_artifact');
  assert.equal(clientCheck.status, 'skip');
  assert.equal(result.verified, true);
});

test('--from 指向不存在的 tarball：ARTIFACT_MISSING', async () => {
  const harness = createHarness();
  await assert.rejects(
    installPlugin(
      optionsFor([
        '--profile',
        PROFILE,
        '--dsh-home',
        DSH_HOME,
        '--from',
        join(REPO, 'release', 'missing.tgz'),
      ]),
      harness.deps,
    ),
    (error) => error.code === 'ARTIFACT_MISSING',
  );
  assert.equal(harness.calls.length, 0);
});

test('--skip-build：复用现有 dist，仍执行打包与校验', async () => {
  const harness = createHarness();
  const result = await installPlugin(
    optionsFor(['--profile', PROFILE, '--dsh-home', DSH_HOME, '--skip-build']),
    harness.deps,
  );
  assert.equal(
    harness.calls.some((call) => call.command === 'vp' && call.args[0] === 'run'),
    false,
  );
  assert.ok(harness.calls.some((call) => call.command === 'vp' && call.args[0] === 'pm'));
  assert.equal(result.verified, true);
});

test('--skip-build 且 dist/client.js 缺失：CLIENT_BUNDLE_MISSING', async () => {
  const harness = createHarness({ localClient: null });
  await assert.rejects(
    installPlugin(
      optionsFor(['--profile', PROFILE, '--dsh-home', DSH_HOME, '--skip-build']),
      harness.deps,
    ),
    (error) => {
      assert.equal(error.code, 'CLIENT_BUNDLE_MISSING');
      assert.equal(error.exitCode, 1);
      return true;
    },
  );
  assert.equal(
    harness.calls.some((call) => call.command === 'vp' && call.args[0] === 'pm'),
    false,
  );
  assert.equal(
    harness.calls.some((call) => call.command === 'dsh'),
    false,
  );
});

test('--no-verify：跳过 dump-config 与校验并如实标注', async () => {
  const harness = createHarness();
  const result = await installPlugin(
    optionsFor(['--profile', PROFILE, '--dsh-home', DSH_HOME, '--no-verify']),
    harness.deps,
  );
  assert.equal(result.verified, false);
  assert.deepEqual(result.checks, []);
  assert.equal(harness.calls.filter((call) => call.args.includes('--dump-config')).length, 0);
  assert.match(formatSummary(result), /verification: skipped \(--no-verify\)/u);
  assert.match(formatSummary(result), /运行中的实例需重启\/刷新/u);
});

test('JSON 模式：stdout 恰好一行 JSON，成功载荷字段完整', async () => {
  const harness = createHarness();
  const { code, stdout, stderr } = await runMain(
    ['--profile', PROFILE, '--dsh-home', DSH_HOME, '--json'],
    harness.deps,
  );
  assert.equal(code, 0);
  assert.equal(stdout.length, 1);
  assert.ok(stdout[0].endsWith('\n'));
  const payload = JSON.parse(stdout[0]);
  assert.equal(payload.schema_version, 'plugin-install/1.0');
  assert.equal(payload.ok, true);
  assert.equal(payload.action, 'installed');
  assert.equal(payload.profile, PROFILE);
  assert.equal(payload.package.plugin_id, PACKAGE_NAME);
  assert.equal(payload.artifact.sha256, sha256Hex(Buffer.from('tarball-bytes-v1')));
  assert.equal(payload.verified, true);
  assert.equal(payload.restart_required, true);
  assert.deepEqual(stderr, []);
  assert.ok(harness.logs.some((line) => line.includes('$ vp run verify:client')));
});

test('JSON 模式：失败时仍是一行 JSON 且退出码非零', async () => {
  const harness = createHarness({
    installCode: 9,
    installOutput: 'ERR_PNPM_FETCH_404',
  });
  const { code, stdout } = await runMain(
    ['--profile', PROFILE, '--dsh-home', DSH_HOME, '--json'],
    harness.deps,
  );
  assert.equal(code, 1);
  assert.equal(stdout.length, 1);
  const payload = JSON.parse(stdout[0]);
  assert.equal(payload.ok, false);
  assert.equal(payload.action, 'installed');
  assert.equal(payload.error.code, 'INSTALL_FAILED');
  assert.match(payload.error.detail, /ERR_PNPM_FETCH_404/);
  assert.ok(harness.logs.some((line) => line.includes('$ vp run verify:client')));
  assert.match(harness.logs.join(''), /ERR_PNPM_FETCH_404/u);
});

test('人类可读模式：日志写 stderr，摘要写 stdout', async () => {
  const harness = createHarness();
  const { code, stdout } = await runMain(
    ['--profile', PROFILE, '--dsh-home', DSH_HOME],
    harness.deps,
  );
  assert.equal(code, 0);
  assert.equal(stdout.length, 1);
  assert.match(stdout[0], /action: installed/u);
  assert.match(stdout[0], /verification: 5\/5 checks passed/u);
  const logs = harness.logs.join('');
  assert.match(logs, /\$ vp run verify:client/u);
  assert.match(logs, new RegExp(`\\$ dsh plugin --profile ${PROFILE} add`, 'u'));
  assert.equal(stdout[0].includes('$ vp'), false);
});

test('用法错误：人类可读 exit 2；--json 时输出一行 JSON', async () => {
  const human = await runMain([], createHarness().deps);
  assert.equal(human.code, 2);
  assert.equal(human.stdout.length, 0);
  assert.match(human.stderr.join(''), /USAGE/u);
  const machine = await runMain(['--json'], createHarness().deps);
  assert.equal(machine.code, 2);
  assert.equal(machine.stdout.length, 1);
  const payload = JSON.parse(machine.stdout[0]);
  assert.equal(payload.ok, false);
  assert.equal(payload.profile, null);
  assert.equal(payload.error.code, 'USAGE');
});

test('缺少 --profile：即使存在 DSH_PROFILE/DSH_HOME 也不安装', async () => {
  const harness = createHarness();
  const stdout = [];
  const stderr = [];
  const code = await main(['--json'], {
    deps: harness.deps,
    stdout: (text) => stdout.push(text),
    stderr: (text) => stderr.push(text),
    env: { DSH_PROFILE: 'web', DSH_HOME: '/real/dsh-home' },
    cwd: REPO,
    homedir: '/virtual/home',
    repoRoot: REPO,
  });
  assert.equal(code, 2);
  assert.equal(harness.calls.length, 0);
  assert.equal(stdout.length, 1);
  const payload = JSON.parse(stdout[0]);
  assert.equal(payload.ok, false);
  assert.equal(payload.error.code, 'USAGE');
  assert.match(payload.error.message, /explicit target/u);
});

test('CLI --help 与缺少 --profile 的退出码', () => {
  const help = spawnSync(process.execPath, [SCRIPT, '--help'], {
    encoding: 'utf8',
    timeout: 20000,
    env: cliEnv(),
  });
  assert.ifError(help.error);
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /Usage:/u);
  assert.equal(help.stderr, '');
  const usage = spawnSync(process.execPath, [SCRIPT], {
    encoding: 'utf8',
    timeout: 20000,
    env: cliEnv(),
  });
  assert.ifError(usage.error);
  assert.equal(usage.status, 2);
  assert.equal(usage.stdout, '');
  assert.match(usage.stderr, /USAGE/u);
  const machine = spawnSync(process.execPath, [SCRIPT, '--json'], {
    encoding: 'utf8',
    timeout: 20000,
    env: cliEnv(),
  });
  assert.ifError(machine.error);
  assert.equal(machine.status, 2);
  assert.equal(machine.stdout.split('\n').filter(Boolean).length, 1);
  assert.equal(JSON.parse(machine.stdout).error.code, 'USAGE');
});

test('CLI --dry-run 不创建 profile 目录或 artifact 目录', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-install-cli-'));
  const dshHome = join(root, 'home');
  const artifacts = join(root, 'artifacts');
  const child = spawnSync(
    process.execPath,
    [
      SCRIPT,
      '--profile',
      'probe',
      '--dsh-home',
      dshHome,
      '--artifacts',
      artifacts,
      '--dry-run',
      '--json',
    ],
    { encoding: 'utf8', timeout: 20000, env: cliEnv() },
  );
  assert.ifError(child.error);
  assert.equal(child.status, 0, child.stderr);
  const payload = JSON.parse(child.stdout);
  assert.equal(payload.action, 'dry-run');
  assert.equal(payload.dry_run, true);
  assert.equal(payload.profile, 'probe');
  assert.deepEqual(payload.plan, [
    renderCommand('vp', ['run', 'verify:client']),
    renderCommand('vp', ['pm', 'pack', '--pack-destination', artifacts]),
    renderCommand('dsh', [
      'plugin',
      '--profile',
      'probe',
      'add',
      join(artifacts, `${PACKAGE_NAME}-0.1.0-<sha12>.tgz`),
    ]),
    renderCommand('dsh', ['--profile', 'probe', '--dump-config']),
  ]);
  await assert.rejects(stat(dshHome), (error) => error.code === 'ENOENT');
  await assert.rejects(stat(artifacts), (error) => error.code === 'ENOENT');
});

test('evaluateInstall：缺失清单时给出全部显式失败项', () => {
  const evaluation = evaluateInstall({
    manifestText: null,
    packageName: PACKAGE_NAME,
    pluginId: PACKAGE_NAME,
    dumpConfig: DUMP_CONFIG,
    localClientSha256: null,
    installedClientExists: false,
    installedClientSha256: null,
  });
  assert.equal(evaluation.ok, false);
  assert.deepEqual(
    evaluation.failures.map((check) => check.name),
    ['profile_manifest', 'dependency', 'bundle', 'client_artifact'],
  );
  const skip = evaluateInstall({
    manifestText: OLD_PROFILE_TEXT,
    packageName: PACKAGE_NAME,
    pluginId: PACKAGE_NAME,
    dumpConfig: DUMP_CONFIG,
    localClientSha256: null,
    installedClientExists: true,
    installedClientSha256: 'installed-client',
  });
  assert.equal(skip.ok, true);
  assert.equal(skip.checks.find((check) => check.name === 'client_artifact').status, 'skip');
});

test('重复安装：同内容哈希的 artifact 已存在时直接复用，不再 rename', async () => {
  const harness = createHarness();
  const first = await installPlugin(optionsFor(), harness.deps);
  const second = await installPlugin(optionsFor(), harness.deps);
  assert.equal(first.action, 'installed');
  assert.equal(second.action, 'replaced');
  assert.equal(second.artifact.path, first.artifact.path);
  assert.equal(second.artifact.sha256, first.artifact.sha256);
  assert.equal(harness.renames.length, 1);
  assert.deepEqual(harness.renames[0], [PACKED_TARBALL_PATH, first.artifact.path]);
  assert.ok(harness.files.has(first.artifact.path));
  assert.equal(second.verified, true);
});

test('artifact 路径冲突：同名文件内容不同则 ARTIFACT_CONFLICT', async () => {
  const harness = createHarness();
  const sha = sha256Hex(Buffer.from('tarball-bytes-v1'));
  const hashedPath = join(ARTIFACTS_DIR, artifactFileName(PACKAGE_NAME, '0.1.0', sha));
  harness.files.set(hashedPath, Buffer.from('different-bytes'));
  await assert.rejects(
    installPlugin(optionsFor(), harness.deps),
    (error) => error.code === 'ARTIFACT_CONFLICT',
  );
  assert.equal(
    harness.calls.some((call) => call.command === 'dsh'),
    false,
  );
});

test('--from 且已安装 client 缺失：校验失败而不是 skip', async () => {
  const fromPath = join(REPO, 'release', 'custom.tgz');
  const harness = createHarness({ installedClient: null });
  harness.files.set(fromPath, Buffer.from('custom-tarball'));
  await assert.rejects(
    installPlugin(
      optionsFor(['--profile', PROFILE, '--dsh-home', DSH_HOME, '--from', fromPath]),
      harness.deps,
    ),
    (error) => {
      assert.equal(error.code, 'VERIFY_FAILED');
      assert.deepEqual(
        error.result.checks.filter((check) => check.status === 'fail').map((check) => check.name),
        ['client_artifact'],
      );
      return true;
    },
  );
});

test('commandInvocation：POSIX 直接执行，Windows 经 ComSpec 逐项加引号', () => {
  assert.deepEqual(commandInvocation('vp', ['pm', 'pack'], 'linux', {}), {
    file: 'vp',
    args: ['pm', 'pack'],
    shell: false,
    windowsVerbatimArguments: false,
  });
  const line = '"vp" "pm" "pack" "--pack-destination" "C:\\a b\\out"';
  const win = commandInvocation(
    'vp',
    ['pm', 'pack', '--pack-destination', 'C:\\a b\\out'],
    'win32',
    { ComSpec: 'C:\\Windows\\System32\\cmd.exe' },
  );
  assert.deepEqual(win, {
    file: 'C:\\Windows\\System32\\cmd.exe',
    args: ['/d', '/s', '/c', `"${line}"`],
    shell: false,
    windowsVerbatimArguments: true,
  });
  assert.equal(commandInvocation('vp', [], 'win32', {}).file, 'cmd.exe');
  for (const argument of ['C:\\quote"inside', 'C:\\percent%PATH%']) {
    assert.throws(
      () => commandInvocation('dsh', [argument], 'win32', {}),
      (error) => error.code === 'UNSUPPORTED_ARGUMENT',
    );
  }
});
