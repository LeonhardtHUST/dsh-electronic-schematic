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

import { prepareSimulation } from '../src/core/simulation.js';
import { executeSimulation } from '../src/core/simulation-runner.js';

const script = fileURLToPath(new URL('./verify-rlc-op.mjs', import.meta.url));
const prefix = 'dsh-rlc-op-test-';
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const ir = JSON.parse(
  readFileSync(new URL('../tests/fixtures/rlc-series-parallel.ir.json', import.meta.url), 'utf8'),
);
const netlist = prepareSimulation(ir, { analysis: 'op' }).netlist;

// Independently specified canonical object key order, preserving signal order and spelling.
const waveformHash = (signals) =>
  digest(
    JSON.stringify({
      analysis: 'op',
      signals: signals.map(({ name, values }) => ({ name, values })),
    }),
  );
const expectedSignals = () => [
  { name: 'v(vin)', values: [10] },
  { name: 'v(vout)', values: [0] },
  { name: 'i(v1)', values: [-0.1] },
  { name: 'i(l1)', values: [0.1] },
];

function fixture(t) {
  const root = realpathSync(tmpdir());
  const dir = realpathSync(mkdtempSync(join(root, prefix)));
  t.after(() => {
    assert.equal(dirname(dir), root);
    assert.ok(basename(dir).startsWith(prefix));
    rmSync(dir, { recursive: true });
  });
  const paths = [join(dir, 'RLC schematic.cir'), join(dir, 'simulation data.json')];
  const signals = expectedSignals();
  const receipt = {
    simulation_version: 'dsh-schematic-simulation/1.0',
    analysis: 'op',
    status: 'completed',
    source_execution: 'executed',
    version: 'mock ngspice version',
    netlist_sha256: digest(netlist),
    waveform_sha256: waveformHash(signals),
    signals,
    job: { id: 'private-rlc-job' },
    topology_fingerprint: 'f'.repeat(64),
  };
  writeFileSync(paths[0], netlist, { flag: 'wx' });
  return { dir, paths, receipt };
}

function run(f, data = f.receipt, args = f.paths) {
  writeFileSync(f.paths[1], Buffer.isBuffer(data) ? data : JSON.stringify(data));
  const before = f.paths.map((path) => readFileSync(path));
  const result = spawnSync(process.execPath, [script, ...args], {
    encoding: 'utf8',
    timeout: 15000,
    cwd: f.dir,
  });
  assert.ifError(result.error);
  for (const privateText of [f.dir, 'private-rlc-job', 'mock ngspice version']) {
    assert.ok(!result.stdout.includes(privateText));
    assert.ok(!result.stderr.includes(privateText));
  }
  assert.deepEqual(
    f.paths.map((path) => readFileSync(path)),
    before,
  );
  assert.equal(readdirSync(f.dir).length, 2);
  return result;
}

function check(result, reason = null) {
  assert.equal(result.status, reason === null ? 0 : 2, result.stderr);
  assert.equal(result.stderr, '');
  assert.deepEqual(JSON.parse(result.stdout), {
    schema_version: 'rlc-op-check/1.0',
    scope: 'supplied-op-receipt-only',
    matches: reason === null,
    reason,
  });
}

function invalid(result) {
  assert.equal(result.status, 1, result.stderr);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /RLC_OP_INVALID/);
}

test('matches the fixed primitive RLC netlist and four hand-entered ideal DC values', (t) => {
  check(run(fixture(t)));
});

for (const reversedSourceCurrent of [false, true]) {
  test(`prepared RLC op → in-memory mock receipt → CLI ${reversedSourceCurrent ? 'rejects reversed source current despite executor-generated hashes' : 'accepts four hand-entered ideal values'}`, async (t) => {
    const f = fixture(t);
    const prepared = prepareSimulation(ir, { analysis: 'op' });
    const fixedNetlist = [
      '* dsh-schematic generated from verified IR; models limited to R/C/L/V/I',
      'V1 VIN 0 DC 10',
      'R1 VIN VOUT 100',
      'L1 VOUT 0 10m',
      'C1 VOUT 0 100n',
      '.end',
      '',
    ].join('\n');
    assert.equal(prepared.netlist, fixedNetlist);
    const before = structuredClone(prepared);
    const signals = [
      { name: 'v(vin)', values: [10] },
      { name: 'v(vout)', values: [0] },
      { name: 'i(v1)', values: [reversedSourceCurrent ? 0.1 : -0.1] },
      { name: 'i(l1)', values: [0.1] },
    ];
    let calls = 0;
    // This injected runner returns literal numbers only: no Host, solver, or external process.
    const receipt = await executeSimulation(prepared, {
      runner: async (request) => {
        calls++;
        assert.equal(request.netlist, fixedNetlist);
        assert.deepEqual(request.analysis, { analysis: 'op' });
        assert.equal(request.netlist_sha256, digest(fixedNetlist));
        assert.equal(request.netlist_sha256, prepared.reproducibility.netlist_sha256);
        assert.ok(Object.isFrozen(request));
        return { status: 'completed', version: 'in-memory mock only', signals };
      },
    });
    assert.equal(calls, 1);
    assert.deepEqual(prepared, before);
    assert.equal(receipt.netlist_sha256, digest(fixedNetlist));
    assert.equal(receipt.waveform_sha256, waveformHash(signals));
    assert.deepEqual(receipt.signals, signals);
    assert.equal(receipt.analysis, 'op');
    assert.equal(receipt.source_execution, 'executed');
    assert.equal(readFileSync(f.paths[0], 'utf8'), prepared.netlist);
    check(run(f, receipt), reversedSourceCurrent ? 'op-value-mismatch' : null);
  });
}

test('case-insensitive lookups preserve original spelling and order in the waveform digest', (t) => {
  const f = fixture(t);
  const signals = f.receipt.signals
    .reverse()
    .map(({ name, values }) => ({ name: name.toUpperCase(), values }));
  signals.push({ name: 'v(extra_node)', values: [2] });
  f.receipt.signals = signals;
  f.receipt.waveform_sha256 = waveformHash(signals);
  check(run(f));
});

test('small absolute solver deviations within voltage and current tolerances match', (t) => {
  const f = fixture(t);
  f.receipt.signals[0].values = [10 + 5e-7];
  f.receipt.signals[1].values = [-5e-7];
  f.receipt.signals[2].values = [-0.1 + 5e-9];
  f.receipt.signals[3].values = [0.1 - 5e-9];
  f.receipt.waveform_sha256 = waveformHash(f.receipt.signals);
  check(run(f));
});

for (const [name, reason, change] of [
  [
    'netlist digest',
    'netlist-digest-mismatch',
    (f) => {
      f.receipt.netlist_sha256 = '0'.repeat(64);
    },
  ],
  [
    'reordered waveform with old digest',
    'waveform-digest-mismatch',
    (f) => {
      f.receipt.signals.reverse();
    },
  ],
  [
    'non-golden netlist and matching digest',
    'netlist-not-golden',
    (f) => {
      const altered = netlist.replace('DC 10', 'DC 11');
      writeFileSync(f.paths[0], altered);
      f.receipt.netlist_sha256 = digest(altered);
    },
  ],
  [
    'changed newline bytes and matching digest',
    'netlist-not-golden',
    (f) => {
      const altered = netlist.replaceAll('\n', '\r\n');
      writeFileSync(f.paths[0], altered);
      f.receipt.netlist_sha256 = digest(altered);
    },
  ],
  [
    'missing inductor current',
    'missing-signal',
    (f) => {
      f.receipt.signals.pop();
      f.receipt.waveform_sha256 = waveformHash(f.receipt.signals);
    },
  ],
  [
    'reversed source current despite matching digest',
    'op-value-mismatch',
    (f) => {
      f.receipt.signals[2].values = [0.1];
      f.receipt.waveform_sha256 = waveformHash(f.receipt.signals);
    },
  ],
  [
    'voltage outside tolerance',
    'op-value-mismatch',
    (f) => {
      f.receipt.signals[1].values = [2e-6];
      f.receipt.waveform_sha256 = waveformHash(f.receipt.signals);
    },
  ],
  [
    'current outside tolerance',
    'op-value-mismatch',
    (f) => {
      f.receipt.signals[3].values = [0.10000002];
      f.receipt.waveform_sha256 = waveformHash(f.receipt.signals);
    },
  ],
]) {
  test(`detects ${name}`, (t) => {
    const f = fixture(t);
    change(f);
    check(run(f), reason);
  });
}

for (const [name, change] of [
  [
    'unexecuted',
    (r) => {
      r.source_execution = 'not-executed';
    },
  ],
  [
    'transient',
    (r) => {
      r.analysis = 'tran';
    },
  ],
  [
    'time grid',
    (r) => {
      r.time = [0];
    },
  ],
  [
    'controls',
    (r) => {
      r.command = 'private-rlc-job';
    },
  ],
  [
    'version with controls',
    (r) => {
      r.version = 'mock\nrenderer';
    },
  ],
  [
    'bad digest',
    (r) => {
      r.waveform_sha256 = 'A'.repeat(64);
    },
  ],
  [
    'series instead of scalar',
    (r) => {
      r.signals[0].values.push(1);
    },
  ],
  [
    'non-numeric sample',
    (r) => {
      r.signals[0].values[0] = '10';
    },
  ],
  [
    'duplicate signal ignoring case',
    (r) => {
      r.signals.push({ name: 'V(VIN)', values: [10] });
    },
  ],
  [
    'invalid signal name',
    (r) => {
      r.signals[0].name = 'private-rlc-job';
    },
  ],
]) {
  test(`rejects invalid receipt: ${name}`, (t) => {
    const f = fixture(t);
    change(f.receipt);
    invalid(run(f));
  });
}

test('rejects duplicate execution and scalar fields even when the last value matches its digest', (t) => {
  const f = fixture(t);
  const json = JSON.stringify(f.receipt);
  for (const [key, replacement] of [
    [
      '"source_execution":"executed"',
      '"source_execution":"not-executed","source_execution":"executed"',
    ],
    ['"values":[10]', '"values":[-10],"\\u0076alues":[10]'],
  ]) {
    assert.ok(json.includes(key));
    invalid(run(f, Buffer.from(json.replace(key, replacement))));
  }
});

test('rejects wrapped receipt, BOM, invalid UTF-8, missing files and extra arguments', (t) => {
  const f = fixture(t);
  invalid(run(f, { ok: true, data: f.receipt }));
  invalid(run(f, Buffer.from('\uFEFF' + JSON.stringify(f.receipt))));
  invalid(run(f, Buffer.from([0xff])));
  invalid(run(f, f.receipt, [join(f.dir, 'missing'), f.paths[1]]));
  invalid(run(f, f.receipt, [...f.paths, 'private-rlc-job']));
});
