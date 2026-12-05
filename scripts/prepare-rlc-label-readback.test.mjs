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
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { main as prepare } from './prepare-rlc-label-readback.mjs';
import { main as verify } from './verify-rlc-readback.mjs';

const script = fileURLToPath(new URL('./prepare-rlc-label-readback.mjs', import.meta.url));
const hash = (data) => createHash('sha256').update(data).digest('hex');
const prefix = 'dsh-label-readback-test-';
// Artificial observations; these are not extracted from the test file.
const rows = () =>
  [
    ['V1', '2', '参考'],
    ['V1', '1', 'VIN'],
    ['R1', '1', 'VIN'],
    ['R1', '2', 'GND'],
    ['L1', '1', 'GND'],
    ['L1', '2', '参考'],
    ['C1', '1', 'GND'],
    ['C1', '2', '参考'],
  ].map(([component_id, terminal_id, net_label]) => ({ component_id, terminal_id, net_label }));

function fixture(t, backend = 'circuitikz') {
  const root = realpathSync(tmpdir());
  const dir = realpathSync(mkdtempSync(join(root, prefix)));
  t.after(() => {
    assert.equal(realpathSync(dir), dir);
    assert.equal(dirname(dir), root);
    assert.ok(basename(dir).startsWith(prefix));
    rmSync(dir, { recursive: true });
  });
  const paths = ['input source.txt', 'artifact.bin', 'manual observations.json'].map((name) =>
    join(dir, name),
  );
  const source = Buffer.from('\uFEFFsource Ω\r\n');
  const artifact = Buffer.from([0, 128, 255, 3]);
  const observations = {
    schema_version: 'schematic-label-observations/1.0',
    artifact_sha256: hash(artifact),
    terminals: rows(),
    reference_ground_label: '参考',
  };
  writeFileSync(paths[0], source, { flag: 'wx' });
  writeFileSync(paths[1], artifact, { flag: 'wx' });
  const save = (input = observations) =>
    writeFileSync(paths[2], Buffer.isBuffer(input) ? input : JSON.stringify(input));
  save();
  return { dir, paths, source, artifact, observations, save, backend, args: [backend, ...paths] };
}

for (const backend of ['circuitikz', 'schemdraw']) {
  test(`${backend}: hand-transcribed labels generate a strict existing readback envelope`, (t) => {
    const f = fixture(t, backend);
    const original = f.paths.map((path) => readFileSync(path));
    const result = spawnSync(process.execPath, [script, ...f.args], {
      cwd: f.dir,
      encoding: 'utf8',
      timeout: 15000,
    });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, '');
    assert.deepEqual(JSON.parse(result.stdout), {
      schema_version: 'schematic-readback/1.0',
      backend,
      source_sha256: hash(f.source),
      artifact_sha256: hash(f.artifact),
      groups: [
        {
          terminals: [
            ['V1', '2'],
            ['L1', '2'],
            ['C1', '2'],
          ],
          referenceGround: true,
        },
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
      ],
    });
    assert.equal(readdirSync(f.dir).length, 3);
    assert.deepEqual(
      f.paths.map((path) => readFileSync(path)),
      original,
    );
    const evidence = join(f.dir, 'readback.json');
    writeFileSync(evidence, result.stdout, { flag: 'wx' });
    assert.equal(verify([backend, f.paths[0], f.paths[1], evidence]).matches, true);
  });
}

test('does not case-fold labels or infer reference ground from a GND label', (t) => {
  const f = fixture(t);
  f.observations.terminals[2].net_label = 'vin';
  f.save();
  const evidence = prepare(f.args);
  assert.equal(evidence.groups.length, 4);
  assert.deepEqual(
    evidence.groups
      .filter(({ referenceGround }) => referenceGround)
      .map(({ terminals }) => terminals),
    [
      [
        ['V1', '2'],
        ['L1', '2'],
        ['C1', '2'],
      ],
    ],
  );
});

test('does not fill missing observations with expected fixture terminals', (t) => {
  const f = fixture(t);
  f.observations.terminals = f.observations.terminals.slice(0, 1);
  f.save();
  const evidence = join(f.dir, 'readback.json');
  writeFileSync(evidence, JSON.stringify(prepare(f.args)), { flag: 'wx' });
  const report = verify([f.backend, f.paths[0], f.paths[1], evidence]);
  assert.equal(report.matches, false);
  assert.equal(report.missingTerminals.length, 7);
});

for (const [name, mutate] of [
  [
    'missing ground observation',
    (o) => {
      o.reference_ground_label = null;
    },
  ],
  [
    'unobserved ground label',
    (o) => {
      o.reference_ground_label = 'not present';
    },
  ],
  [
    'unspecified terminal net',
    (o) => {
      o.terminals[1].net_label = null;
    },
  ],
  [
    'duplicate terminal',
    (o) => {
      o.terminals.push({ ...o.terminals[0], net_label: 'other' });
    },
  ],
  [
    'extra top-level fields',
    (o) => {
      o.raw = 'private-input';
    },
  ],
  [
    'extra terminal fields',
    (o) => {
      o.terminals[0].origin = 'private-input';
    },
  ],
  [
    'whitespace alias',
    (o) => {
      o.terminals[1].net_label = ' VIN';
    },
  ],
  [
    'control character',
    (o) => {
      o.terminals[1].component_id = 'V\u00001';
    },
  ],
  [
    'unpaired surrogate',
    (o) => {
      o.terminals[1].terminal_id = '\uD800';
    },
  ],
  [
    'digest suffix',
    (o) => {
      o.artifact_sha256 += '\n';
    },
  ],
  [
    'empty terminal list',
    (o) => {
      o.terminals = [];
    },
  ],
  [
    'overlong terminal list',
    (o) => {
      o.terminals = Array.from({ length: 257 }, (_, i) => ({
        component_id: `C${i}`,
        terminal_id: '1',
        net_label: '参考',
      }));
    },
  ],
]) {
  test(`rejects ${name}`, (t) => {
    const f = fixture(t);
    mutate(f.observations);
    f.save();
    assert.throws(() => prepare(f.args));
  });
}

test('ambiguous transcription keys cannot change the selected reference or terminal label', (t) => {
  const f = fixture(t);
  const json = JSON.stringify(f.observations);
  for (const changed of [
    json.replace('{', '{"reference_ground_label":"GND",'),
    json.replace('"net_label":', '"net_\\u006cabel":"GND","net_label":'),
  ]) {
    assert.notEqual(changed, json);
    f.save(Buffer.from(changed));
    assert.throws(() => prepare(f.args), { code: 'LABEL_READBACK_INVALID' });
    const result = spawnSync(process.execPath, [script, ...f.args], {
      encoding: 'utf8',
      timeout: 15000,
    });
    assert.ifError(result.error);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.equal(result.stderr, 'LABEL_READBACK_INVALID\n');
  }
});

test('declared artifact digest mismatch yields exit 2 with no envelope', (t) => {
  const f = fixture(t);
  writeFileSync(f.paths[1], Buffer.from([1, 128, 255, 3]));
  const result = spawnSync(process.execPath, [script, ...f.args], {
    encoding: 'utf8',
    timeout: 15000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 2);
  assert.equal(result.stdout, '');
  assert.ok(result.stderr.trim());
  assert.ok(!result.stderr.includes(f.dir));
});

test('invalid bytes, JSON BOM, limits or missing files cannot yield a readback envelope', (t) => {
  const f = fixture(t);
  for (const bytes of [
    Buffer.from([0xff]),
    Buffer.from('\uFEFF' + JSON.stringify(f.observations)),
    Buffer.alloc(64 * 1024 + 1, 32),
  ]) {
    f.save(bytes);
    assert.throws(() => prepare(f.args));
  }
  f.save();
  writeFileSync(f.paths[0], Buffer.from([0xff]));
  assert.throws(() => prepare(f.args));
  const result = spawnSync(
    process.execPath,
    [script, f.backend, ...f.paths.slice(0, 2), join(f.dir, 'private-input')],
    { encoding: 'utf8', timeout: 15000 },
  );
  assert.ifError(result.error);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.ok(result.stderr.trim());
  assert.ok(!result.stderr.includes(f.dir) && !result.stderr.includes('private-input'));
});
