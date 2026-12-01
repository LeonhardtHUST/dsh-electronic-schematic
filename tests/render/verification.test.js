import test from 'node:test';
import assert from 'node:assert/strict';
import { readSpec } from '../../src/core/data.js';
import { renderSchematic } from '../../src/render/index.js';
const load = () => JSON.parse(readSpec('examples/rc-verified.ir.json'));
for (const preset of ['gbt-strict', 'iec-standard']) {
  for (const backend of ['svg', 'circuitikz', 'schemdraw']) {
    test(`${preset}/${backend} rejects unaudited glyph implementations`, () => {
      const ir = load(),
        before = structuredClone(ir);
      assert.throws(
        () => renderSchematic(ir, { preset, backend }),
        (error) => error.code === 'SYMBOL_UNVERIFIED' && error.details.components.length === 3,
      );
      assert.deepEqual(ir, before);
    });
  }
}
test('model-authored verification metadata cannot bypass strict audit', () => {
  const ir = load();
  ir.components.forEach((component) => {
    component.symbol_origin = {
      candidate_families: ['GB/T'],
      verification_state: 'verified',
      reviewer: 'model',
    };
  });
  assert.throws(
    () =>
      renderSchematic(ir, {
        preset: 'gbt-strict',
        component_overrides: { 'passive.resistor': { verification_state: 'verified' } },
      }),
    (error) => error.code === 'SYMBOL_UNVERIFIED',
  );
});
test('non-strict output remains explicitly unverified and source-only', () => {
  const result = renderSchematic(load(), { preset: 'default', backend: 'schemdraw' });
  assert.equal(result.report.claim_strict_compliance, false);
  assert.ok(result.warnings.length);
});

test('the strict rejection points at the pending audit records', () => {
  const ir = JSON.parse(readSpec('examples/rc-verified.ir.json'));
  try {
    renderSchematic(ir, { backend: 'svg', preset: 'gbt-strict' });
    assert.fail('strict preset must reject unverified glyphs');
  } catch (error) {
    assert.equal(error.code, 'SYMBOL_UNVERIFIED');
    assert.equal(error.details.audit_records, 'docs/standards-audit/glyph-records.yaml');
    assert.match(error.details.remediation, /need reviewer sign-off/u);
  }
});
