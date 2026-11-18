import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { platform, release, arch } from 'node:os';
import { resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

export function boundedRun(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    shell: false,
    timeout: 8000,
    maxBuffer: 64 * 1024,
    windowsHide: true,
    ...options,
  });
  if (result.error || result.status !== 0)
    return { status: 'BLOCKED', reason: result.error?.code ?? `exit:${result.status}` };
  return {
    status: 'PASS',
    output: `${result.stdout ?? ''}${result.stderr ?? ''}`.trim().slice(0, 4096),
  };
}
export function verifyManifest(directory) {
  const root = resolve(directory);
  const manifest = JSON.parse(readFileSync(resolve(root, 'MANIFEST.json'), 'utf8'));
  const errors = [];
  const sourceEntries = manifest.files.filter(
    (entry) => !/(^|\/)__pycache__\//.test(entry.path) && !/\.py[cod]$/.test(entry.path),
  );
  for (const entry of sourceEntries) {
    const file = resolve(root, entry.path);
    if (!file.startsWith(root + sep)) {
      errors.push({ path: entry.path, error: 'outside archive root' });
      continue;
    }
    try {
      const bytes = readFileSync(file);
      const hash = createHash('sha256').update(bytes).digest('hex');
      if (hash !== entry.sha256 || bytes.length !== entry.bytes)
        errors.push({ path: entry.path, error: 'hash or byte length mismatch' });
    } catch {
      errors.push({ path: entry.path, error: 'missing or unreadable' });
    }
  }
  return {
    status: errors.length ? 'FAIL' : 'PASS',
    checked: sourceEntries.length,
    excludedGeneratedCaches: manifest.files.length - sourceEntries.length,
    errors,
  };
}
const PYTHON_PROBE = [
  'import importlib.util,importlib.metadata,json,sys',
  'modules={name:(importlib.metadata.version(distribution) if importlib.util.find_spec(name) else None) for name,distribution in [("schemdraw","schemdraw"),("yaml","PyYAML"),("jsonschema","jsonschema")]}',
  'print(json.dumps({"version":sys.version.split()[0],"modules":modules}))',
].join(';');
export function collectEnvironment({
  run = boundedRun,
  python = 'python',
  env = process.env,
} = {}) {
  const executable = (name) => (process.platform === 'win32' && name === 'vp' ? 'vp.exe' : name);
  const result = {
    schema_version: '1.0',
    measured_at: new Date().toISOString(),
    os: { platform: platform(), release: release(), arch: arch() },
    node: process.version,
    tools: Object.fromEntries(
      ['vp', 'pdflatex', 'latex', 'dvisvgm', 'ngspice'].map((name) => [
        name,
        run(executable(name), name === 'ngspice' ? ['-v'] : ['--version']),
      ]),
    ),
  };
  const py = run(python, ['-B', '-c', PYTHON_PROBE]);
  if (py.status === 'PASS') {
    try {
      result.python = { status: 'PASS', ...JSON.parse(py.output) };
    } catch {
      result.python = { status: 'BLOCKED', reason: 'invalid capability response' };
    }
  } else result.python = py;
  result.dsh = { status: 'BLOCKED', reason: 'DSH installation runtime is not declared' };
  if (env.DSH_INSTALL_DIR && env.DSH_NODE_EXECUTABLE) {
    result.dsh = run(
      env.DSH_NODE_EXECUTABLE,
      [
        '-e',
        'const fs=require("node:fs"),p=require("node:path");const m=JSON.parse(fs.readFileSync(p.join(process.env.DSH_INSTALL_DIR,"package.json"),"utf8"));console.log(JSON.stringify({name:m.name,version:m.version}))',
      ],
      { env: { ...env, ELECTRON_RUN_AS_NODE: '1' } },
    );
  }
  return result;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 2 || !['--python', '--manifest'].includes(args[0]))) {
    console.error(
      'Usage: vp exec node scripts/probe-environment.mjs [--python <executable> | --manifest <directory>]',
    );
    process.exitCode = 2;
  } else {
    const report =
      args[0] === '--manifest'
        ? verifyManifest(args[1])
        : collectEnvironment({ python: args[1] ?? 'python' });
    console.log(JSON.stringify(report, null, 2));
    if (report.status === 'FAIL') process.exitCode = 1;
  }
}
