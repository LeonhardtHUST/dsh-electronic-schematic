import assert from 'node:assert/strict';
import test from 'node:test';
import { packageScopeSmoke } from './package-scope-smoke.mjs';

test('the packed plugin stays inside the documented scope', () => {
  const report = packageScopeSmoke();
  assert.equal(report.scope, 'regular-paths-and-selected-checkout-bytes-no-licensing-verdict');
  assert.equal(report.runtime_release, false);
  assert.equal(report.glyph_technical_notes_present, true);
  assert.ok(report.archive_members > 0);
  assert.ok(report.payload_bytes > 0);
  // The verifier binds these package bytes to the checkout; a missing entry means
  // the package silently dropped or replaced reviewed material.
  assert.deepEqual(Object.keys(report.selected_checkout_sha256).sort(), [
    'dist/client.js',
    'docs/standards-audit/glyph-records.yaml',
    'src/render/verification.js',
  ]);
});
