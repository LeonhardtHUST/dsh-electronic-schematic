#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TextDecoder } from 'node:util';
import { readBounded } from './bounded-read.mjs';

const MAX_BYTES = 4 * 1024 * 1024;
// At most 20,000 rows of up to five JSON doubles also fit the verifier's JSON bound.
const MAX_POINTS = 20_000;
const NUMBER = /^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/;
const AXES = {
  tran: {
    name: 'time',
    unit: 's',
    flags: 'real',
    columns: ['time', 'v(vin)', 'v(vout)'],
  },
  ac: {
    name: 'frequency',
    unit: 'Hz',
    flags: 'complex',
    columns: ['frequency', 're(v(vin))', 'im(v(vin))', 're(v(vout))', 'im(v(vout))'],
  },
};

function invalid() {
  throw Object.assign(new Error('Invalid fixed RLC rawfile.'), { code: 'INVALID_RAW' });
}

function scalar(token) {
  if (token.length > 64 || !NUMBER.test(token)) invalid();
  const value = Number(token);
  if (!Number.isFinite(value)) invalid();
  // Do not silently interpret an underflowed but nonzero decimal as a solver zero.
  if (value === 0 && /[1-9]/.test(token.split(/[eE]/, 1)[0])) invalid();
  return value;
}

function measured(line, complex) {
  const tokens = line.split(',').map((token) => token.replace(/^[ \t]+|[ \t]+$/g, ''));
  if (tokens.length !== (complex ? 2 : 1)) invalid();
  return tokens.map(scalar);
}

function decode(bytes) {
  if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length > MAX_BYTES) invalid();
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    invalid();
  }
  if (text.startsWith('\uFEFF') || !text.endsWith('\n')) invalid();
  const normalized = text.replaceAll('\r\n', '\n');
  // Only tabs and newlines are structural controls; no embedded NUL, bare CR or DEL.
  for (let index = 0; index < normalized.length; index++) {
    const code = normalized.charCodeAt(index);
    if (
      (code < 32 && code !== 9 && code !== 10) ||
      (code >= 127 && code <= 159) ||
      code === 0x2028 ||
      code === 0x2029
    )
      invalid();
  }
  return normalized.split('\n');
}

/** Read the narrow, one-plot ASCII Values subset used by the fixed RLC evidence plan. */
export function parseRlcRaw(bytes) {
  const lines = decode(bytes);
  let cursor = 0;
  function next() {
    if (cursor >= lines.length) invalid();
    const line = lines[cursor++];
    if (line.length > 1024) invalid();
    return line.replace(/^[ \t]+|[ \t]+$/g, '');
  }
  function expect(key) {
    if (next() !== key) invalid();
  }
  function metadata(key) {
    const line = next();
    if (!line.startsWith(`${key}:`)) invalid();
    return line.slice(key.length + 1).replace(/^[ \t]+/, '');
  }
  metadata('Title');
  metadata('Date');
  const plot = metadata('Plotname');
  const analysis =
    plot === 'Transient Analysis' ? 'tran' : plot === 'AC Analysis' ? 'ac' : invalid();
  const axis = AXES[analysis];
  if (metadata('Flags') !== axis.flags || metadata('No. Variables') !== '3') invalid();
  const countField = metadata('No. Points');
  const count = Number(countField);
  if (!/^[1-9][0-9]{0,4}$/.test(countField) || count > MAX_POINTS) invalid();

  // Reject binary, multiple plots, variable options, and Command/Option headers rather than interpreting them.
  expect('Variables:');
  const names = [];
  for (let index = 0; index < 3; index++) {
    const [position, vector, type, ...extra] = next().split(/[ \t]+/);
    const signal = vector?.toLowerCase();
    if (position !== String(index) || extra.length) invalid();
    if (index === 0) {
      if (signal !== axis.name || type !== axis.name) invalid();
    } else if (
      type !== 'voltage' ||
      !['v(vin)', 'v(vout)'].includes(signal) ||
      names.includes(signal)
    ) {
      invalid();
    }
    names.push(signal);
  }
  expect('Values:');
  const complex = analysis === 'ac';
  const vin = names.indexOf('v(vin)');
  const vout = names.indexOf('v(vout)');
  const rows = [];
  for (let index = 0; index < count; index++) {
    let line = next();
    while (line === '') line = next();
    const match = /^(0|[1-9][0-9]*)[ \t]+(.+)$/.exec(line);
    if (!match || match[1] !== String(index)) invalid();
    const values = [
      measured(match[2], complex),
      measured(next(), complex),
      measured(next(), complex),
    ];
    if (complex && values[0][1] !== 0) invalid();
    rows.push([values[0][0], ...values[vin], ...values[vout]]);
  }
  while (cursor < lines.length) if (next() !== '') invalid();
  return {
    schema_version: 'rlc-waveform-samples/1.0',
    analysis,
    axis_unit: axis.unit,
    voltage_unit: 'V',
    columns: [...axis.columns],
    rows,
  };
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
    const args = process.argv.slice(2);
    if (args.length !== 1 || !args[0]) invalid();
    const data = parseRlcRaw(readBounded(args[0], MAX_BYTES, 'rawfile'));
    process.stdout.write(`${JSON.stringify(data)}\n`);
  } catch {
    process.stderr.write('INVALID_RAW\n');
    process.exitCode = 1;
  }
}
