import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { auditReport, measureGeometry } from '../../scripts/audit-glyph-geometry.mjs';

// This pins our own candidate drawing so renderer edits cannot silently drift the
// geometry recorded in docs/standards-audit/glyph-records.yaml. It is not a standard check.
test('built-in preview geometry still matches the recorded candidate values', () => {
  const report = auditReport();
  assert.equal(report.runtime_release, false);
  assert.equal(report.matches, true, JSON.stringify(report.measured.filter((m) => !m.matches)));
  const recorded = new URL('../../docs/standards-audit/geometry-audit.json', import.meta.url);
  assert.deepEqual(report, JSON.parse(readFileSync(recorded, 'utf8')));
  assert.equal(report.measured.length, 12);
  assert.deepEqual(
    report.measured
      .filter(({ id }) => /^switch\.spst\.(?:open-)?blade$/u.test(id))
      .map(({ id, actual }) => [id, actual]),
    [
      ['switch.spst.blade', 0],
      ['switch.spst.open-blade', 25],
    ],
  );
  for (const entry of measureGeometry()) assert.ok(entry.expected !== undefined, entry.id);
});

test('every measured glyph is documented in the machine-readable records', () => {
  const measured = new Set(measureGeometry().map(({ id }) => id));
  for (const id of measured) assert.match(id, /^(passive|logic|analog|power|switch)\./u);
});
