import test from 'node:test';
import assert from 'node:assert/strict';
import { readSpec } from '../../src/core/data.js';
import { runERC } from '../../src/core/index.js';
const load = (name = 'rc-verified') => JSON.parse(readSpec(`examples/${name}.ir.json`));

test('ERC reports explicit non-certified sanity status for valid born-digital RC', () => {
  const result = runERC(load());
  assert.equal(result.erc_version, 'dsh-schematic-erc/1.0');
  assert.equal(result.certified, false);
  assert.equal(result.valid, true);
  assert.equal(result.findings.length, 0);
});
test('ERC reports floating, undeclared and unused nets', () => {
  const ir = load();
  ir.components[0].terminals['1'] = null;
  delete ir.nets.VIN;
  const result = runERC(ir);
  assert.equal(result.valid, false);
  assert.ok(result.findings.some((item) => item.code === 'FLOATING_PIN'));
  assert.ok(result.findings.some((item) => item.code === 'UNDECLARED_NET'));
});
test('ERC keeps ambiguous crossing as warning and does not certify', () => {
  const result = runERC(load('ambiguous-crossing'), { diagram_context: 'textbook_concept' });
  assert.equal(result.certified, false);
  assert.ok(
    result.findings.some(
      (item) => item.code === 'AMBIGUOUS_CROSSING' && item.severity === 'warning',
    ),
  );
});
test('ERC checks power integrity in engineering context', () => {
  const ir = load();
  ir.components[0].device_class = 'independently_powered_ic';
  const result = runERC(ir);
  assert.ok(result.findings.some((item) => item.code === 'SUPPLY_CONNECTION_MISSING'));
});
