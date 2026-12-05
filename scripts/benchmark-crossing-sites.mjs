#!/usr/bin/env node
/** Fixed observation-layer workload for crossing-site consistency; never runs a backend. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, realpathSync } from 'node:fs';
import { cpus, release, type } from 'node:os';
import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { inferConvention, resolveCrossing } from '../src/core/crossings.js';
import { extractTopology } from '../src/core/topology.js';
import { summarize } from './benchmark-topology.mjs';

const PAIR_COUNTS = [32, 256, 2048];
const WARMUPS = 3;
const SAMPLES = 11;

export function makeLocatedPairs(pairCount) {
  assert.ok(PAIR_COUNTS.includes(pairCount));
  const wires = [];
  const crossings = [];
  for (let i = 0; i < pairCount; i++) {
    const a = `P${i}A`;
    const b = `P${i}B`;
    // These are two observations of the same pair at different local sites.
    wires.push({ id: a }, { id: b });
    crossings.push(
      {
        id: `J${i}`,
        wire_a: a,
        wire_b: b,
        xy: [i, 0],
        geometry: 'X',
        dot: 'present',
        bridge: 'absent',
        resolution: 'connected',
      },
      {
        id: `B${i}`,
        wire_a: b,
        wire_b: a,
        xy: [i, 1],
        geometry: 'X',
        dot: 'absent',
        bridge: 'present',
        resolution: 'disconnected',
      },
    );
  }
  return { observations: { wires, crossings } };
}

function verifyGroups(result, pairCount) {
  assert.equal(result.groups.length, pairCount);
  assert.deepEqual(result.issues, []);
  assert.deepEqual(result.ambiguous_crossings, []);
  assert.equal(result.safe_for_full_netlist, true); // observation layer only
  const expect = new Map(Array.from({ length: pairCount }, (_, i) => [`P${i}A`, `P${i}B`]));
  for (const { wires, pins, net_labels } of result.groups) {
    assert.equal(wires.length, 2);
    assert.equal(wires[1], expect.get(wires[0]));
    assert.ok(expect.delete(wires[0]));
    assert.deepEqual(pins, []);
    assert.deepEqual(net_labels, []);
  }
  assert.equal(expect.size, 0);
}

function verifyHints(result, pairCount) {
  assert.equal(result.certainty, 'suggestive');
  assert.deepEqual(result.evidence, { dots: pairCount, bridges: pairCount });
}

function measure(operation, verify) {
  for (let i = 0; i < WARMUPS; i++) verify(operation());
  const raw = [];
  for (let i = 0; i < SAMPLES; i++) {
    const start = performance.now();
    const value = operation();
    raw.push(performance.now() - start);
    verify(value);
  }
  return summarize(raw);
}

function verifyLateSameDecisionConflicts(fixture) {
  const conflict = structuredClone(fixture);
  const base = conflict.observations.crossings;
  const last = base.at(-2);
  const reversed = { id: base.at(-1).id, wire_a: last.wire_b, wire_b: last.wire_a };
  const touch = { geometry: 'T', endpoint_touches_other_wire: true };
  const disconnected = { dot: 'absent', resolution: 'disconnected' };
  const cases = [
    ['geometry', {}, { geometry: 'T' }, /conflicting geometry/u],
    ['dot', touch, { ...touch, dot: 'absent' }, /conflicting dot observations/u],
    [
      'bridge',
      disconnected,
      { ...disconnected, bridge: 'present' },
      /conflicting bridge observations/u,
    ],
    [
      'endpoint_contact',
      touch,
      { ...touch, endpoint_touches_other_wire: false },
      /conflicting endpoint contacts/u,
    ],
  ];
  const policy = { convention: 'dot_plain', convention_verified: true };
  for (const [, a, b, reason] of cases) {
    const first = { ...last, ...a };
    const second = { ...last, ...reversed, ...b };
    for (const row of [first, second])
      assert.equal(resolveCrossing(row, policy).resolution, row.resolution);
    assert.equal(first.resolution, second.resolution);
    for (const order of [
      [first, second],
      [second, first],
    ]) {
      base.splice(-2, 2, ...order);
      assert.throws(() => extractTopology(conflict), reason);
    }
  }
  return cases.map(([field]) => field);
}

export function benchmarkCrossingSites() {
  const fixtures = PAIR_COUNTS.map((pairCount) => {
    const fixture = makeLocatedPairs(pairCount);
    const before = structuredClone(fixture);
    const observations = fixture.observations.crossings;
    const extract = measure(
      () => extractTopology(fixture),
      (result) => verifyGroups(result, pairCount),
    );
    const hints = measure(
      () => inferConvention(observations),
      (result) => verifyHints(result, pairCount),
    );
    assert.deepEqual(fixture, before);
    // A conflict on the last pair cannot return partial groups. Test it outside timing.
    const conflict = structuredClone(fixture);
    const events = conflict.observations.crossings;
    events.at(-1).xy = [...events.at(-2).xy];
    assert.throws(
      () => extractTopology(conflict),
      /conflicting resolutions at the same crossing site/u,
    );
    delete events.at(-1).xy;
    assert.throws(
      () => extractTopology(conflict),
      /cannot distinguish opposed crossing locations/u,
    );
    assert.deepEqual(inferConvention(events).evidence, {
      dots: pairCount - 1,
      bridges: pairCount - 1,
    });
    return {
      wire_pairs: pairCount,
      wire_count: pairCount * 2,
      observation_count: pairCount * 2,
      expected_groups: pairCount,
      extract_topology: extract,
      suggest_convention: hints,
      late_same_site_conflict_rejected: true,
      late_unlocated_conflict_rejected: true,
      late_same_decision_conflicts_rejected: verifyLateSameDecisionConflicts(fixture),
    };
  });
  const paths = [
    'scripts/benchmark-crossing-sites.mjs',
    'scripts/benchmark-topology.mjs',
    'src/core/crossings.js',
    'src/core/topology.js',
    'src/core/data.js',
  ];
  const source_sha256 = Object.fromEntries(
    paths.map((path) => [
      path,
      createHash('sha256')
        .update(readFileSync(new URL(`../${path}`, import.meta.url)))
        .digest('hex'),
    ]),
  );
  return {
    schema_version: 'crossing-site-benchmark/1.0',
    scope: 'synthetic-observations-only',
    environment: {
      node: process.version,
      os: `${type()} ${release()}`,
      arch: process.arch,
      cpu: cpus()[0]?.model ?? 'unknown',
    },
    source_sha256,
    warmup_count: WARMUPS,
    sample_count: SAMPLES,
    peak_rss_kib: process.resourceUsage().maxRSS,
    fixtures,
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
    assert.equal(process.argv.length, 2);
    process.stdout.write(`${JSON.stringify(benchmarkCrossingSites(), null, 2)}\n`);
  } catch {
    process.stderr.write('CROSSING_SITE_BENCHMARK_FAILED\n');
    process.exitCode = 1;
  }
}
