import test from 'node:test';
import assert from 'node:assert/strict';
import { readSpec } from '../../src/core/data.js';
import { auditRecordIds } from '../../src/render/audit-records.js';
import { renderSchematic } from '../../src/render/index.js';
import { assertRenderVerification } from '../../src/render/verification.js';

const rc = () => JSON.parse(readSpec('examples/rc-verified.ir.json'));

for (const preset of ['gbt-strict', 'iec-standard']) {
  for (const backend of ['svg', 'circuitikz', 'schemdraw']) {
    test(`${preset}/${backend} refuses types with reference notes but no verified implementation`, () => {
      const ir = rc();
      assert.ok(ir.components.every(({ type }) => auditRecordIds(type)?.length));
      assert.throws(
        () => renderSchematic(ir, { backend, preset }),
        (error) => error.code === 'SYMBOL_UNVERIFIED' && error.details.components.length === 3,
      );
    });
  }
}

test('even an asserted release of type-only notes cannot authorize a backend or variant', () => {
  const ir = rc();
  const notes = ir.components.map(({ type }) => ({
    id: type,
    our_element: type,
    reviewer: 'Example reviewer',
    license: 'cleared',
  }));
  // The gate takes exactly the IR and the preset. If a future signature accepts
  // an approval argument, this assertion fails and the claim must be re-proven
  // instead of silently passing extra arguments that JavaScript ignores.
  assert.equal(assertRenderVerification.length, 2);
  assert.throws(() => assertRenderVerification(ir, 'gbt-strict', notes, true), {
    code: 'SYMBOL_UNVERIFIED',
  });
});

test('model-authored origin is not implementation evidence', () => {
  const ir = rc();
  ir.read_status = 'verified';
  ir.components[1].symbol_origin = { candidate_families: ['GB/T'], audit: 'verified' };
  assert.throws(() => renderSchematic(ir, { backend: 'svg', preset: 'gbt-strict' }), {
    code: 'SYMBOL_UNVERIFIED',
  });
});

test('non-strict output keeps the candidate warning and never upgrades notes to approved origins', () => {
  const result = renderSchematic(rc(), { backend: 'svg', preset: 'default' });
  assert.equal(result.report.claim_strict_compliance, false);
  assert.equal(result.report.limited, true);
  assert.ok(
    result.report.components.every(
      ({ audit_records, symbol_origin }) =>
        audit_records.length && symbol_origin.audit === 'pending-per-symbol',
    ),
  );
  assert.match(result.svg, /not standards certification|Limited candidate symbols/u);
});
