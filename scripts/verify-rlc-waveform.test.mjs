import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { verifySamples } from './verify-rlc-waveform.mjs';

// These are synthetic test vectors, not solver runs or acceptance evidence.
const common = { schema_version: 'rlc-waveform-samples/1.0', voltage_unit: 'V' };
const ac = () => ({
  ...common,
  analysis: 'ac',
  axis_unit: 'Hz',
  columns: ['frequency', 're(v(vin))', 'im(v(vin))', 're(v(vout))', 'im(v(vout))'],
  rows: [
    [2516.460605, 1, 0, 0.81632653, 0.38721767],
    [5032.92121, 1, 0, 1, 0],
    [7549.381816, 1, 0, 0.93506494, -0.24641125],
  ],
});
const tran = (density = 1) => ({
  ...common,
  analysis: 'tran',
  axis_unit: 's',
  columns: ['time', 'v(vin)', 'v(vout)'],
  rows: Array.from({ length: 5000 * density + 1 }, (_, sample) => {
    const i = sample / density;
    const elapsed = Math.min(10, Math.max(0, i - 100));
    const age = Math.max(0, i - 110) / 1e7;
    const length = elapsed / 1e7;
    const mean = (pole) => (Math.exp(-pole * age) * (1 - Math.exp(-pole * length))) / (pole * 1e-6);
    return [i / 1e7, elapsed, 12.90994449 * (mean(11270.16654) - mean(88729.83346))];
  }),
});

function reject(data, reason) {
  const result = verifySamples(data);
  assert.equal(result.matches, false);
  assert.equal(result.reason, reason);
}

function malformed(data) {
  assert.throws(() => verifySamples(data), { code: 'RLC_WAVEFORM_INVALID' });
}

test('fixed transient samples agree with the independent reference values', () => {
  const data = tran();
  for (const [i, expected] of [
    [90, 0],
    [200, 6.04034865],
    [400, 8.31590453],
    [1000, 4.70368893],
    [5000, 0.05188408],
  ]) {
    assert.ok(Math.abs(data.rows[i][2] - expected) < 1e-7);
  }
  assert.deepEqual(verifySamples(data), {
    schema_version: 'rlc-waveform-check/1.0',
    scope: 'supplied-waveform-samples-only',
    analysis: 'tran',
    sample_count: 5001,
    matches: true,
    reason: null,
  });
  // A nonuniform time axis is valid if all coverage and sample checks still pass.
  data.rows.splice(1000, 1);
  assert.equal(verifySamples(data).matches, true);
});

test('transient requires end-to-end coverage, monotonic time and no large gap', () => {
  let data = tran();
  data.rows.pop();
  reject(data, 'tran-time-coverage');
  data = tran();
  data.rows.splice(350, 2);
  reject(data, 'tran-time-gap');
  data = tran();
  data.rows[350][0] = data.rows[349][0];
  reject(data, 'axis-not-increasing');
  data = tran();
  for (const row of data.rows) row[0] *= 1e6; // µs mislabelled s
  reject(data, 'tran-time-coverage');
});

test('transient checks both observed signals and rejects wrong time registration', () => {
  let data = tran();
  data.rows[105][1] += 0.021;
  reject(data, 'tran-vin-mismatch');
  data = tran();
  data.rows[200][2] -= 0.021;
  reject(data, 'tran-vout-mismatch');
  data = tran();
  data.rows[105][0] += 0.05e-6;
  reject(data, 'tran-vin-mismatch');
});

test('AC checks complex values, source scale, required points and frequency units', () => {
  assert.equal(verifySamples(ac()).matches, true);
  let data = ac();
  for (const row of data.rows) row[4] *= -1;
  reject(data, 'ac-vout-mismatch');
  data = ac();
  data.rows[1][2] = 0.01;
  reject(data, 'ac-vin-mismatch');
  data = ac();
  data.rows.splice(1, 1);
  reject(data, 'ac-frequency-coverage');
  data = ac();
  data.rows[1][0] = data.rows[0][0];
  reject(data, 'axis-not-increasing');
  data = ac();
  for (const row of data.rows) row[0] *= 2 * Math.PI; // rad/s mislabelled Hz
  reject(data, 'ac-frequency-coverage');
  malformed({ ...ac(), axis_unit: 'kHz' });
  malformed({ ...ac(), voltage_unit: 'mV' });
});

test('missing columns, absent values and nonfinite samples cannot be filled', () => {
  let data = ac();
  data.columns.pop();
  malformed(data);
  data = ac();
  data.rows[0].pop();
  malformed(data);
  data = tran();
  delete data.rows[200][2];
  malformed(data);
  for (const bad of [null, NaN, Infinity, '0']) {
    data = ac();
    data.rows[1][4] = bad;
    malformed(data);
  }
});

test('CLI uses separate match, mismatch and invalid exits with no input echo', (t) => {
  const root = realpathSync(tmpdir());
  const dir = mkdtempSync(join(root, 'rlc-waveform-test-'));
  const input = join(dir, 'samples.json');
  t.after(async () => {
    const { unlink, rmdir } = await import('node:fs/promises');
    assert.equal(realpathSync(dir), dir);
    assert.equal(dirname(dir), root);
    assert.match(basename(dir), /^rlc-waveform-test-[A-Za-z0-9]+$/u);
    assert.equal(realpathSync(input), input);
    await unlink(input);
    await rmdir(dir);
  });
  const tool = fileURLToPath(new URL('./verify-rlc-waveform.mjs', import.meta.url));
  const invoke = (text) => {
    writeFileSync(input, text);
    const result = spawnSync(process.execPath, [tool, input], {
      encoding: 'utf8',
      timeout: 15_000,
    });
    assert.ifError(result.error);
    return result;
  };
  let child = invoke(JSON.stringify(ac()));
  assert.equal(child.status, 0);
  assert.equal(JSON.parse(child.stdout).matches, true);
  const data = ac();
  data.rows.pop();
  child = invoke(JSON.stringify(data));
  assert.equal(child.status, 2);
  assert.equal(JSON.parse(child.stdout).reason, 'ac-frequency-coverage');
  const full = JSON.stringify(ac());
  for (const text of [
    'not JSON',
    `\uFEFF${full}`,
    full.replace('0.38721767', '1e999'),
    `{"rows":[],${full.slice(1)}`,
    `{"axis_\\u0075nit":"kHz",${full.slice(1)}`,
  ]) {
    child = invoke(text);
    assert.equal(child.status, 1);
    assert.equal(child.stdout, '');
    assert.equal(child.stderr.trim(), 'verify-rlc-waveform: RLC_WAVEFORM_INVALID');
  }
  const dense = tran(19);
  // Keep this dense fixture inside the independent byte limit.
  dense.rows = dense.rows.map((row) => row.map((value) => Number(value.toPrecision(10))));
  const text = JSON.stringify(dense);
  assert.ok(Buffer.byteLength(text) < 4 * 1024 * 1024);
  child = invoke(text);
  assert.equal(child.status, 0, child.stderr);
  assert.equal(JSON.parse(child.stdout).sample_count, 95_001);
});
