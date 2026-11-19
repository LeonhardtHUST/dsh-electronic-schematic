#!/usr/bin/env node
import assert from 'node:assert/strict';
import { realpathSync } from 'node:fs';
import { cpus, release, type } from 'node:os';
import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { extractTopology } from '../src/core/topology.js';

const SIZES = [128, 1024, 8192];
const GROUP_SIZE = 8;
const WARMUPS = 3;
const SAMPLES = 11;
function fail() {
  throw Object.assign(new Error('TOPOLOGY_BENCHMARK_FAILED'), {
    code: 'TOPOLOGY_BENCHMARK_FAILED',
  });
}

/** Fixed synthetic observations only, not a page parser or a user-data benchmark. */
export function makeFixture(size) {
  if (!SIZES.includes(size)) fail();
  const wires = Array.from({ length: size }, (_, index) => ({
    id: `w${index}`,
    label_scope: `scope${Math.floor(index / GROUP_SIZE)}`,
    net_labels: ['BUS'],
    pins: [],
  }));
  const crossings = Array.from({ length: size / GROUP_SIZE / 2 }, (_, index) => ({
    id: `x${index}`,
    wire_a: `w${index * GROUP_SIZE * 2}`,
    wire_b: `w${index * GROUP_SIZE * 2 + GROUP_SIZE}`,
    resolution: 'ambiguous',
  }));
  return { observations: { wires, crossings } };
}

/** Nearest-rank percentiles; preserves raw sample order without mutating input. */
export function summarize(samples) {
  if (
    !Array.isArray(samples) ||
    !samples.length ||
    Object.keys(samples).length !== samples.length ||
    !samples.every((value) => typeof value === 'number' && Number.isFinite(value) && value >= 0)
  )
    fail();
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    raw_ms: [...samples],
    p50_ms: sorted[Math.ceil(sorted.length * 0.5) - 1],
    p95_ms: sorted[Math.ceil(sorted.length * 0.95) - 1],
  };
}

function verify(result, size) {
  assert.equal(result.groups.length, size / GROUP_SIZE);
  assert.deepEqual(result.issues, []);
  assert.equal(result.safe_for_full_netlist, false);
  const expectedCrossings = Array.from(
    { length: size / GROUP_SIZE / 2 },
    (_, index) => `x${index}`,
  ).sort();
  assert.deepEqual(result.ambiguous_crossings, expectedCrossings);
  const observed = new Set();
  for (const group of result.groups) {
    assert.equal(group.wires.length, GROUP_SIZE);
    assert.deepEqual(group.pins, []);
    assert.deepEqual(group.net_labels, ['BUS']);
    const indices = group.wires.map((id) => Number(id.slice(1)));
    const groupIndex = Math.floor(indices[0] / GROUP_SIZE);
    for (const index of indices) {
      assert.equal(Math.floor(index / GROUP_SIZE), groupIndex);
      assert.ok(Number.isInteger(index) && index >= 0 && index < size);
      assert.equal(observed.has(index), false);
      observed.add(index);
    }
  }
  assert.equal(observed.size, size);
}

export function main(...args) {
  if (args.length) fail();
  const fixtures = SIZES.map((size) => {
    const fixture = makeFixture(size);
    const before = JSON.stringify(fixture);
    for (let index = 0; index < WARMUPS; index++) verify(extractTopology(fixture), size);
    const samples = [];
    for (let index = 0; index < SAMPLES; index++) {
      const start = performance.now();
      const result = extractTopology(fixture);
      const elapsed = performance.now() - start;
      verify(result, size);
      assert.equal(JSON.stringify(fixture), before);
      samples.push(elapsed);
    }
    return {
      wire_count: size,
      wires_per_group: GROUP_SIZE,
      expected_groups: size / GROUP_SIZE,
      expected_ambiguous: size / GROUP_SIZE / 2,
      safe_for_full_netlist: false,
      ...summarize(samples),
    };
  });
  return {
    schema_version: 'topology-benchmark/1.0',
    scope: 'synthetic-observations-only',
    environment: {
      node: process.version,
      os: `${type()} ${release()}`,
      arch: process.arch,
      cpu: cpus()[0]?.model ?? 'unknown',
    },
    warmup_count: WARMUPS,
    sample_count: SAMPLES,
    fixtures,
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
    if (process.argv.length !== 2) fail();
    process.stdout.write(`${JSON.stringify(main())}\n`);
  } catch {
    process.stderr.write('TOPOLOGY_BENCHMARK_FAILED\n');
    process.exitCode = 1;
  }
}
