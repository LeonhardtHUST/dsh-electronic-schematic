import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { validateIR } from '../../../src/core/data.js';
import { validateIRLifecycle } from '../../../src/core/ir-lifecycle.js';
import { renderSchematic } from '../../../src/render/index.js';

const read = (name) => readFileSync(new URL(name, import.meta.url));
const json = (name) => JSON.parse(read(name));
const { ok, data } = json('result.json');
const ir = data.ir;
const fixture = json('../../../tests/fixtures/mixed-gates.ir.json');
const audit = json('audit.json');
assert.equal(ok, true);
assert.equal(data.provisional, true);
assert.deepEqual(ir, json('reader.ir.json'));
assert.equal(ir.source.sha256, createHash('sha256').update(read('input.png')).digest('hex'));
assert.equal(validateIR(ir).valid, true);
assert.equal(validateIRLifecycle(ir).valid, true);
assert.deepEqual(
  ir.components.map(({ id, terminals }) => ({ id, terminals })),
  fixture.components.map(({ id, terminals }) => ({ id, terminals })),
);
assert.deepEqual(Object.keys(ir.nets).sort(), Object.keys(fixture.nets).sort());
assert.deepEqual(ir.interpretation.detected_families, ['IEEE', 'IEC', 'GB/T']);
const families = Object.fromEntries(
  ir.components.map(({ id, symbol_origin }) => [id, symbol_origin.candidate_families]),
);
assert.deepEqual(families.U2, ['IEC', 'GB/T']);
assert.deepEqual(families.R1, ['GB/T', 'IEC']);
assert.ok(families.U1.includes('IEEE'));
const preview = renderSchematic(ir, { backend: 'svg', preset: 'default' });
assert.equal(read('preview.svg').toString('utf8'), preview.svg);
assert.match(preview.svg, /data-component="U1"[^>]*data-logic-shape="distinctive-shape"/);
assert.match(preview.svg, /data-component="U2"[^>]*data-logic-shape="distinctive-shape"/);
assert.deepEqual(
  preview.report.components.map(({ id, type }) => ({ id, type })),
  [
    { id: 'U1', type: 'logic_basic.and' },
    { id: 'U2', type: 'logic_basic.or' },
    { id: 'R1', type: 'passive.resistor' },
  ],
);
const iec = renderSchematic(ir, {
  backend: 'svg',
  preset: 'default',
  component_overrides: {
    'logic_basic.or': {
      system: 'IEC',
      standard: 'IEC 60617:2026 DB',
      style: 'rectangular',
    },
  },
});
assert.match(iec.svg, /data-component="U2"[^>]*data-logic-shape="rectangular"/);
assert.throws(() => renderSchematic(ir, { backend: 'svg', preset: 'gbt-strict' }), {
  code: 'SYMBOL_UNVERIFIED',
});
assert.equal(audit.subagent_spawned, true);
console.log(
  JSON.stringify(
    {
      schema_version: 'reader-mixed-check/1.0',
      input_sha256: ir.source.sha256,
      schema_valid: true,
      lifecycle_valid: true,
      components: ir.components.map(({ id, type, symbol_origin }) => ({
        id,
        type,
        candidate_families: symbol_origin.candidate_families,
      })),
      terminal_map_matches_fixture: true,
      nets: Object.keys(ir.nets).sort(),
      detected_families: ir.interpretation.detected_families,
      uncertainties: ir.uncertainties.length,
      default_preview: {
        sha256: createHash('sha256').update(preview.svg).digest('hex'),
        U1_shape: 'distinctive-shape',
        U2_shape: 'distinctive-shape',
        report_types: preview.report.components.map(({ id, type }) => [id, type]),
      },
      iec_override_preview: { U2_shape: 'rectangular' },
      strict_refusal: 'SYMBOL_UNVERIFIED',
      route: data.job.route,
      job_completed_at: data.job.completedAt,
    },
    null,
    2,
  ),
);
