import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  analyzeIR,
  exportComponentsCsv,
  exportSpice,
  migrateIR,
  prepareSimulation,
  validateIR,
  validateIRLifecycle,
  validateTerminalNets,
} from '../../src/core/index.js';
import { renderSchematic } from '../../src/render/index.js';

const rc = () =>
  JSON.parse(
    readFileSync(
      new URL('../../spec/dsh-schematic-spec/examples/rc-verified.ir.json', import.meta.url),
      'utf8',
    ),
  );
const withMapping = (map) => {
  const ir = rc();
  ir.components[1].power_unit_connections = map;
  return ir;
};
const invalidMessage = (errors) => {
  assert.ok(
    errors.some((message) => message.includes('R1') && message.includes('power_unit_connections')),
    errors.join('\n'),
  );
};

for (const [name, data] of [
  ['explicit null table', null],
  ['boolean table', false],
  ['number table', 0],
  ['string table', 'GND'],
  ['empty array table', []],
  ['array table with an otherwise valid net', ['GND']],
  ['empty pin ID', { '': 'GND' }],
  ['blank pin ID', { ' \t': 'GND' }],
  ['numeric net coercible to a declared key', { VCC: 7 }],
  ['boolean net coercible to a declared key', { VCC: false }],
  ['array coercible to a declared net', { VCC: ['GND'] }],
  ['object net', { VCC: {} }],
  ['empty net ID', { VCC: '' }],
  ['blank net ID', { VCC: ' \t' }],
  ['undeclared net', { VCC: 'MISSING' }],
]) {
  test(`reject malformed power unit extension: ${name}`, () => {
    const ir = withMapping(data);
    Object.assign(ir.nets, { 7: {}, false: {}, '': {}, ' \t': {} });
    const before = structuredClone(ir);
    // Bundled v1 schema deliberately leaves this extension open.
    assert.equal(validateIR(ir).valid, true);
    invalidMessage(validateTerminalNets(ir));
    const result = analyzeIR(ir);
    assert.equal(result.valid, false);
    invalidMessage(result.errors);
    assert.throws(() => validateIRLifecycle(ir), { code: 'IR_INVALID' });
    assert.deepEqual(ir, before);
  });
}

test('bad supply value is not used as the pin assignment and cannot overwrite a valid inline assignment', () => {
  const ir = withMapping({ VCC: ['VIN'] });
  ir.components[1].power_terminals = { VCC: 'GND' };
  ir.observations.wires = [{ id: 'w_supply', pins: ['R1.VCC'], net_labels: ['GND'] }];
  const issues = validateTerminalNets(ir);
  invalidMessage(issues);
  assert.ok(
    !issues.some(
      (message) =>
        message.includes('semantic nets conflict') || message.includes('unknown observed'),
    ),
  );
});

test('valid empty table, explicit unknown pin, and null-prototype map retain exact data', () => {
  const own = Object.assign(Object.create(null), { VCC: 'GND' });
  for (const map of [{}, { VCC: null }, own]) {
    const ir = withMapping(map);
    const before = JSON.stringify(ir);
    assert.equal(validateIRLifecycle(ir).valid, true);
    assert.equal(JSON.stringify(migrateIR(ir).ir), before);
    assert.equal(JSON.stringify(ir), before);
  }
});

for (const field of ['terminals', 'power_terminals']) {
  test(`preserves v1 compatibility for previously accepted ${field} names`, () => {
    const ir = withMapping({ VCC: 'GND' });
    Object.assign(ir.nets, { '': {}, ' \t': {} });
    ir.components[1][field] = {
      ...ir.components[1][field],
      ' ': 'GND',
      emptyNet: '',
      whitespaceNet: ' \t',
    };
    const before = structuredClone(ir);
    assert.equal(validateIR(ir).valid, true);
    assert.deepEqual(validateTerminalNets(ir), []);
    assert.deepEqual(migrateIR(ir).ir, before);
    assert.deepEqual(ir, before);
  });
}

test('invalid formerly empty table blocks lifecycle exports, preview, netlist and simulation preparation', () => {
  const ir = withMapping(false);
  for (const process of [migrateIR, exportComponentsCsv, renderSchematic]) {
    assert.throws(() => process(ir), { code: 'IR_INVALID' });
  }
  for (const process of [exportSpice, prepareSimulation]) {
    assert.throws(() => process(ir), /power_unit_connections/);
  }
});
