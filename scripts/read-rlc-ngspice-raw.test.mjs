import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseRlcRaw } from './read-rlc-ngspice-raw.mjs';
import { verifySamples } from './verify-rlc-waveform.mjs';

// Synthetic parser fixtures, not ngspice runs or waveform acceptance evidence.
const tran = `Title: synthetic transient
Date: Sun Nov 29 12:00:00 2026
Plotname: Transient Analysis
Flags: real
No. Variables: 3
No. Points: 3
Variables:
\t0\ttime\ttime
\t1\tv(vin)\tvoltage
\t2\tv(vout)\tvoltage
Values:
0\t\t0.000000e+00
\t3.125000e-01
\t-2.500000e-01
1\t\t1.250000e-06
\t-6.250000e+00
\t4.125000e+00
2\t\t1.937500e-05
\t9.000000e+00
\t-1.500000e+00
`;

const ac = `Title: synthetic AC
Date: Sun Nov 29 12:00:00 2026
Plotname: AC Analysis
Flags: complex
No. Variables: 3
No. Points: 2
Variables:
\t0\tfrequency\tfrequency
\t1\tv(vout)\tvoltage
\t2\tv(vin)\tvoltage
Values:
0\t\t2.500000e+03,+0.000000e+00
\t-2.500000e-01,7.500000e-01
\t1.250000e+00,-5.000000e-01
1\t\t7.750000e+03,-0.000000e+00
\t9.375000e-01,-1.250000e-01
\t-1.500000e+00,2.500000e-01
`;

const common = { schema_version: 'rlc-waveform-samples/1.0', voltage_unit: 'V' };
const tranSamples = {
  ...common,
  analysis: 'tran',
  axis_unit: 's',
  columns: ['time', 'v(vin)', 'v(vout)'],
  rows: [
    [0, 0.3125, -0.25],
    [1.25e-6, -6.25, 4.125],
    [1.9375e-5, 9, -1.5],
  ],
};
const acSamples = {
  ...common,
  analysis: 'ac',
  axis_unit: 'Hz',
  columns: ['frequency', 're(v(vin))', 'im(v(vin))', 're(v(vout))', 'im(v(vout))'],
  rows: [
    [2500, 1.25, -0.5, -0.25, 0.75],
    [7750, -1.5, 0.25, 0.9375, -0.125],
  ],
};

const encode = (text) => new TextEncoder().encode(text);
const parse = (text) => parseRlcRaw(encode(text));

function rejectsChanges(source, cases) {
  for (const [description, before, after] of cases) {
    const changed = source.replace(before, after);
    assert.notEqual(changed, source, `fixture mutation did not apply: ${description}`);
    assert.throws(() => parse(changed), description);
  }
}

test('transient preserves the supplied irregular grid and voltages exactly', () => {
  assert.deepEqual(parse(tran), tranSamples);
});

test('AC preserves complex signals, normalizes the signal order, and accepts ±0 axis imaginary parts', () => {
  assert.deepEqual(parse(ac), acSamples);
});

test('accepts CRLF and blank separators between samples', () => {
  const withSeparators = tran.replace(/\n(?=[12]\t\t)/g, '\n\n').replaceAll('\n', '\r\n');
  assert.deepEqual(parse(withSeparators), tranSamples);
});

test('parsed AC sample JSON can be passed directly to the waveform verifier', () => {
  const [headers] = ac.split('Values:\n');
  const synthetic = `${headers.replace('No. Points: 2', 'No. Points: 3')}Values:
0 2516.460605,0
  0.81632653,0.38721767
  1,0
1 5032.92121,0
  1,0
  1,0
2 7549.381816,0
  0.93506494,-0.24641125
  1,0
`;
  assert.deepEqual(verifySamples(parse(synthetic)), {
    schema_version: 'rlc-waveform-check/1.0',
    scope: 'supplied-waveform-samples-only',
    analysis: 'ac',
    sample_count: 3,
    matches: true,
    reason: null,
  });
  // A structurally valid plot can still be numerically wrong. The converter
  // must not repair a phase sign to match the expected waveform.
  const wrongPhase = synthetic.replace('0.81632653,0.38721767', '0.81632653,-0.38721767');
  assert.equal(verifySamples(parse(wrongPhase)).reason, 'ac-vout-mismatch');
});

test('rejects unsupported plot names, inconsistent flags, and broken structural headers', () => {
  rejectsChanges(tran, [
    ['unknown plot name', 'Transient Analysis', 'DC transfer characteristic'],
    ['transient marked complex', 'Flags: real', 'Flags: complex'],
    ['mismatched axis name', '0\ttime\ttime', '0\tfrequency\ttime'],
    ['mismatched axis type', '0\ttime\ttime', '0\ttime\tvoltage'],
    ['incorrect signal type', 'v(vin)\tvoltage', 'v(vin)\tcurrent'],
    ['unknown header', 'Flags: real', 'Flag: real'],
    ['missing count', 'No. Points: 3\n', ''],
    ['duplicate count', 'No. Points: 3\n', 'No. Points: 3\nNo. Points: 3\n'],
    ['non-integer count', 'No. Points: 3', 'No. Points: 3.5'],
    ['binary payload marker', 'Values:', 'Binary:'],
    ['unsupported dimensions', 'Variables:', 'Dimensions: 3\nVariables:'],
    ['unpadded plot', 'Flags: real', 'Flags: real unpadded'],
    ['unsupported command header', 'Variables:', 'Command: synthetic command\nVariables:'],
    ['unsupported option header', 'Variables:', 'Option: synthetic option\nVariables:'],
    [
      'axis not at index zero',
      '0\ttime\ttime\n\t1\tv(vin)\tvoltage',
      '0\tv(vin)\tvoltage\n\t1\ttime\ttime',
    ],
  ]);
  rejectsChanges(ac, [
    ['AC marked real', 'Flags: complex', 'Flags: real'],
    ['AC with extra flag', 'Flags: complex', 'Flags: complex real'],
    ['AC mislabeled as time', '0\tfrequency\tfrequency', '0\ttime\ttime'],
  ]);
});

test('rejects extra, missing, duplicate and noncontiguously indexed variables', () => {
  rejectsChanges(tran, [
    ['variable index gap', '2\tv(vout)', '3\tv(vout)'],
    ['duplicate variable index', '2\tv(vout)', '1\tv(vout)'],
    ['duplicate signal', '2\tv(vout)', '2\tv(vin)'],
    ['unrecognized signal', '2\tv(vout)', '2\tv(other)'],
    ['missing variable declaration', '\t2\tv(vout)\tvoltage\n', ''],
    ['undeclared extra variable', 'Values:', '\t3\tv(extra)\tvoltage\nValues:'],
  ]);
  assert.throws(
    () =>
      parse(`Title: extra signal
Date: Sun Nov 29 12:00:00 2026
Plotname: Transient Analysis
Flags: real
No. Variables: 4
No. Points: 1
Variables:
0 time time
1 v(vin) voltage
2 v(vout) voltage
3 v(extra) voltage
Values:
0 0
  1
  2
  3
`),
    'cannot ignore a fully declared and sampled extra signal',
  );
});

test('rejects out-of-sequence samples, truncation, additional data and multiple plots', () => {
  rejectsChanges(tran, [
    ['sample indices must start at zero', '0\t\t0.000000e+00', '1\t\t0.000000e+00'],
    ['sample index gap', '1\t\t1.250000e-06', '3\t\t1.250000e-06'],
    ['duplicate sample index', '2\t\t1.937500e-05', '1\t\t1.937500e-05'],
    ['truncated final sample', '\t-1.500000e+00\n', ''],
    ['truncated sample sequence', 'No. Points: 3', 'No. Points: 4'],
    ['extra sample', 'No. Points: 3', 'No. Points: 2'],
    ['extra scalar', '\t-1.500000e+00\n', '\t-1.500000e+00\n\t0\n'],
  ]);
  assert.throws(() => parse(`${tran}${ac}`), 'two complete plots are not one plot');
  assert.throws(() => parse(`${tran}not raw data\n`), 'a complete plot cannot hide trailing junk');
});

test('rejects invalid UTF-8, BOM, host controls, and an incomplete final line', () => {
  assert.throws(() => parse(`\uFEFF${tran}`));
  assert.throws(() => parse(tran.replace('synthetic', 'synthetic\u0000')));
  assert.throws(() => parse(tran.slice(0, -1)));
  const bytes = encode(tran);
  bytes[7] = 0xff; // Invalid byte in metadata, not numeric data.
  assert.throws(() => parseRlcRaw(bytes));
});

test('bounds physical bytes, metadata lines and declared sample counts', () => {
  assert.throws(() => parse(`${tran}${' '.repeat(4 * 1024 * 1024)}\n`));
  assert.throws(() => parse(tran.replace('synthetic transient', 'A'.repeat(1025))));
  assert.throws(() => parse(tran.replace('No. Points: 3', 'No. Points: 20001')));
});

test('rejects nonfinite, malformed, and incorrectly sized values', () => {
  rejectsChanges(tran, [
    ['overflow', '3.125000e-01', '1e999'],
    ['NaN', '3.125000e-01', 'NaN'],
    ['Infinity', '3.125000e-01', '-Infinity'],
    ['trailing numeric junk', '3.125000e-01', '3.125000e-01oops'],
    ['nondecimal literal', '3.125000e-01', '0x20'],
    ['complex value in a real plot', '3.125000e-01', '3.125000e-01,0'],
  ]);
  rejectsChanges(ac, [
    ['nonzero imaginary axis', '+0.000000e+00', '-1e-100'],
    ['nonzero imaginary axis that would round to zero', '+0.000000e+00', '1e-999'],
    ['scalar axis in a complex plot', '2.500000e+03,+0.000000e+00', '2.500000e+03'],
    ['missing signal imaginary part', '-2.500000e-01,7.500000e-01', '-2.500000e-01,'],
    ['third complex component', '-2.500000e-01,7.500000e-01', '-2.500000e-01,7.500000e-01,0'],
    ['overflow in an imaginary signal component', '7.500000e-01', '-1e999'],
  ]);
});

test('CLI emits only JSON on success and only a redacted diagnostic on failure', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'rlc-raw-test-'));
  const input = join(dir, 'path-must-not-leak.raw');
  const script = fileURLToPath(new URL('./read-rlc-ngspice-raw.mjs', import.meta.url));
  const invoke = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
  writeFileSync(input, ac);
  t.after(() => {
    unlinkSync(input);
    rmdirSync(dir);
  });
  const success = invoke(input);
  assert.ifError(success.error);
  assert.equal(success.status, 0);
  assert.equal(success.stderr, '');
  assert.deepEqual(JSON.parse(success.stdout), acSamples);

  writeFileSync(input, `${ac}body-must-not-leak\n`);
  for (const args of [[input], [join(dir, 'missing-input.raw')], []]) {
    const failure = invoke(...args);
    assert.ifError(failure.error);
    assert.equal(failure.status, 1);
    assert.equal(failure.stdout, '');
    assert.match(failure.stderr, /^INVALID_RAW\r?\n?$/);
  }
});
