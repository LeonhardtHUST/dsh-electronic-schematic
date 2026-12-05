#!/usr/bin/env node
/** Measure native Node process + file read + page connectivity + JSON stdout. No EDA. */
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, release, tmpdir, type } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { makePageFixture, verifyPageFixture } from './benchmark-page-connectivity.mjs';
import { summarize } from './benchmark-topology.mjs';

const CASES = [
  [2, 8],
  [8, 32],
  [16, 127],
];
const SAMPLES = 11;
const TIMEOUT_MS = 10_000;
const MAX_STDOUT_BYTES = 1024 * 1024;
const cli = fileURLToPath(new URL('./page-connectivity.mjs', import.meta.url));
const hash = (data) => createHash('sha256').update(data).digest('hex');

function measureFixture(file, pages, resistors) {
  const input = Buffer.from(JSON.stringify(makePageFixture(pages, resistors)));
  writeFileSync(file, input, { flag: 'wx' });
  const times = [];
  let output;
  for (let i = 0; i < SAMPLES; i++) {
    const start = performance.now();
    const child = spawnSync(process.execPath, [cli, file], {
      timeout: TIMEOUT_MS,
      maxBuffer: MAX_STDOUT_BYTES,
      windowsHide: true,
    });
    times.push(performance.now() - start);
    // Outside the measured window: check every result against an independent
    // membership oracle, then require exact stdout repeatability and unchanged input.
    if (child.error) throw child.error;
    assert.equal(child.status, 0, child.stderr.toString('utf8'));
    assert.equal(child.stderr.length, 0);
    verifyPageFixture(JSON.parse(child.stdout.toString('utf8')), pages, resistors);
    if (output) assert.ok(child.stdout.equals(output), 'CLI stdout differed between samples');
    else output = child.stdout;
    assert.ok(readFileSync(file).equals(input), 'CLI input changed');
  }
  return {
    instances: pages,
    components: pages * resistors,
    terminals: pages * resistors * 2,
    groups: pages * (resistors - 1) + 2,
    input_bytes: input.length,
    input_sha256: hash(input),
    stdout_bytes: output.length,
    stdout_sha256: hash(output),
    ...summarize(times),
  };
}

function benchmark() {
  const temp = realpathSync(tmpdir());
  const scratch = mkdtempSync(join(temp, 'dsh-page-cli-benchmark-'));
  try {
    const paths = [
      'scripts/benchmark-page-connectivity-cli.mjs',
      'scripts/benchmark-page-connectivity.mjs',
      'scripts/benchmark-topology.mjs',
      'scripts/page-connectivity.mjs',
      'scripts/bounded-read.mjs',
      'src/core/crossings.js',
      'src/core/crossing-targets.js',
      'src/core/data.js',
      'src/core/ir-lifecycle.js',
      'src/core/json-text.js',
      'src/core/topology.js',
      'spec/dsh-schematic-spec/schema/schematic-ir.schema.json',
      'spec/dsh-schematic-spec/schema/model-routing.schema.json',
      'package.json',
      'pnpm-lock.yaml',
    ];
    const source_sha256 = Object.fromEntries(
      paths.map((path) => [path, hash(readFileSync(new URL(`../${path}`, import.meta.url)))]),
    );
    return {
      schema_version: 'page-connectivity-cli-benchmark/1.0',
      scope: 'synthetic-file-cli-process-wall-clock-only',
      environment: {
        os: type(),
        release: release(),
        arch: process.arch,
        cpu: cpus()[0]?.model,
        node: process.version,
      },
      process_strategy: 'fresh-node-per-sample-no-cache-flush',
      warmup_count: 0,
      sample_count: SAMPLES,
      child_timeout_ms: TIMEOUT_MS,
      source_sha256,
      fixtures: CASES.map(([pages, resistors]) =>
        measureFixture(join(scratch, `pages-${pages}.json`), pages, resistors),
      ),
    };
  } finally {
    const target = realpathSync(scratch);
    assert.equal(target, scratch);
    assert.equal(dirname(target), temp);
    assert.match(basename(target), /^dsh-page-cli-benchmark-[A-Za-z0-9]+$/u);
    rmSync(target, { recursive: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  assert.equal(process.argv.length, 2);
  console.log(JSON.stringify(benchmark(), null, 2));
}
