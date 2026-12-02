import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { renderSchematic } from '../../src/render/index.js';

const source = new URL('../../docs/evidence/reader-photo-run2/result.json', import.meta.url);
const fixture = () => JSON.parse(readFileSync(source, 'utf8')).data.ir;

test('terminal candidates display one original pin each without resolving photo crossings', () => {
  const ir = fixture();
  const before = structuredClone(ir);
  const { svg, report } = renderSchematic(ir);
  assert.deepEqual(ir, before);
  assert.deepEqual(report.unresolved_crossings, ['X1', 'X2']);
  assert.equal(report.read_status, 'provisional');
  assert.equal(report.claim_strict_compliance, false);
  for (const component of report.components) {
    assert.equal(component.symbol_origin.audit, 'not-registered');
    const pin = ir.components.find(({ id }) => id === component.id).terminals['1'];
    assert.deepEqual(component.terminals, { 1: pin });
    assert.ok(
      svg.includes(
        `data-component="${component.id}" data-terminal-observation="1" data-net-1="${pin}"`,
      ),
    );
    assert.ok(svg.includes(`>${pin}</text>`));
  }
  assert.doesNotMatch(svg, /data-net-2=/);
});

test('terminal observation cannot hide extra connected pins or satisfy strict presets', () => {
  const ir = fixture();
  for (const preset of ['gbt-strict', 'iec-standard'])
    assert.throws(() => renderSchematic(ir, { preset }), { code: 'SYMBOL_UNVERIFIED' });
  ir.components[0].terminals['2'] = ir.components[0].terminals['1'];
  assert.throws(() => renderSchematic(ir), { code: 'RENDER_UNSUPPORTED' });
});
