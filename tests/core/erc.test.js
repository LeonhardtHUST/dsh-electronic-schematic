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
  assert.equal(result.valid, true, 'legitimate uncertainty stays a warning in this report');
  assert.ok(
    result.findings.some(
      (item) => item.code === 'AMBIGUOUS_CROSSING' && item.severity === 'warning',
    ),
  );
});
test('ERC rejects invalid crossing references and contradictory site or mark decisions', async (t) => {
  for (const [name, change, message] of [
    [
      'unknown wire',
      (crossings) => {
        crossings[0].wire_b = 'not-a-wire';
      },
      /references unknown wires/u,
    ],
    [
      'contradictory decisions at one site',
      (crossings) => {
        crossings.push({ ...crossings[0], id: 'x2', resolution: 'connected', dot: 'present' });
      },
      /conflicting resolutions at the same crossing site/u,
    ],
    [
      'contrary declaration',
      (crossings) => {
        crossings[0].resolution = 'connected';
        crossings[0].bridge = 'present';
      },
      /declared connected conflicts with evidence \(disconnected\)/u,
    ],
  ]) {
    await t.test(name, () => {
      const ir = load('ambiguous-crossing');
      change(ir.observations.crossings);
      const before = structuredClone(ir);
      const result = runERC(ir);
      assert.equal(result.valid, false);
      assert.equal(result.certified, false);
      assert.ok(
        result.findings.some(
          ({ code, severity, message: detail }) =>
            code === 'TOPOLOGY_INVALID' && severity === 'error' && message.test(detail),
        ),
      );
      assert.deepEqual(ir, before);
    });
  }
});

test('ERC reports shared topology errors once and retains the specific issue code', () => {
  const ir = load();
  ir.observations.wires.push({ id: 'wire', net_labels: ['VIN', 'VOUT'] });
  const report = runERC(ir);
  assert.equal(report.valid, false);
  assert.deepEqual(
    report.findings.filter(({ message }) => /conflicting net labels/u.test(message)),
    [
      {
        code: 'TOPOLOGY_ISSUE',
        severity: 'error',
        message: 'conflicting net labels on same group: VIN, VOUT',
        target: 'observations',
      },
    ],
  );
  assert.ok(report.findings.some(({ message }) => /semantic nets conflict/u.test(message)));
});

test('ERC checks power integrity in engineering context', () => {
  const ir = load();
  ir.components[0].device_class = 'independently_powered_ic';
  const result = runERC(ir);
  assert.ok(result.findings.some((item) => item.code === 'SUPPLY_CONNECTION_MISSING'));
});
