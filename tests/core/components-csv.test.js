import test from 'node:test';
import assert from 'node:assert/strict';
import { readSpec } from '../../src/core/data.js';
import { exportComponentsCsv } from '../../src/core/components-csv.js';

const HEADER = 'id,type,value,spice_value,terminals,power_terminals,power_unit_connections';
const load = (name = 'rc-verified') => JSON.parse(readSpec(`examples/${name}.ir.json`));

// Minimal RFC 4180 reader for assertions: CRLF records, quoted fields, doubled quotes.
function parseCsv(csv) {
  const records = [];
  let fields = [];
  let field = '';
  let quoted = false;
  for (let index = 0; index < csv.length; index += 1) {
    const char = csv[index];
    if (quoted) {
      if (char !== '"') field += char;
      else if (csv[index + 1] === '"') {
        field += '"';
        index += 1;
      } else quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === ',') {
      fields.push(field);
      field = '';
    } else if (char === '\r' && csv[index + 1] === '\n') {
      fields.push(field);
      records.push(fields);
      fields = [];
      field = '';
      index += 1;
    } else field += char;
  }
  return records;
}

const row = (records, id) => records.find((record) => record[0] === id);

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

test('exports the documented header and CRLF records ordered by component id', () => {
  const csv = exportComponentsCsv(load());
  assert.ok(csv.startsWith(`${HEADER}\r\n`));
  assert.ok(csv.endsWith('\r\n'));
  assert.ok(!csv.startsWith('\uFEFF'));
  const body = csv.replaceAll('\r\n', '');
  assert.ok(!body.includes('\r') && !body.includes('\n'), 'bare CR or LF outside CRLF');
  const records = parseCsv(csv);
  assert.deepEqual(records[0], HEADER.split(','));
  assert.deepEqual(
    records.slice(1).map((record) => record[0]),
    ['C1', 'R1', 'V1'],
  );
});

test('serializes the verified RC table with values, terminals and empty power maps', () => {
  const records = parseCsv(exportComponentsCsv(load()));
  assert.deepEqual(records.slice(1), [
    ['C1', 'passive.capacitor', '1 µF', '1u', '{"1":"VOUT","2":"GND"}', '{}', '{}'],
    ['R1', 'passive.resistor', '1 kΩ', '1k', '{"1":"VIN","2":"VOUT"}', '{}', '{}'],
    ['V1', 'energy.dc_voltage_source', '', 'DC 5', '{"1":"VIN","2":"GND"}', '{}', '{}'],
  ]);
});

test('keeps power terminal mappings and sorts JSON keys', () => {
  const ir = load();
  ir.components[1].power_terminals = { 7: 'GND', 14: 'VCC' };
  ir.components[1].power_unit_connections = { VCC: 'VCC' };
  ir.nets.VCC = {};
  const record = row(parseCsv(exportComponentsCsv(ir)), 'R1');
  assert.equal(record[5], '{"14":"VCC","7":"GND"}');
  assert.equal(record[6], '{"VCC":"VCC"}');
});

test('preserves null terminals and empty missing optional fields', () => {
  const ir = load();
  const capacitor = ir.components.find((component) => component.id === 'C1');
  capacitor.terminals = { 1: 'VOUT', 2: null };
  delete capacitor.value;
  delete capacitor.spice_value;
  const record = row(parseCsv(exportComponentsCsv(ir)), 'C1');
  assert.deepEqual(record, [
    'C1',
    'passive.capacitor',
    '',
    '',
    '{"1":"VOUT","2":null}',
    '{}',
    '{}',
  ]);
});

test('sorts by raw component id regardless of array order', () => {
  const forward = exportComponentsCsv(load());
  const reversed = load();
  reversed.components.reverse();
  assert.equal(exportComponentsCsv(reversed), forward);
});

for (const value of ['=1+1', '+SUM(A1:A2)', '-1+1', '@SUM(A1)', "=cmd|' /C calc'!A0"])
  test(`neutralizes formula value ${JSON.stringify(value)}`, () => {
    const ir = load();
    ir.components[1].value = value;
    assert.equal(row(parseCsv(exportComponentsCsv(ir)), 'R1')[2], `'${value}`);
  });

for (const value of ['  =1+1', '\t=1+1', '\u0000=1+1', '\u000B@SUM(A1)', '\u00A0+1'])
  test(`neutralizes formulas behind leading whitespace or controls ${JSON.stringify(value)}`, () => {
    const ir = load();
    ir.components[1].value = value;
    assert.equal(row(parseCsv(exportComponentsCsv(ir)), 'R1')[2], `'${value}`);
  });

test('guards Unicode formula prefixes without normalizing the exported text', () => {
  for (const value of ['\u200B=1+1', '\u0085@SUM(A1)', '＝1+1', '　＋1']) {
    const ir = load();
    ir.components[1].value = value;
    assert.equal(row(parseCsv(exportComponentsCsv(ir)), 'R1')[2], `'${value}`);
  }
});

test('leaves harmless user text untouched', () => {
  for (const value of ['1 kΩ', '10 µF', 'A=B', 'x-y', '  normal', "already'quoted"]) {
    const ir = load();
    ir.components[1].value = value;
    assert.equal(row(parseCsv(exportComponentsCsv(ir)), 'R1')[2], value);
  }
});

test('guards formula-like component ids and spice values', () => {
  const ir = load();
  ir.components[1].id = '=SUM(A1)';
  ir.components[1].spice_value = '-5';
  const record = row(parseCsv(exportComponentsCsv(ir)), "'=SUM(A1)");
  assert.equal(record[0], "'=SUM(A1)");
  assert.equal(record[3], "'-5");
  assert.equal(record[4], '{"1":"VIN","2":"VOUT"}');
});

for (const [label, value, raw] of [
  ['comma', '1 kΩ, 5%', '"1 kΩ, 5%"'],
  ['double quote', 'He said "hi"', '"He said ""hi"""'],
  ['line feed', 'line1\nline2', '"line1\nline2"'],
  ['carriage return', 'a\rb', '"a\rb"'],
  ['CRLF', 'a\r\nb', '"a\r\nb"'],
])
  test(`quotes ${label} without splitting the record`, () => {
    const ir = load();
    ir.components[1].value = value;
    const csv = exportComponentsCsv(ir);
    assert.ok(csv.includes(raw));
    const records = parseCsv(csv);
    assert.equal(records.length, 4);
    assert.equal(row(records, 'R1')[2], value);
  });

test('applies the formula guard before CSV quoting', () => {
  const ir = load();
  ir.components[1].value = '=A1,"x"';
  const csv = exportComponentsCsv(ir);
  assert.ok(csv.includes(`"'=A1,""x"""`));
  assert.equal(row(parseCsv(csv), 'R1')[2], '\'=A1,"x"');
});

test('keeps formula-like net names verbatim inside terminal JSON', () => {
  const ir = load();
  ir.nets['=VIN'] = {};
  ir.components[1].terminals = { 1: '=VIN', 2: 'GND' };
  assert.equal(row(parseCsv(exportComponentsCsv(ir)), 'R1')[4], '{"1":"=VIN","2":"GND"}');
});

test('rejects input that is not an IR object', () => {
  assert.throws(() => exportComponentsCsv(null), /expected object/);
  assert.throws(() => exportComponentsCsv({}), /Unsupported IR version/);
});

test('rejects duplicate component ids through lifecycle validation', () => {
  const ir = load();
  ir.components.push(structuredClone(ir.components[0]));
  assert.throws(
    () => exportComponentsCsv(ir),
    (error) =>
      error.code === 'IR_INVALID' &&
      error.details.some((detail) => detail.includes('duplicate component id')),
  );
});

test('rejects component ids containing the pin separator', () => {
  const ir = load();
  ir.components[1].id = 'R1.1';
  assert.throws(
    () => exportComponentsCsv(ir),
    (error) =>
      error.code === 'IR_INVALID' &&
      error.details.some((detail) => detail.includes('pin separator')),
  );
});

test('rejects schema-invalid component data', () => {
  const ir = load();
  ir.components[0].terminals['1'] = 10;
  assert.throws(
    () => exportComponentsCsv(ir),
    (error) => error.code === 'IR_INVALID',
  );
});

test('rejects unsafe JSON keys', () => {
  const ir = load();
  ir.nets = JSON.parse('{"__proto__":{}}');
  assert.throws(() => exportComponentsCsv(ir), /\$\.nets: unsafe object key __proto__/);
});

test('rejects ambiguous crossings without a linked uncertainty', () => {
  const ir = load('ambiguous-crossing');
  ir.uncertainties = [];
  assert.throws(
    () => exportComponentsCsv(ir),
    (error) => error.code === 'IR_UNCERTAINTY_MISSING',
  );
});

test('does not modify the input IR and accepts deeply frozen input', () => {
  const ir = deepFreeze(load());
  const snapshot = structuredClone(ir);
  const csv = exportComponentsCsv(ir);
  assert.ok(csv.includes('R1,passive.resistor'));
  assert.deepEqual(ir, snapshot);
});

test('exports only the header for an empty component table', () => {
  const ir = load();
  ir.components = [];
  assert.equal(exportComponentsCsv(ir), `${HEADER}\r\n`);
});

test('is deterministic across repeated calls', () => {
  const ir = load();
  assert.equal(exportComponentsCsv(ir), exportComponentsCsv(ir));
});
