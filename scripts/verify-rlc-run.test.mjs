import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { main as verifyRun } from './verify-rlc-run.mjs';

const script = fileURLToPath(new URL('./verify-rlc-run.mjs', import.meta.url));
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const prefix = 'dsh-rlc-run-test-';
const groups = () => [
  {
    terminals: [
      ['V1', '1'],
      ['R1', '1'],
    ],
    referenceGround: false,
  },
  {
    terminals: [
      ['R1', '2'],
      ['L1', '1'],
      ['C1', '1'],
    ],
    referenceGround: false,
  },
  {
    terminals: [
      ['V1', '2'],
      ['L1', '2'],
      ['C1', '2'],
    ],
    referenceGround: true,
  },
];

function fixture(t, backend = 'circuitikz') {
  const root = realpathSync(tmpdir());
  const directory = realpathSync(mkdtempSync(join(root, prefix)));
  t.after(() => {
    assert.equal(realpathSync(directory), directory);
    assert.equal(dirname(directory), root);
    assert.ok(basename(directory).startsWith(prefix));
    rmSync(directory, { recursive: true });
  });
  const paths = ['execution.json', 'source.txt', 'artifact.bin', 'readback.json'].map((name) =>
    join(directory, name),
  );
  const source = Buffer.from('\uFEFFprivate-fixture-text Ω\r\n');
  // Deliberately not SVG: the combined command checks supplied files, not syntax or origin.
  const artifact = Buffer.from([0, 17, 255, 128]);
  const execution = {
    backend,
    format: 'svg',
    source_format: backend === 'circuitikz' ? 'tex' : 'py',
    version: 'mock renderer',
    source_execution: 'executed',
    source: source.toString('utf8'),
    source_bytes: source.length,
    source_sha256: digest(source),
    artifact_base64: artifact.toString('base64'),
    bytes: artifact.length,
    sha256: digest(artifact),
    report: { session: 'private-fixture-text' },
  };
  const evidence = {
    schema_version: 'schematic-readback/1.0',
    backend,
    source_sha256: digest(source),
    artifact_sha256: digest(artifact),
    groups: groups(),
  };
  writeFileSync(paths[1], source, { flag: 'wx' });
  writeFileSync(paths[2], artifact, { flag: 'wx' });
  return { directory, paths, backend, execution, evidence };
}

function run(f, args = [f.backend, ...f.paths]) {
  writeFileSync(f.paths[0], JSON.stringify(f.execution));
  writeFileSync(f.paths[3], JSON.stringify(f.evidence));
  const before = f.paths.map((path) => readFileSync(path));
  const result = spawnSync(process.execPath, [script, ...args], {
    encoding: 'utf8',
    cwd: f.directory,
    timeout: 15000,
  });
  assert.ifError(result.error);
  for (const sensitive of [f.directory, 'private-fixture-text']) {
    assert.ok(!result.stdout.includes(sensitive));
    assert.ok(!result.stderr.includes(sensitive));
  }
  assert.equal(readdirSync(f.directory).length, 4);
  assert.deepEqual(
    f.paths.map((path) => readFileSync(path)),
    before,
  );
  return result;
}

// Count real opens of test files, not filesystem activity of the test runner.
// Patching is synchronous and restored before yielding control.
function traceOpens(paths, runCheck) {
  const opened = [];
  const openSync = fs.openSync;
  fs.openSync = (file, ...args) => {
    const name = paths.indexOf(file);
    if (name !== -1) opened.push(name);
    return openSync(file, ...args);
  };
  syncBuiltinESMExports();
  try {
    return { report: runCheck(), opened };
  } finally {
    fs.openSync = openSync;
    syncBuiltinESMExports();
  }
}

test('joint checker opens source and artifact only once and checks one byte snapshot', (t) => {
  const f = fixture(t);
  writeFileSync(f.paths[0], JSON.stringify(f.execution));
  writeFileSync(f.paths[3], JSON.stringify(f.evidence));
  const result = traceOpens(f.paths, () => verifyRun([f.backend, ...f.paths]));
  assert.equal(result.report.matches, true);
  assert.deepEqual(result.opened, [0, 1, 2, 3]);
});

test('ambiguous execution receipt stops before opening source, artifact or readback', (t) => {
  const f = fixture(t, 'schemdraw');
  writeFileSync(f.paths[0], JSON.stringify(f.execution).replace('{', '{"backend":"circuitikz",'));
  writeFileSync(f.paths[3], JSON.stringify(f.evidence));
  const result = traceOpens(f.paths, () =>
    assert.throws(() => verifyRun([f.backend, ...f.paths]), { code: 'RLC_RUN_INVALID' }),
  );
  assert.deepEqual(result.opened, [0]);
});

test('execution mismatch short-circuits before opening a malformed readback', (t) => {
  const f = fixture(t);
  f.execution.sha256 = '0'.repeat(64);
  writeFileSync(f.paths[0], JSON.stringify(f.execution));
  writeFileSync(f.paths[3], 'not json');
  const result = traceOpens(f.paths, () => verifyRun([f.backend, ...f.paths]));
  assert.equal(result.report.matches, false);
  assert.equal(result.report.reason, 'execution-bytes-mismatch');
  assert.deepEqual(result.opened, [0, 1, 2]);
});

function report(result, backend, matches, reason) {
  assert.equal(result.status, matches ? 0 : 2, result.stderr);
  assert.equal(result.stderr, '');
  assert.deepEqual(JSON.parse(result.stdout), {
    schema_version: 'rlc-run-check/1.0',
    scope: 'supplied-receipt-and-groups-only',
    backend,
    matches,
    reason,
  });
}

for (const backend of ['circuitikz', 'schemdraw']) {
  test(`${backend} jointly checks supplied execution bytes and caller groups, not SVG provenance`, (t) => {
    const f = fixture(t, backend);
    report(run(f), backend, true, null);
  });
}

// Independent synthetic transcriptions, not derived from the expected groups or an IR.
const labelObservations = (artifact) => ({
  schema_version: 'schematic-label-observations/1.0',
  artifact_sha256: digest(artifact),
  reference_ground_label: 'observed-return',
  terminals: [
    { component_id: 'V1', terminal_id: '1', net_label: 'observed-input' },
    { component_id: 'V1', terminal_id: '2', net_label: 'observed-return' },
    { component_id: 'R1', terminal_id: '1', net_label: 'observed-input' },
    { component_id: 'R1', terminal_id: '2', net_label: 'observed-output' },
    { component_id: 'L1', terminal_id: '1', net_label: 'observed-output' },
    { component_id: 'L1', terminal_id: '2', net_label: 'observed-return' },
    { component_id: 'C1', terminal_id: '1', net_label: 'observed-output' },
    { component_id: 'C1', terminal_id: '2', net_label: 'observed-return' },
  ],
});
for (const backend of ['circuitikz', 'schemdraw']) {
  for (const miscopied of [false, true]) {
    test(`${backend} synthetic label CLI → joint CLI ${miscopied ? 'rejects a miscopied label on unchanged bytes' : 'accepts matching observations'}`, (t) => {
      const f = fixture(t, backend);
      const observationsPath = join(f.directory, 'observations.json');
      const originalArtifact = readFileSync(f.paths[2]);
      const observations = labelObservations(originalArtifact);
      if (miscopied) observations.terminals[6].net_label = 'miscopied-output';
      writeFileSync(observationsPath, JSON.stringify(observations), { flag: 'wx' });
      writeFileSync(f.paths[0], JSON.stringify(f.execution), { flag: 'wx' });
      const inputs = [f.paths[0], f.paths[1], f.paths[2], observationsPath];
      const before = inputs.map((path) => readFileSync(path));
      const prepared = spawnSync(
        process.execPath,
        [
          fileURLToPath(new URL('./prepare-rlc-label-readback.mjs', import.meta.url)),
          backend,
          f.paths[1],
          f.paths[2],
          observationsPath,
        ],
        { encoding: 'utf8', cwd: f.directory, timeout: 15000 },
      );
      assert.ifError(prepared.error);
      assert.equal(prepared.status, 0, prepared.stderr);
      assert.equal(prepared.stderr, '');
      assert.deepEqual(
        inputs.map((path) => readFileSync(path)),
        before,
      );
      assert.equal(readdirSync(f.directory).length, 4, 'preparer must not write files');
      const envelope = JSON.parse(prepared.stdout);
      assert.equal(envelope.artifact_sha256, observations.artifact_sha256);
      assert.equal(envelope.artifact_sha256, f.execution.sha256);
      assert.equal(envelope.source_sha256, f.execution.source_sha256);
      writeFileSync(f.paths[3], prepared.stdout, { flag: 'wx' });
      const evidenceBytes = readFileSync(f.paths[3]);
      const checked = spawnSync(process.execPath, [script, backend, ...f.paths], {
        encoding: 'utf8',
        cwd: f.directory,
        timeout: 15000,
      });
      assert.ifError(checked.error);
      report(checked, backend, !miscopied, miscopied ? 'readback-mismatch' : null);
      assert.deepEqual(
        inputs.map((path) => readFileSync(path)),
        before,
      );
      assert.deepEqual(readFileSync(f.paths[3]), evidenceBytes);
      assert.deepEqual(readFileSync(f.paths[2]), originalArtifact);
      assert.equal(readdirSync(f.directory).length, 5);
      for (const result of [prepared, checked]) {
        for (const sensitive of [f.directory, 'private-fixture-text']) {
          assert.equal(result.stdout.includes(sensitive), false);
          assert.equal(result.stderr.includes(sensitive), false);
        }
      }
    });
  }
}

for (const [name, reason, change] of [
  [
    'execution from a different run',
    'execution-bytes-mismatch',
    (f) => {
      f.execution.sha256 = '0'.repeat(64);
    },
  ],
  [
    'different backend in execution',
    'backend-mismatch',
    (f) => {
      f.execution.backend = 'schemdraw';
      f.execution.source_format = 'py';
    },
  ],
  [
    'non-SVG execution format',
    'format-not-svg',
    (f) => {
      f.execution.format = 'pdf';
    },
  ],
  [
    'different backend in readback',
    'readback-mismatch',
    (f) => {
      f.evidence.backend = 'schemdraw';
    },
  ],
  [
    'different source digest in readback',
    'readback-mismatch',
    (f) => {
      f.evidence.source_sha256 = '0'.repeat(64);
    },
  ],
  [
    'different artifact digest in readback',
    'readback-mismatch',
    (f) => {
      f.evidence.artifact_sha256 = '0'.repeat(64);
    },
  ],
  [
    'reference ground not observed',
    'readback-mismatch',
    (f) => {
      f.evidence.groups[2].referenceGround = false;
    },
  ],
  [
    'open terminal despite matching digests',
    'readback-mismatch',
    (f) => {
      f.evidence.groups[1].terminals.pop();
    },
  ],
]) {
  test(`joint report refuses ${name}`, (t) => {
    const f = fixture(t);
    change(f);
    report(run(f), f.backend, false, reason);
  });
}

for (const [name, change] of [
  [
    'bad execution envelope',
    (f) => {
      f.execution.source_execution = 'not-executed';
    },
  ],
  [
    'bad readback envelope',
    (f) => {
      f.evidence.note = 'private-fixture-text';
    },
  ],
  [
    'invalid observed groups',
    (f) => {
      f.evidence.groups[2].referenceGround = null;
    },
  ],
]) {
  test(`joint command rejects ${name} without disclosing input`, (t) => {
    const f = fixture(t);
    change(f);
    const result = run(f);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /RLC_RUN_INVALID/);
  });
}

test('invalid backend and missing files produce no success report', (t) => {
  const f = fixture(t);
  for (const args of [
    [],
    ['private-fixture-text', ...f.paths],
    [f.backend, ...f.paths.slice(0, 3), join(f.directory, 'missing')],
  ]) {
    const result = run(f, args);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /RLC_RUN_INVALID/);
  }
});
