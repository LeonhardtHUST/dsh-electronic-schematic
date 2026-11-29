import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { extractTopology } from '../src/core/topology.js';
import { makeFixture, summarize } from './benchmark-topology.mjs';

const script = fileURLToPath(new URL('./benchmark-topology.mjs', import.meta.url));
const sizes = [128, 1024, 8192];

test('fixed synthetic fixtures preserve exact groups and explicit ambiguity', () => {
  for (const size of sizes) {
    const fixture = makeFixture(size);
    assert.equal(fixture.observations.wires.length, size);
    assert.deepEqual(fixture, makeFixture(size));
    const before = structuredClone(fixture);
    const topology = extractTopology(fixture);
    assert.equal(topology.groups.length, size / 8);
    assert.equal(topology.ambiguous_crossings.length, size / 16);
    assert.deepEqual(topology.issues, []);
    assert.equal(topology.safe_for_full_netlist, false);
    const scopes = new Map(
      fixture.observations.wires.map(({ id, label_scope }) => [id, label_scope]),
    );
    for (const group of topology.groups) {
      assert.equal(group.wires.length, 8);
      assert.deepEqual(group.net_labels, ['BUS']);
      assert.equal(new Set(group.wires.map((id) => scopes.get(id))).size, 1);
    }
    assert.deepEqual(fixture, before);
  }
  for (const value of [undefined, '128', 0, 16384]) assert.throws(() => makeFixture(value));
});

test('nearest-rank summary leaves raw order untouched', () => {
  const values = [9, 2, 3, 1, 5, 0, 4, 6, 8, 10, 7];
  const original = [...values];
  assert.deepEqual(summarize(values), { raw_ms: original, p50_ms: 5, p95_ms: 10 });
  assert.deepEqual(values, original);
});

test('benchmark CLI reports bounded synthetic workloads and verifiable percentiles', () => {
  // This guards a child process hang, not the topology performance baseline.
  const child = spawnSync(process.execPath, [script], { encoding: 'utf8', timeout: 60_000 });
  assert.ifError(child.error);
  assert.equal(child.status, 0, child.stderr);
  assert.equal(child.stderr, '');
  const r = JSON.parse(child.stdout);
  assert.equal(r.schema_version, 'topology-benchmark/1.0');
  assert.equal(r.scope, 'synthetic-observations-only');
  assert.equal(r.warmup_count, 3);
  assert.equal(r.sample_count, 11);
  assert.deepEqual(Object.keys(r.environment).sort(), ['arch', 'cpu', 'node', 'os']);
  assert.deepEqual(
    r.fixtures.map((row) => row.wire_count),
    sizes,
  );
  for (const row of r.fixtures) {
    assert.equal(row.wires_per_group, 8);
    assert.equal(row.expected_groups, row.wire_count / 8);
    assert.equal(row.expected_ambiguous, row.wire_count / 16);
    assert.equal(row.safe_for_full_netlist, false);
    assert.equal(row.raw_ms.length, 11);
    assert.ok(row.raw_ms.every((v) => Number.isFinite(v) && v >= 0));
    const ranked = row.raw_ms.toSorted((a, b) => a - b);
    assert.equal(row.p50_ms, ranked[5]);
    assert.equal(row.p95_ms, ranked[10]);
  }
});

test('benchmark CLI rejects arguments without echoing their contents', () => {
  const child = spawnSync(process.execPath, [script, 'not-an-input-file'], {
    encoding: 'utf8',
    timeout: 15000,
  });
  assert.ifError(child.error);
  assert.equal(child.status, 1);
  assert.equal(child.stdout, '');
  assert.equal(child.stderr.trim(), 'TOPOLOGY_BENCHMARK_FAILED');
});
