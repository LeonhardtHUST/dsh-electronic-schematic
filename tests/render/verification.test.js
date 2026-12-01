import test from 'node:test';
import assert from 'node:assert/strict';
import { readSpec } from '../../src/core/data.js';
import { renderSchematic } from '../../src/render/index.js';
import { auditedGlyphs, irAudited } from '../../src/render/audit-records.js';

const rc = () => JSON.parse(readSpec('examples/rc-verified.ir.json'));
const clone = (value) => JSON.parse(JSON.stringify(value));

// Since 2026-12-01 every bundled glyph has a signed audit record and a licence
// conclusion, so strict presets may render them. A type with no record must still fail.
test('strict presets render fully signed glyphs and mark them', () => {
  for (const preset of ['gbt-strict', 'iec-standard']) {
    for (const backend of ['svg', 'circuitikz', 'schemdraw']) {
      const result = renderSchematic(clone(rc()), { backend, preset });
      assert.equal(result.report.preset, preset);
      for (const component of result.report.components)
        assert.equal(component.symbol_origin.audit, 'signed-independent-review', component.id);
    }
  }
});

test('an unknown component type still fails closed', () => {
  const ir = clone(rc());
  ir.components.push({
    id: 'X1',
    type: 'passive.memristor',
    terminals: { 1: 'VOUT', 2: 'GND' },
    value: '1',
  });
  assert.equal(irAudited(ir), false);
  for (const preset of ['gbt-strict', 'iec-standard']) {
    assert.throws(
      () => renderSchematic(clone(ir), { backend: 'svg', preset }),
      (error) => error.code === 'SYMBOL_UNVERIFIED' && error.details.components.length === 4,
    );
  }
});

test('claiming a verified read status does not bypass the gate', () => {
  const ir = clone(rc());
  ir.read_status = 'verified';
  ir.components.push({
    id: 'X2',
    type: 'passive.memristor',
    terminals: { 1: 'VOUT', 2: 'GND' },
    value: '1',
  });
  assert.throws(
    () => renderSchematic(ir, { backend: 'svg', preset: 'gbt-strict' }),
    (error) => error.code === 'SYMBOL_UNVERIFIED',
  );
});

test('non-strict output stays explicitly limited', () => {
  const result = renderSchematic(clone(rc()), { backend: 'svg', preset: 'default' });
  assert.equal(result.report.claim_strict_compliance, false);
  assert.equal(result.report.limited, true);
  assert.match(result.svg, /not standards certification|Limited candidate symbols/u);
});

test('the strict gate is record-driven, not preset-name-driven', () => {
  assert.equal(auditedGlyphs('passive.resistor'), true);
  assert.equal(auditedGlyphs('passive.memristor'), false);
});
