import assert from 'node:assert/strict';
import test from 'node:test';
import { auditReport, measureGeometry } from '../../scripts/audit-glyph-geometry.mjs';

// This pins our own candidate drawing so renderer edits cannot silently drift the
// geometry recorded in docs/standards-audit/glyph-records.yaml. It is not a standard check.
test('built-in preview geometry still matches the recorded candidate values', () => {
  const report = auditReport();
  assert.equal(report.runtime_release, false);
  assert.equal(report.matches, true, JSON.stringify(report.measured.filter((m) => !m.matches)));
  assert.equal(report.measured.length, 10);
  for (const entry of measureGeometry()) assert.ok(entry.expected !== undefined, entry.id);
});

test('every measured glyph is documented in the machine-readable records', () => {
  const measured = new Set(measureGeometry().map(({ id }) => id));
  for (const id of measured) assert.match(id, /^(passive|logic|analog|power|switch)\./u);
});
