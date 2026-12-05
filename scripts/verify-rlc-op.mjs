#!/usr/bin/env node
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TextDecoder } from 'node:util';
import { parseUniqueJson } from '../src/core/json-text.js';
import { canonicalJson } from '../src/core/simulation-runner.js';
import { readBounded } from './bounded-read.mjs';

// Independent fixed expectation, not generated from the IR or the exporter.
const GOLDEN = Buffer.from(
  [
    '* dsh-schematic generated from verified IR; models limited to R/C/L/V/I',
    'V1 VIN 0 DC 10',
    'R1 VIN VOUT 100',
    'L1 VOUT 0 10m',
    'C1 VOUT 0 100n',
    '.end',
    '',
  ].join('\n'),
  'utf8',
);
const REQUIRED = [
  'simulation_version',
  'status',
  'source_execution',
  'analysis',
  'version',
  'netlist_sha256',
  'waveform_sha256',
  'signals',
];
const ALLOWED = [...REQUIRED, 'job', 'topology_fingerprint'];
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const hash = (value) =>
  typeof value === 'string' && value.length === 64 && /^[a-f0-9]{64}$/.test(value);
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const fail = () => {
  throw Object.assign(new Error('Invalid RLC operating point input.'), { code: 'RLC_OP_INVALID' });
};

function validate(data) {
  if (
    !record(data) ||
    !REQUIRED.every((key) => Object.hasOwn(data, key)) ||
    Object.keys(data).some((key) => !ALLOWED.includes(key)) ||
    data.simulation_version !== 'dsh-schematic-simulation/1.0' ||
    data.status !== 'completed' ||
    data.source_execution !== 'executed' ||
    data.analysis !== 'op' ||
    typeof data.version !== 'string' ||
    !data.version.length ||
    data.version !== data.version.trim() ||
    data.version.length > 128 ||
    [...data.version].some(
      (char) => char.charCodeAt(0) < 32 || (char.charCodeAt(0) >= 127 && char.charCodeAt(0) <= 159),
    ) ||
    !hash(data.netlist_sha256) ||
    !hash(data.waveform_sha256) ||
    !Array.isArray(data.signals) ||
    data.signals.length < 1 ||
    data.signals.length > 256
  )
    fail();
  const names = new Set();
  for (const signal of data.signals) {
    if (
      !record(signal) ||
      Object.keys(signal).length !== 2 ||
      !Object.hasOwn(signal, 'name') ||
      !Object.hasOwn(signal, 'values') ||
      typeof signal.name !== 'string' ||
      signal.name.length > 128 ||
      !/^[vi]\([A-Za-z0-9_.$:+-]+\)$/i.test(signal.name) ||
      /[\r\n]/.test(signal.name) ||
      !Array.isArray(signal.values) ||
      signal.values.length !== 1 ||
      typeof signal.values[0] !== 'number' ||
      !Number.isFinite(signal.values[0])
    )
      fail();
    const name = signal.name.toLowerCase();
    if (names.has(name)) fail();
    names.add(name);
  }
}

/** Checks supplied data only; no simulator, Host, or runner is contacted. */
export function main(args) {
  if (
    !Array.isArray(args) ||
    args.length !== 2 ||
    args.some((arg) => typeof arg !== 'string' || !arg.length)
  )
    fail();
  let netlist, data;
  try {
    const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
    netlist = readBounded(args[0], 64 * 1024, 'netlist');
    utf8.decode(netlist);
    const json = utf8.decode(readBounded(args[1], 1024 * 1024, 'receipt'));
    if (json.startsWith('\uFEFF')) fail();
    data = parseUniqueJson(json);
    validate(data);
  } catch {
    fail();
  }
  const report = (reason) => ({
    schema_version: 'rlc-op-check/1.0',
    scope: 'supplied-op-receipt-only',
    matches: reason === null,
    reason,
  });
  if (digest(netlist) !== data.netlist_sha256) return report('netlist-digest-mismatch');
  // Preserve the supplied signal order and case for the digest; normalize only lookup.
  if (digest(canonicalJson({ analysis: 'op', signals: data.signals })) !== data.waveform_sha256)
    return report('waveform-digest-mismatch');
  if (!netlist.equals(GOLDEN)) return report('netlist-not-golden');
  const values = new Map(data.signals.map(({ name, values }) => [name.toLowerCase(), values[0]]));
  const expected = [
    ['v(vin)', 10, 1e-6],
    ['v(vout)', 0, 1e-6],
    ['i(v1)', -0.1, 1e-8],
    ['i(l1)', 0.1, 1e-8],
  ];
  if (expected.some(([name]) => !values.has(name))) return report('missing-signal');
  if (expected.some(([name, value, tolerance]) => Math.abs(values.get(name) - value) > tolerance))
    return report('op-value-mismatch');
  return report(null);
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
    process.stderr.write('verify-rlc-op: RLC_OP_INVALID\n');
    process.exitCode = 1;
  }
}
