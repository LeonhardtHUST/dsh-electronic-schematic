#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TextDecoder } from 'node:util';
import { parseUniqueJson } from '../src/core/json-text.js';
import { readBounded } from './bounded-read.mjs';

// One UTF-8 JSON object (no BOM): schema_version, analysis, axis_unit,
// voltage_unit, columns and rows. The required column names/order are below.
// Rows contain solver samples, not interpolated or analytically filled values.
// Fixed fixture only: 100 Ω series R, 10 mH || 100 nF shunt to ground.
// tran: 0 V through 10 µs, linear ramp to 10 V at 11 µs, then held;
// zero initial operating point. AC: driver DC 10 V, AC 1 V at zero phase.
// This only checks supplied samples; it cannot establish how they were obtained.
const FORMAT = {
  tran: { axis: 's', columns: ['time', 'v(vin)', 'v(vout)'] },
  ac: {
    axis: 'Hz',
    columns: ['frequency', 're(v(vin))', 'im(v(vin))', 're(v(vout))', 'im(v(vout))'],
  },
};
const KEYS = ['schema_version', 'analysis', 'axis_unit', 'voltage_unit', 'columns', 'rows'];
const MAX_BYTES = 4 * 1024 * 1024;
const MAX_ROWS = 100_000;
// Up to five numbers, their separators and brackets per row; allow for metadata.
const MAX_TOKENS = 12 * MAX_ROWS + 100;
const R = 100;
const L = 0.01;
const C = 1e-7;
const F0 = 1 / (2 * Math.PI * Math.sqrt(L * C));
const AC_TOL = 1e-3;
const FREQUENCY_TOL = 1e-3;
const TRAN_TOL = 0.02;
const ENDPOINT_TOL = 1e-9;
const MAX_GAP = 0.2e-6;
const TRAN_STOP = 500e-6;
const DELAY = 10e-6;
const RISE = 1e-6;
const poleSum = 1 / (R * C);
const poleDelta = Math.sqrt(poleSum ** 2 - 4 / (L * C));
const a = (poleSum - poleDelta) / 2;
const b = (poleSum + poleDelta) / 2;
const amplitude = (10 * poleSum) / (b - a);

function invalid() {
  throw Object.assign(new Error('Invalid RLC waveform samples.'), { code: 'RLC_WAVEFORM_INVALID' });
}

function validate(data) {
  if (
    data === null ||
    typeof data !== 'object' ||
    Array.isArray(data) ||
    Object.keys(data).length !== KEYS.length ||
    !KEYS.every((key) => Object.hasOwn(data, key)) ||
    data.schema_version !== 'rlc-waveform-samples/1.0' ||
    !['tran', 'ac'].includes(data.analysis) ||
    data.voltage_unit !== 'V'
  )
    invalid();
  const { axis, columns } = FORMAT[data.analysis];
  if (
    data.axis_unit !== axis ||
    !Array.isArray(data.columns) ||
    data.columns.length !== columns.length ||
    !columns.every((name, index) => data.columns[index] === name) ||
    !Array.isArray(data.rows) ||
    data.rows.length > MAX_ROWS
  )
    invalid();
  for (const row of data.rows) {
    if (!Array.isArray(row) || row.length !== columns.length) invalid();
    for (const value of row) if (!Number.isFinite(value)) invalid();
  }
}

// Integral of the causal response to a 10 V step, used to account for the
// finite ramp exactly without approximating it by an ideal delayed step.
function stepIntegral(t) {
  if (t <= 0) return 0;
  return amplitude * (-Math.expm1(-a * t) / a + Math.expm1(-b * t) / b);
}

function checkTran(rows) {
  if (
    rows.length < 2 ||
    rows[0][0] < 0 ||
    rows[0][0] > ENDPOINT_TOL ||
    Math.abs(rows.at(-1)[0] - TRAN_STOP) > ENDPOINT_TOL
  )
    return 'tran-time-coverage';
  for (let i = 1; i < rows.length; i++) {
    const gap = rows[i][0] - rows[i - 1][0];
    if (gap <= 0) return 'axis-not-increasing';
    if (gap > MAX_GAP + 1e-15) return 'tran-time-gap';
  }
  for (const [time, vin, vout] of rows) {
    const elapsed = time - DELAY;
    const expectedVin = 10 * Math.max(0, Math.min(1, elapsed / RISE));
    const expectedVout = (stepIntegral(elapsed) - stepIntegral(elapsed - RISE)) / RISE;
    if (Math.abs(vin - expectedVin) > TRAN_TOL) return 'tran-vin-mismatch';
    if (Math.abs(vout - expectedVout) > TRAN_TOL) return 'tran-vout-mismatch';
  }
  return null;
}

function checkAc(rows) {
  const factors = [0.5, 1, 1.5];
  if (rows.length !== factors.length) return 'ac-frequency-coverage';
  for (let i = 0; i < rows.length; i++) {
    const [frequency, vinReal, vinImag, voutReal, voutImag] = rows[i];
    if (i && frequency <= rows[i - 1][0]) return 'axis-not-increasing';
    if (Math.abs(frequency - factors[i] * F0) > FREQUENCY_TOL) return 'ac-frequency-coverage';
    if (Math.abs(vinReal - 1) > AC_TOL || Math.abs(vinImag) > AC_TOL) return 'ac-vin-mismatch';
    const omega = 2 * Math.PI * frequency;
    const x = R * (omega * C - 1 / (omega * L));
    const expectedReal = 1 / (1 + x * x);
    const expectedImag = -x * expectedReal;
    if (Math.abs(voutReal - expectedReal) > AC_TOL || Math.abs(voutImag - expectedImag) > AC_TOL)
      return 'ac-vout-mismatch';
  }
  return null;
}

export function verifySamples(data) {
  validate(data);
  const reason = data.analysis === 'tran' ? checkTran(data.rows) : checkAc(data.rows);
  return {
    schema_version: 'rlc-waveform-check/1.0',
    scope: 'supplied-waveform-samples-only',
    analysis: data.analysis,
    sample_count: data.rows.length,
    matches: reason === null,
    reason,
  };
}

export function main(args) {
  if (!Array.isArray(args) || args.length !== 1 || typeof args[0] !== 'string' || !args[0])
    invalid();
  let data;
  try {
    const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
    const json = utf8.decode(readBounded(args[0], MAX_BYTES, 'waveform samples'));
    if (json.startsWith('\uFEFF')) invalid();
    data = parseUniqueJson(json, MAX_TOKENS);
  } catch {
    invalid();
  }
  return verifySamples(data);
}

function direct() {
  try {
    return (
      !!process.argv[1] &&
      realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url))
    );
  } catch {
    return false;
  }
}

if (direct()) {
  try {
    const result = main(process.argv.slice(2));
    process.stdout.write(`${JSON.stringify(result)}\n`);
    process.exitCode = result.matches ? 0 : 2;
  } catch {
    process.stderr.write('verify-rlc-waveform: RLC_WAVEFORM_INVALID\n');
    process.exitCode = 1;
  }
}
