import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { exportSpice } from '../src/core/spice.js';
import { parseRlcRaw } from './read-rlc-ngspice-raw.mjs';
import { verifyWaveformArchive } from './verify-rlc-waveform-archive.mjs';

const fixture = (name) => readFileSync(new URL(`../tests/fixtures/${name}`, import.meta.url));
const ir = JSON.parse(fixture('rlc-series-parallel.ir.json'));
const linesFromIR = exportSpice(ir).trimEnd().split('\n');
const experiments = [
  {
    mode: 'tran',
    hash: 'b69c71d6150b515a4f5e2efeb63f13af17989a7963173a9fff88048aedc847a5',
    source: 'PWL(0 0 10u 0 11u 10 500u 10)',
    analysis: 'tran 0.1u 500u 0 0.1u',
  },
  {
    mode: 'ac',
    hash: '54fb643d1d090482dd6f08edfd435ba1cdadbb41b3f98c382475388aeef2893b',
    source: 'DC 10 AC 1 0',
    analysis: 'ac lin 3 2516.460605 7549.381816',
  },
];

const archive = (path) =>
  readFileSync(new URL(`../docs/evidence/rlc-ngspice-waveform/${path}`, import.meta.url));
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');

test('fixed waveform archive reproduces both sample sets and verdicts without running the solver', () => {
  const result = verifyWaveformArchive();
  assert.equal(result.matches, true);
  assert.equal(result.solver_executed, false);
  assert.equal(result.scope, 'supplied-archive-bytes-and-analytic-replay-only');
  assert.deepEqual(
    result.runs.map(({ analysis, input_sha256, sample_count }) => [
      analysis,
      input_sha256,
      sample_count,
    ]),
    experiments.map(({ mode, hash }) => [mode, hash, mode === 'tran' ? 5021 : 3]),
  );
});

const encode = (object) => Buffer.from(JSON.stringify(object), 'utf8');
const override = (entries) => (name) => entries.get(name) ?? archive(name);
const reject = (entries, message) =>
  assert.throws(() => verifyWaveformArchive(override(entries)), {
    code: 'RLC_WAVEFORM_ARCHIVE_INVALID',
    message,
  });

test('archive replay rejects contradictory recorded exits and duplicate modes', () => {
  const manifest = JSON.parse(archive('manifest.json'));
  manifest.runs[0].exit_code = 1;
  reject(new Map([['manifest.json', encode(manifest)]]), 'unexpected or duplicate run');
  manifest.runs[0].exit_code = 0;
  manifest.runs[1] = manifest.runs[0];
  reject(new Map([['manifest.json', encode(manifest)]]), 'unexpected or duplicate run');
});

test('updated archive hashes cannot replace the frozen deck or the raw-derived samples', () => {
  const manifest = JSON.parse(archive('manifest.json'));
  const entry = manifest.runs.find(({ analysis }) => analysis === 'ac');
  const editedDeck = Buffer.concat([archive('ac/input.cir'), Buffer.from('\n')]);
  Object.assign(entry, { input_bytes: editedDeck.length, input_sha256: digest(editedDeck) });
  reject(
    new Map([
      ['manifest.json', encode(manifest)],
      ['ac/input.cir', editedDeck],
    ]),
    'ac: frozen deck mismatch',
  );
  const original = archive('ac/input.cir');
  Object.assign(entry, { input_bytes: original.length, input_sha256: digest(original) });
  const editedSamples = parseRlcRaw(archive('ac/ac.raw'));
  editedSamples.rows[0][1] += 0.0001; // still within the numerical tolerance, but not derived from raw
  const sampleBytes = encode(editedSamples);
  entry.samples_sha256 = digest(sampleBytes);
  reject(
    new Map([
      ['manifest.json', encode(manifest)],
      ['ac/samples.json', sampleBytes],
    ]),
    'ac: samples do not reproduce',
  );
});

test('consistent raw and sample edits still have to pass the analytical check', () => {
  const manifest = JSON.parse(archive('manifest.json'));
  const entry = manifest.runs.find(({ analysis }) => analysis === 'ac');
  const raw = Buffer.from(
    archive('ac/ac.raw')
      .toString('utf8')
      .replace('1.000000000000000e+00,', '2.000000000000000e+00,'),
  );
  const parsed = parseRlcRaw(raw);
  assert.equal(parsed.rows[0][1], 2);
  const samples = encode(parsed);
  Object.assign(entry, {
    raw_bytes: raw.length,
    raw_sha256: digest(raw),
    samples_sha256: digest(samples),
  });
  reject(
    new Map([
      ['manifest.json', encode(manifest)],
      ['ac/ac.raw', raw],
      ['ac/samples.json', samples],
    ]),
    'ac: analytic verdict does not reproduce',
  );
});

for (const { mode, hash, source, analysis } of experiments) {
  test(`${mode} review deck preserves the verified passive circuit and contains only the fixed experiment`, () => {
    const bytes = fixture(`rlc-waveform-${mode}.cir`);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), hash);
    assert.equal(linesFromIR[1], 'V1 VIN 0 DC 10');
    const reference = [
      `V1 VIN 0 ${source}`,
      ...linesFromIR.slice(2, -1),
      '.control',
      'set filetype=ascii',
      analysis,
      `write ${mode}.raw v(vin) v(vout)`,
      'quit',
      '.endc',
      '.end',
      '',
    ];
    const [title, ...deck] = bytes.toString('utf8').split('\n');
    assert.match(title, /^\* Fixed passive RLC /);
    assert.deepEqual(deck, reference);
  });
}
