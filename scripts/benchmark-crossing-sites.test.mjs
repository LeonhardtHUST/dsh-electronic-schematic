import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { benchmarkCrossingSites, makeLocatedPairs } from './benchmark-crossing-sites.mjs';

function verifyReport(report, { extended = true } = {}) {
  assert.equal(report.schema_version, 'crossing-site-benchmark/1.0');
  assert.equal(report.scope, 'synthetic-observations-only');
  assert.equal(report.warmup_count, 3);
  assert.equal(report.sample_count, 11);
  assert.deepEqual(
    report.fixtures.map((item) => item.wire_pairs),
    [32, 256, 2048],
  );
  assert.ok(report.peak_rss_kib > 0);
  assert.equal(Object.keys(report.source_sha256).length, 5);
  for (const digest of Object.values(report.source_sha256)) assert.match(digest, /^[0-9a-f]{64}$/u);
  for (const fixture of report.fixtures) {
    const { wire_pairs, wire_count, observation_count, expected_groups } = fixture;
    assert.deepEqual(
      [wire_count, observation_count, expected_groups],
      [wire_pairs * 2, wire_pairs * 2, wire_pairs],
    );
    assert.equal(fixture.late_same_site_conflict_rejected, true);
    assert.equal(fixture.late_unlocated_conflict_rejected, true);
    if (extended)
      assert.deepEqual(fixture.late_same_decision_conflicts_rejected, [
        'geometry',
        'dot',
        'bridge',
        'endpoint_contact',
      ]);
    else assert.ok(!Object.hasOwn(fixture, 'late_same_decision_conflicts_rejected'));
    for (const stage of ['extract_topology', 'suggest_convention']) {
      const { raw_ms, p50_ms, p95_ms } = fixture[stage];
      assert.equal(raw_ms.length, 11);
      assert.ok(raw_ms.every((ms) => Number.isFinite(ms) && ms >= 0));
      const rank = raw_ms.toSorted((a, b) => a - b);
      assert.deepEqual([p50_ms, p95_ms], [rank[5], rank[10]]);
    }
  }
}

test('fixed crossing site benchmark checks partitions and late rejections at all sizes', () => {
  assert.throws(() => makeLocatedPairs(2049));
  verifyReport(benchmarkCrossingSites());
});

test('stored crossing site run has internally consistent sizes and percentiles', () => {
  const url = new URL(
    '../docs/evidence/page-connectivity/crossing-sites.measurements.json',
    import.meta.url,
  );
  verifyReport(JSON.parse(readFileSync(url, 'utf8')), { extended: false });
});

test('stored extended run binds late mark probes and percentile samples', () => {
  const url = new URL(
    '../docs/evidence/page-connectivity/crossing-sites-field-consistency.measurements.json',
    import.meta.url,
  );
  verifyReport(JSON.parse(readFileSync(url, 'utf8')));
});
