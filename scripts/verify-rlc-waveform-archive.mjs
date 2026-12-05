#!/usr/bin/env node
/** Verify the frozen RLC waveform evidence without invoking ngspice or rewriting files. */
import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual, TextDecoder } from 'node:util';
import { parseUniqueJson } from '../src/core/json-text.js';
import { readBounded } from './bounded-read.mjs';
import { parseRlcRaw } from './read-rlc-ngspice-raw.mjs';
import { verifySamples } from './verify-rlc-waveform.mjs';

const root = new URL('../docs/evidence/rlc-ngspice-waveform/', import.meta.url);
const fixtures = new URL('../tests/fixtures/', import.meta.url);
const experiments = new Map([
  ['tran', 5021],
  ['ac', 3],
]);
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const invalid = (reason) => {
  throw Object.assign(new Error(reason), { code: 'RLC_WAVEFORM_ARCHIVE_INVALID' });
};
const readArchive = (name, limit) => readBounded(new URL(name, root), limit, 'waveform archive');
const readFixture = (mode) =>
  readBounded(new URL(`rlc-waveform-${mode}.cir`, fixtures), 4096, 'fixed waveform deck');
const json = (bytes) => parseUniqueJson(utf8.decode(bytes));

export function verifyWaveformArchive(read = readArchive) {
  const manifest = json(read('manifest.json', 64 * 1024));
  if (
    manifest?.schema_version !== 'schematic-ngspice-waveform-evidence/1.0' ||
    manifest.scope !== 'isolated-local-bwrap-run-authorised-once-no-host-runner' ||
    !Array.isArray(manifest.runs) ||
    manifest.runs.length !== experiments.size
  )
    invalid('unexpected archive manifest');
  const entries = new Map();
  for (const entry of manifest.runs) {
    const mode = entry?.analysis;
    if (
      !experiments.has(mode) ||
      entries.has(mode) ||
      entry.exit_code !== 0 ||
      entry.sample_count !== experiments.get(mode)
    )
      invalid('unexpected or duplicate run');
    entries.set(mode, entry);
  }
  const runs = [];
  // The archive does not choose paths or modes; only this fixed roster is read.
  for (const [mode, count] of experiments) {
    const entry = entries.get(mode);
    const input = read(`${mode}/input.cir`, 4096);
    const raw = read(`${mode}/${mode}.raw`, 4 * 1024 * 1024);
    const samples = read(`${mode}/samples.json`, 4 * 1024 * 1024);
    const inputDigest = sha256(input);
    const rawDigest = sha256(raw);
    const samplesDigest = sha256(samples);
    if (
      !input.equals(readFixture(mode)) ||
      entry.input_bytes !== input.length ||
      entry.input_sha256 !== inputDigest
    )
      invalid(`${mode}: frozen deck mismatch`);
    if (
      entry.raw_bytes !== raw.length ||
      entry.raw_sha256 !== rawDigest ||
      entry.samples_sha256 !== samplesDigest
    )
      invalid(`${mode}: recorded byte mismatch`);
    const parsed = parseRlcRaw(raw);
    if (
      parsed.analysis !== mode ||
      parsed.rows.length !== count ||
      !isDeepStrictEqual(parsed, json(samples))
    )
      invalid(`${mode}: samples do not reproduce`);
    const checked = verifySamples(parsed);
    if (
      !checked.matches ||
      !isDeepStrictEqual(checked, entry.verify) ||
      !isDeepStrictEqual(checked, json(read(`${mode}/verify.json`, 16 * 1024)))
    )
      invalid(`${mode}: analytic verdict does not reproduce`);
    runs.push({
      analysis: mode,
      input_sha256: inputDigest,
      raw_sha256: rawDigest,
      samples_sha256: samplesDigest,
      sample_count: count,
    });
  }
  return {
    schema_version: 'rlc-waveform-archive-check/1.0',
    scope: 'supplied-archive-bytes-and-analytic-replay-only',
    matches: true,
    solver_executed: false,
    runs,
  };
}

function direct() {
  try {
    return (
      !!process.argv[1] && realpathSync(resolve(process.argv[1])) === fileURLToPath(import.meta.url)
    );
  } catch {
    return false;
  }
}

if (direct()) {
  try {
    if (process.argv.length !== 2) invalid('usage');
    process.stdout.write(`${JSON.stringify(verifyWaveformArchive(), null, 2)}\n`);
  } catch {
    process.stderr.write('RLC_WAVEFORM_ARCHIVE_INVALID\n');
    process.exitCode = 1;
  }
}
