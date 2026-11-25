#!/usr/bin/env node
/**
 * One-command install of this bundle into a DSH profile.
 *
 * Flow: build+verify the client bundle -> pack a tarball into .dsh-install/ ->
 * `dsh plugin add` -> verify profile manifest, composition tree, and installed
 * client hash. A previous install of the same package is replaced because the
 * tarball name embeds its own sha256 prefix: pnpm treats a changed file: source
 * as a replacement and edits the profile package.json for us.
 *
 * Only the official `dsh plugin` / `dsh --dump-config` commands touch the
 * profile; this script never edits profile manifests by hand. With --dry-run it
 * writes nothing at all (no build, no pack, no profile change).
 *
 * The profile may belong to a running DSH instance: the new JS module is only
 * loaded after the instance is restarted or the page is refreshed.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { mkdir, readFile, rename, stat } from 'node:fs/promises';
import { homedir as osHomedir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SCHEMA_VERSION = 'plugin-install/1.0';
export const DEFAULT_ARTIFACTS_DIRNAME = '.dsh-install';

const MAX_CAPTURED_OUTPUT = 4 * 1024 * 1024;
const MAX_ERROR_DETAIL = 4000;
const PROFILE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/u;
const SAFE_ARGUMENT = new RegExp('^[A-Za-z0-9_./:=@+-]+$', 'u');

const USAGE = `Usage: node scripts/install-plugin.mjs --profile <name> [options]

Build, pack, and install this bundle into a DSH profile, then verify it.
A previous install of the same package is replaced automatically.

Options:
  --profile <name>     target DSH profile (required; never inferred from $DSH_PROFILE)
  --dsh-home <dir>     DSH home directory (default: $DSH_HOME, then ~/.dsh)
  --dsh <path>         dsh executable (default: dsh from PATH)
  --from <tgz>         install an existing tarball instead of building/packing
  --skip-build         reuse the current dist/ and skip verify:client
  --artifacts <dir>    tarball output directory (default: <repo>/.dsh-install)
  --dry-run            print the plan and profile state, change nothing
  --json               print one JSON object on stdout; logs go to stderr
  --no-verify          skip post-install verification
  -h, --help           show this help

Exit codes: 0 success, 1 install/verification failure, 2 usage error.
`;

/** A failure with a stable machine-readable code and a non-zero exit code. */
export class InstallError extends Error {
  constructor(code, message, { exitCode = 1, detail, result } = {}) {
    super(message);
    this.name = 'InstallError';
    this.code = code;
    this.exitCode = exitCode;
    this.detail = detail;
    this.result = result;
  }
}

function usageError(message) {
  return new InstallError('USAGE', message, { exitCode: 2 });
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function firstNonEmptyString(...values) {
  for (const value of values) {
    if (typeof value === 'string' && value.trim() !== '') return value.trim();
  }
  return undefined;
}

function repositoryRoot() {
  return resolve(fileURLToPath(new URL('..', import.meta.url)));
}

/** Join the profile directory for a DSH home; the profile name is validated. */
export function profileDirectory(dshHome, profile) {
  if (typeof profile !== 'string' || !PROFILE_PATTERN.test(profile))
    throw usageError(`invalid profile name: ${String(profile)}`);
  return join(resolve(dshHome), 'profiles', profile);
}

/** Parse the CLI arguments; pure apart from injected defaults. */
export function parseArgs(argv, context = {}) {
  if (!Array.isArray(argv)) throw usageError('argv must be an array');
  const env = context.env ?? process.env;
  const cwd = context.cwd ?? process.cwd();
  const home = context.homedir ?? osHomedir();
  const repoRoot = context.repoRoot ?? repositoryRoot();
  const options = {
    profile: undefined,
    dshHome: undefined,
    dsh: 'dsh',
    from: undefined,
    artifactsDir: undefined,
    skipBuild: false,
    dryRun: false,
    json: false,
    verify: true,
    help: false,
    repoRoot,
    cwd,
  };
  const valueOptions = new Map([
    ['--profile', 'profile'],
    ['--dsh-home', 'dshHome'],
    ['--dsh', 'dsh'],
    ['--from', 'from'],
    ['--artifacts', 'artifactsDir'],
  ]);
  const flagOptions = new Map([
    ['--skip-build', 'skipBuild'],
    ['--dry-run', 'dryRun'],
    ['--json', 'json'],
    ['--no-verify', 'noVerify'],
    ['--help', 'help'],
  ]);
  const seen = new Set();
  for (let index = 0; index < argv.length; index++) {
    const argument = argv[index];
    if (typeof argument !== 'string' || argument === '')
      throw usageError('arguments must be non-empty strings');
    if (argument === '--') continue; // end-of-options marker inserted by `vp run ... --`
    if (argument === '-h') {
      if (seen.has('--help')) throw usageError('duplicate option: -h/--help');
      seen.add('--help');
      options.help = true;
      continue;
    }
    if (!argument.startsWith('--')) throw usageError(`unexpected argument: ${argument}`);
    const equals = argument.indexOf('=');
    const name = equals === -1 ? argument : argument.slice(0, equals);
    const inlineValue = equals === -1 ? undefined : argument.slice(equals + 1);
    if (valueOptions.has(name)) {
      if (seen.has(name)) throw usageError(`duplicate option: ${name}`);
      seen.add(name);
      let value = inlineValue;
      if (value === undefined) {
        if (index + 1 >= argv.length) throw usageError(`missing value for ${name}`);
        value = argv[++index];
      }
      if (typeof value !== 'string' || value.trim() === '')
        throw usageError(`empty value for ${name}`);
      options[valueOptions.get(name)] = value.trim();
      continue;
    }
    if (flagOptions.has(name)) {
      if (inlineValue !== undefined) throw usageError(`${name} does not take a value`);
      if (seen.has(name)) throw usageError(`duplicate option: ${name}`);
      seen.add(name);
      options[flagOptions.get(name)] = true;
      continue;
    }
    throw usageError(`unknown option: ${name}`);
  }
  if (options.help) return options;
  const profile = firstNonEmptyString(options.profile);
  if (profile === undefined)
    throw usageError(
      'missing --profile: an explicit target is required ($DSH_PROFILE is never used implicitly)',
    );
  if (!PROFILE_PATTERN.test(profile)) throw usageError(`invalid profile name: ${profile}`);
  const dshHomeInput = firstNonEmptyString(options.dshHome, env.DSH_HOME) ?? join(home, '.dsh');
  return {
    ...options,
    profile,
    dshHome: resolve(cwd, dshHomeInput),
    dsh: firstNonEmptyString(options.dsh) ?? 'dsh',
    from: options.from === undefined ? undefined : resolve(cwd, options.from),
    artifactsDir: resolve(
      cwd,
      firstNonEmptyString(options.artifactsDir) ?? join(repoRoot, DEFAULT_ARTIFACTS_DIRNAME),
    ),
    verify: !options.noVerify,
  };
}

/** Read and validate the repository package manifest. */
export function parsePackageInfo(text) {
  let manifest;
  try {
    manifest = JSON.parse(text);
  } catch {
    throw new InstallError('PACKAGE_MANIFEST_INVALID', 'repository package.json is not valid JSON');
  }
  if (!isRecord(manifest))
    throw new InstallError('PACKAGE_MANIFEST_INVALID', 'repository package.json must be an object');
  const { name, version } = manifest;
  if (typeof name !== 'string' || name === '' || typeof version !== 'string' || version === '')
    throw new InstallError(
      'PACKAGE_MANIFEST_INVALID',
      'repository package.json must declare name and version',
    );
  if (!isRecord(manifest.dsh?.bundle))
    throw new InstallError(
      'PACKAGE_NOT_BUNDLE',
      'repository package.json must declare dsh.bundle for profile registration',
    );
  return { name, version, pluginId: name };
}

/** Read the part of a profile package.json this script depends on. */
export function inspectProfileManifest(text, packageName) {
  if (text === null || text === undefined) return { exists: false, spec: null, bundled: false };
  let manifest;
  try {
    manifest = JSON.parse(text);
  } catch {
    throw new InstallError('PROFILE_MANIFEST_INVALID', 'profile package.json is not valid JSON');
  }
  if (!isRecord(manifest))
    throw new InstallError('PROFILE_MANIFEST_INVALID', 'profile package.json must be an object');
  const dependencies = isRecord(manifest.dependencies) ? manifest.dependencies : {};
  const spec = typeof dependencies[packageName] === 'string' ? dependencies[packageName] : null;
  const bundles = Array.isArray(manifest.dsh?.profile?.bundles)
    ? manifest.dsh.profile.bundles.filter((entry) => typeof entry === 'string')
    : [];
  return { exists: true, spec, bundled: bundles.includes(packageName) };
}

/** Content-addressed tarball name; changing bytes changes the pnpm file: spec. */
export function artifactFileName(name, version, sha256Hex) {
  return `${name}-${version}-${sha256Hex.slice(0, 12)}.tgz`;
}

export function sha256Hex(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

/** Render a command for logs without passing it through a shell. */
export function renderCommand(command, args = []) {
  return [command, ...args]
    .map((part) => {
      const text = String(part);
      return SAFE_ARGUMENT.test(text) ? text : `'${text.replaceAll("'", "'\\''")}'`;
    })
    .join(' ');
}

/**
 * Build a shell-free spawn invocation. On Windows the command must go through
 * ComSpec so `.cmd` shims (vp/dsh) resolve; every argument is individually
 * double-quoted and characters that survive cmd quoting are rejected, so no
 * caller-supplied value is ever concatenated into an unquoted command line.
 */
export function commandInvocation(
  command,
  args = [],
  platform = process.platform,
  env = process.env,
) {
  if (platform !== 'win32')
    return {
      file: command,
      args: [...args],
      shell: false,
      windowsVerbatimArguments: false,
    };
  const comspec = firstNonEmptyString(env?.ComSpec, env?.COMSPEC) ?? 'cmd.exe';
  const quoted = [command, ...args].map((part) => {
    const text = String(part);
    if (text.includes('"') || text.includes('%'))
      throw new InstallError(
        'UNSUPPORTED_ARGUMENT',
        `Windows command argument contains an unsupported character: ${text}`,
      );
    return `"${text}"`;
  });
  return {
    file: comspec,
    args: ['/d', '/s', '/c', `"${quoted.join(' ')}"`],
    shell: false,
    windowsVerbatimArguments: true,
  };
}

/**
 * Post-install verification as a pure function.
 * `client_artifact` is skipped when no local build hash is supplied (e.g. --from).
 */
export function evaluateInstall({
  manifestText,
  packageName,
  pluginId,
  dumpConfig,
  localClientSha256,
  installedClientExists,
  installedClientSha256,
}) {
  const checks = [];
  let profile = null;
  let manifestError = null;
  try {
    profile = inspectProfileManifest(manifestText, packageName);
  } catch (error) {
    manifestError = error;
  }
  if (manifestError) {
    checks.push({ name: 'profile_manifest', status: 'fail', detail: manifestError.message });
  } else if (!profile.exists) {
    checks.push({
      name: 'profile_manifest',
      status: 'fail',
      detail: 'profile package.json is missing',
    });
  } else {
    checks.push({
      name: 'profile_manifest',
      status: 'pass',
      detail: 'profile package.json is readable',
    });
  }
  if (profile?.exists) {
    checks.push({
      name: 'dependency',
      status: profile.spec === null ? 'fail' : 'pass',
      detail:
        profile.spec === null
          ? `dependencies["${packageName}"] is missing`
          : `dependencies["${packageName}"] = ${profile.spec}`,
    });
    checks.push({
      name: 'bundle',
      status: profile.bundled ? 'pass' : 'fail',
      detail: profile.bundled
        ? `dsh.profile.bundles includes "${packageName}"`
        : `dsh.profile.bundles does not include "${packageName}"`,
    });
  } else {
    checks.push({
      name: 'dependency',
      status: 'fail',
      detail: 'profile manifest unavailable',
    });
    checks.push({ name: 'bundle', status: 'fail', detail: 'profile manifest unavailable' });
  }
  const dumpText = typeof dumpConfig === 'string' ? dumpConfig : '';
  const dumpPattern = new RegExp(`^\\s*-\\s+id:\\s*${escapeRegExp(pluginId)}\\s*$`, 'mu');
  const dumpOk = dumpText !== '' && dumpPattern.test(dumpText);
  checks.push({
    name: 'dump_config',
    status: dumpOk ? 'pass' : 'fail',
    detail: dumpOk
      ? `composition tree contains "- id: ${pluginId}"`
      : `composition tree does not contain "- id: ${pluginId}"`,
  });
  if (!installedClientExists) {
    checks.push({
      name: 'client_artifact',
      status: 'fail',
      detail: `installed node_modules/${packageName}/dist/client.js is missing`,
    });
  } else if (typeof localClientSha256 !== 'string' || localClientSha256 === '') {
    checks.push({
      name: 'client_artifact',
      status: 'skip',
      detail: 'local dist/client.js unavailable; installed client hash not compared',
    });
  } else if (installedClientSha256 !== localClientSha256) {
    checks.push({
      name: 'client_artifact',
      status: 'fail',
      detail: `installed client sha256 ${installedClientSha256} does not match local ${localClientSha256}`,
    });
  } else {
    checks.push({
      name: 'client_artifact',
      status: 'pass',
      detail: `installed client sha256 matches local (${localClientSha256})`,
    });
  }
  const failures = checks.filter((check) => check.status === 'fail');
  return { ok: failures.length === 0, checks, failures };
}

/** Human-readable summary; command logs never go through stdout. */
export function formatSummary(result) {
  const lines = [
    `profile: ${result.profile}`,
    `dsh home: ${result.dsh_home}`,
    `profile dir: ${result.profile_dir}`,
  ];
  if (result.artifact) {
    lines.push(
      `artifact: ${result.artifact.path}`,
      `  bytes: ${result.artifact.bytes}`,
      `  sha256: ${result.artifact.sha256}`,
    );
  } else if (result.dry_run) {
    lines.push('artifact: not packed (dry run)');
  }
  lines.push(`action: ${result.action}`);
  if (result.previous?.exists) {
    lines.push(
      `previous: dependency=${result.previous.spec ?? '(none)'}, bundled=${result.previous.bundled}`,
    );
  }
  if (result.dry_run) {
    lines.push('plan:', ...result.plan.map((step) => `  ${step}`));
    lines.push('dry run: no artifact or profile changes were made');
  } else if (result.verified) {
    const graded = result.checks.filter((check) => check.status !== 'skip');
    const passed = graded.filter((check) => check.status === 'pass').length;
    lines.push(`verification: ${passed}/${graded.length} checks passed`);
    for (const check of result.checks) {
      lines.push(`  ${check.name}: ${check.status} (${check.detail})`);
    }
  } else {
    lines.push('verification: skipped (--no-verify)');
  }
  lines.push(
    'note: 运行中的实例需重启/刷新才载入新 JS 模块 (restart running instances to load the new JS module)',
  );
  return lines.join('\n');
}

/**
 * Run the whole install pipeline against an injected command runner and fs.
 * `overrides` may replace any part of the default dependency bundle.
 */
export async function installPlugin(options, overrides = {}) {
  const deps = { ...createDefaultDeps(), ...overrides };
  const pkg = parsePackageInfo(
    await readRequiredText(
      join(options.repoRoot, 'package.json'),
      deps,
      'PACKAGE_MANIFEST_MISSING',
    ),
  );
  const profileDir = profileDirectory(options.dshHome, options.profile);
  const manifestPath = join(profileDir, 'package.json');
  const previous = inspectProfileManifest(
    await readOptionalText(manifestPath, deps, 'profile package.json'),
    pkg.name,
  );
  const action = previous.spec === null ? 'installed' : 'replaced';
  const executed = [];
  const log = (text) => deps.stderr(`${text}\n`);
  const run = async (command, args, runOptions = {}) => {
    const rendered = renderCommand(command, args);
    executed.push(rendered);
    log(`$ ${rendered}`);
    let result;
    try {
      result = await deps.run(command, args, {
        cwd: runOptions.cwd ?? options.repoRoot,
        env: runOptions.env ?? deps.env,
      });
    } catch (error) {
      throw new InstallError(
        'COMMAND_FAILED',
        `failed to run ${rendered}: ${error?.message ?? String(error)}`,
      );
    }
    const output = combinedOutput(result).trim();
    if (output !== '') log(output);
    return result;
  };
  const dshEnv = { ...deps.env, DSH_HOME: options.dshHome };

  if (options.dryRun) {
    let artifact = null;
    if (options.from !== undefined) {
      artifact = await describeArtifact(options.from, deps);
      if (artifact === null)
        throw new InstallError('ARTIFACT_MISSING', `tarball not found: ${options.from}`);
    }
    const plannedArtifact =
      artifact?.path ?? join(options.artifactsDir, `${pkg.name}-${pkg.version}-<sha12>.tgz`);
    const plan = [];
    if (artifact !== null) {
      plan.push(`use artifact ${artifact.path}`);
    } else {
      if (!options.skipBuild) plan.push(renderCommand('vp', ['run', 'verify:client']));
      plan.push(renderCommand('vp', ['pm', 'pack', '--pack-destination', options.artifactsDir]));
    }
    plan.push(
      renderCommand(options.dsh, ['plugin', '--profile', options.profile, 'add', plannedArtifact]),
    );
    if (options.verify)
      plan.push(renderCommand(options.dsh, ['--profile', options.profile, '--dump-config']));
    return {
      schema_version: SCHEMA_VERSION,
      ok: true,
      action: 'dry-run',
      dry_run: true,
      profile: options.profile,
      profile_dir: profileDir,
      dsh_home: options.dshHome,
      package: publicPackage(pkg),
      artifact,
      previous: publicPrevious(previous),
      plan,
      checks: [],
      verified: false,
      executed: [],
      restart_required: true,
    };
  }

  let artifact;
  if (options.from !== undefined) {
    artifact = await describeArtifact(options.from, deps);
    if (artifact === null)
      throw new InstallError('ARTIFACT_MISSING', `tarball not found: ${options.from}`);
  } else {
    if (!options.skipBuild) {
      const build = await run('vp', ['run', 'verify:client']);
      if (build.code !== 0)
        throw new InstallError('BUILD_FAILED', `vp run verify:client exited with ${build.code}`, {
          detail: errorDetail(build),
        });
    }
    const clientPath = join(options.repoRoot, 'dist', 'client.js');
    const clientStat = await deps.statFile(clientPath);
    if (!clientStat?.isFile)
      throw new InstallError(
        'CLIENT_BUNDLE_MISSING',
        `${clientPath} is missing; run without --skip-build (or run vp run verify:client) first`,
      );
    await deps.mkdirp(options.artifactsDir);
    const pack = await run('vp', ['pm', 'pack', '--pack-destination', options.artifactsDir]);
    if (pack.code !== 0)
      throw new InstallError('PACK_FAILED', `vp pm pack exited with ${pack.code}`, {
        detail: errorDetail(pack),
      });
    const packedPath = join(options.artifactsDir, `${pkg.name}-${pkg.version}.tgz`);
    const packedStat = await deps.statFile(packedPath);
    if (!packedStat?.isFile)
      throw new InstallError('PACK_FAILED', `vp pm pack did not produce ${packedPath}`, {
        detail: errorDetail(pack),
      });
    const bytes = await deps.readBytes(packedPath);
    const artifactSha256 = sha256Hex(bytes);
    const hashedPath = join(
      options.artifactsDir,
      artifactFileName(pkg.name, pkg.version, artifactSha256),
    );
    const hashedStat = hashedPath === packedPath ? null : await deps.statFile(hashedPath);
    if (hashedStat?.isFile) {
      const existingSha256 = sha256Hex(await deps.readBytes(hashedPath));
      if (existingSha256 !== artifactSha256)
        throw new InstallError(
          'ARTIFACT_CONFLICT',
          `artifact ${hashedPath} exists with different content; use another --artifacts directory`,
        );
    } else if (hashedPath !== packedPath) {
      await deps.rename(packedPath, hashedPath);
    }
    artifact = {
      path: hashedPath,
      basename: basename(hashedPath),
      bytes: bytes.length,
      sha256: artifactSha256,
    };
  }

  const base = {
    schema_version: SCHEMA_VERSION,
    ok: true,
    action,
    dry_run: false,
    profile: options.profile,
    profile_dir: profileDir,
    dsh_home: options.dshHome,
    package: publicPackage(pkg),
    artifact,
    previous: publicPrevious(previous),
    checks: [],
    verified: false,
    executed,
    restart_required: true,
  };

  const install = await run(
    options.dsh,
    ['plugin', '--profile', options.profile, 'add', artifact.path],
    { env: dshEnv },
  );
  if (install.code !== 0)
    throw new InstallError('INSTALL_FAILED', `dsh plugin add exited with ${install.code}`, {
      result: { ...base, ok: false },
      detail: errorDetail(install),
    });

  if (!options.verify) return base;

  const afterManifestText = await readOptionalText(manifestPath, deps, 'profile package.json');
  const dump = await run(options.dsh, ['--profile', options.profile, '--dump-config'], {
    env: dshEnv,
  });
  const localClient =
    options.from === undefined ? await describeLocalClient(options.repoRoot, deps) : null;
  const installedClientPath = join(profileDir, 'node_modules', pkg.name, 'dist', 'client.js');
  const installedClient = await readOptionalBytes(installedClientPath, deps);
  const evaluation = evaluateInstall({
    manifestText: afterManifestText,
    packageName: pkg.name,
    pluginId: pkg.pluginId,
    dumpConfig: dump.code === 0 ? dump.stdout : null,
    localClientSha256: localClient?.sha256 ?? null,
    installedClientExists: installedClient !== null,
    installedClientSha256: installedClient === null ? null : sha256Hex(installedClient),
  });
  if (dump.code !== 0) {
    const dumpCheck = evaluation.checks.find((check) => check.name === 'dump_config');
    if (dumpCheck) {
      const tail = errorDetail(dump);
      dumpCheck.detail = `dump-config exited with ${dump.code}${tail === '' ? '' : `: ${tail}`}`;
    }
  }
  if (!evaluation.ok) {
    throw new InstallError(
      'VERIFY_FAILED',
      `install verification failed: ${evaluation.failures.map((check) => check.name).join(', ')}`,
      {
        result: { ...base, ok: false, checks: evaluation.checks, verified: false },
      },
    );
  }
  return { ...base, checks: evaluation.checks, verified: true };
}

/** CLI entry point: returns the process exit code instead of exiting. */
export async function main(argv = process.argv.slice(2), context = {}) {
  const stdout = context.stdout ?? ((text) => process.stdout.write(text));
  const stderr = context.stderr ?? ((text) => process.stderr.write(text));
  const jsonRequested = Array.isArray(argv) && argv.includes('--json');
  let options = null;
  try {
    options = parseArgs(argv, {
      env: context.env ?? process.env,
      cwd: context.cwd,
      homedir: context.homedir,
      repoRoot: context.repoRoot,
    });
    if (options.help) {
      stdout(USAGE);
      return 0;
    }
    const result = await installPlugin(options, context.deps ?? {});
    if (options.json) stdout(`${JSON.stringify(result)}\n`);
    else stdout(`${formatSummary(result)}\n`);
    return 0;
  } catch (error) {
    const failure =
      error instanceof InstallError
        ? error
        : new InstallError('UNEXPECTED', error?.message ?? String(error));
    if (options?.json ?? jsonRequested) {
      const payload = failure.result
        ? { ...failure.result, ok: false, error: serializeError(failure) }
        : {
            schema_version: SCHEMA_VERSION,
            ok: false,
            profile: options?.profile ?? null,
            error: serializeError(failure),
          };
      stdout(`${JSON.stringify(payload)}\n`);
    } else {
      stderr(`install-plugin: ${failure.code}: ${failure.message}\n`);
      if (failure.detail) stderr(`--- command output (tail) ---\n${failure.detail}\n`);
      for (const check of failure.result?.checks ?? []) {
        if (check.status !== 'pass') stderr(`  ${check.name}: ${check.status} - ${check.detail}\n`);
      }
      if (failure.code === 'USAGE') stderr('run with --help for usage\n');
    }
    return failure.exitCode;
  }
}

function createDefaultDeps() {
  return {
    run: spawnCommand,
    readText: (path) => readFile(path, 'utf8'),
    readBytes: (path) => readFile(path),
    statFile: async (path) => {
      try {
        return await stat(path);
      } catch (error) {
        if (error?.code === 'ENOENT') return null;
        throw error;
      }
    },
    rename: (from, to) => rename(from, to),
    mkdirp: (path) => mkdir(path, { recursive: true }),
    env: process.env,
    stderr: (text) => process.stderr.write(text),
  };
}

function spawnCommand(command, args, options = {}) {
  const invocation = commandInvocation(command, args);
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(invocation.file, invocation.args, {
      cwd: options.cwd,
      env: options.env,
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: invocation.shell,
      windowsVerbatimArguments: invocation.windowsVerbatimArguments,
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout = appendCaptured(stdout, chunk);
    });
    child.stderr.on('data', (chunk) => {
      stderr = appendCaptured(stderr, chunk);
    });
    child.once('error', rejectPromise);
    child.once('close', (code, signal) =>
      resolvePromise({ code: code ?? (signal ? 1 : 0), signal: signal ?? null, stdout, stderr }),
    );
  });
}

function appendCaptured(current, chunk) {
  const next = current + chunk.toString('utf8');
  return next.length > MAX_CAPTURED_OUTPUT ? next.slice(-MAX_CAPTURED_OUTPUT) : next;
}

function combinedOutput(result) {
  return `${result?.stdout ?? ''}${result?.stderr ?? ''}`;
}

function errorDetail(result) {
  const text = combinedOutput(result).trim();
  return text.length > MAX_ERROR_DETAIL ? `…${text.slice(-MAX_ERROR_DETAIL)}` : text;
}

function serializeError(error) {
  const payload = { code: error.code, message: error.message };
  if (error.detail) payload.detail = error.detail;
  return payload;
}

function publicPackage(pkg) {
  return { name: pkg.name, version: pkg.version, plugin_id: pkg.pluginId };
}

function publicPrevious(previous) {
  return { exists: previous.exists, spec: previous.spec, bundled: previous.bundled };
}

async function describeArtifact(path, deps) {
  const info = await deps.statFile(path);
  if (!info?.isFile) return null;
  const bytes = await deps.readBytes(path);
  return {
    path: resolve(path),
    basename: basename(path),
    bytes: bytes.length,
    sha256: sha256Hex(bytes),
  };
}

async function describeLocalClient(repoRoot, deps) {
  const path = join(repoRoot, 'dist', 'client.js');
  const bytes = await readOptionalBytes(path, deps);
  if (bytes === null) return null;
  return { path, bytes: bytes.length, sha256: sha256Hex(bytes) };
}

async function readRequiredText(path, deps, code) {
  try {
    return await deps.readText(path);
  } catch (error) {
    if (error?.code === 'ENOENT') throw new InstallError(code, `file not found: ${path}`);
    throw new InstallError(
      'IO_FAILED',
      `cannot read ${path}: ${error?.code ?? error?.message ?? String(error)}`,
    );
  }
}

async function readOptionalText(path, deps, label) {
  try {
    return await deps.readText(path);
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw new InstallError(
      'IO_FAILED',
      `cannot read ${label} at ${path}: ${error?.code ?? error?.message ?? String(error)}`,
    );
  }
}

async function readOptionalBytes(path, deps) {
  try {
    return await deps.readBytes(path);
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw new InstallError(
      'IO_FAILED',
      `cannot read ${path}: ${error?.code ?? error?.message ?? String(error)}`,
    );
  }
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

function isDirectExecution() {
  try {
    return (
      Boolean(process.argv[1]) &&
      realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url))
    );
  } catch {
    return false;
  }
}

if (isDirectExecution()) {
  main().then((code) => {
    process.exitCode = code;
  });
}
