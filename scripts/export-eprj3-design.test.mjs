import assert from 'node:assert/strict';
import test from 'node:test';

import { toEprj3Design } from './export-eprj3-design.mjs';

const privateInput = 'PRIVATE_FIXTURE_PAYLOAD';

// Fixed electrical topology: R1 REF→INPUT, R2 INPUT→MID, C1 MID→REF.
// Explicit terminal numbering is intentionally not inferred from net names.
function fixture() {
  return {
    ir: {
      ir_version: 'schematic-ir/1.0',
      document_id: 'passive-triangle',
      read_status: 'born-digital',
      source: { kind: 'generated' },
      interpretation: {
        detected_families: ['GB/T'],
        crossing_convention: 'dot_plain',
        convention_verified: true,
      },
      components: [
        { id: 'R1', type: 'passive.resistor', value: '1 kΩ', terminals: { 1: 'REF', 2: 'INPUT' } },
        { id: 'R2', type: 'passive.resistor', value: '2 kΩ', terminals: { 1: 'INPUT', 2: 'MID' } },
        { id: 'C1', type: 'passive.capacitor', value: '100 nF', terminals: { 1: 'MID', 2: 'REF' } },
      ],
      nets: { INPUT: {}, MID: {}, REF: { spice_ground: true } },
      observations: { wires: [], crossings: [] },
      uncertainties: [],
    },
    footprints: { R1: 'R0603', R2: 'R0603', C1: 'C0603' },
  };
}

const expected = {
  name: 'dsh-passive-fixture',
  skipPcb: true,
  sheet: { schematic: 'Schematic1', name: 'P1' },
  powers: { REF: 'down' },
  parts: [
    { id: 'R1', symbol: 'RES', footprint: 'R0603', value: '1 kΩ', pins: { 1: 'REF', 2: 'INPUT' } },
    { id: 'R2', symbol: 'RES', footprint: 'R0603', value: '2 kΩ', pins: { 1: 'INPUT', 2: 'MID' } },
    { id: 'C1', symbol: 'CAP', footprint: 'C0603', value: '100 nF', pins: { 1: 'MID', 2: 'REF' } },
  ],
};

function renameNet(ir, previous, next) {
  ir.nets[next] = ir.nets[previous];
  delete ir.nets[previous];
  for (const { terminals } of ir.components) {
    for (const pin of Object.keys(terminals)) {
      if (terminals[pin] === previous) terminals[pin] = next;
    }
  }
}

function unsupported(ir, footprints) {
  assert.throws(
    () => toEprj3Design(ir, footprints),
    (error) => {
      assert.equal(error.code, 'EPRJ3_DESIGN_UNSUPPORTED');
      assert.ok(!String(error).includes(privateInput), 'error must not echo raw input');
      return true;
    },
  );
}

test('projects exactly one passive RC triangle without renaming its explicit reference net', () => {
  const { ir, footprints } = fixture();
  const before = structuredClone({ ir, footprints });
  assert.deepEqual(toEprj3Design(ir, footprints), expected);
  assert.deepEqual({ ir, footprints }, before);
});

test('maps an explicitly selected two-pin L0603 without swapping terminals or changing the IR', () => {
  const { ir, footprints } = fixture();
  Object.assign(ir.components[0], { id: 'L7', type: 'passive.inductor', value: '10 µH' });
  delete footprints.R1;
  footprints.L7 = 'L0603';
  const before = structuredClone({ ir, footprints });
  const design = toEprj3Design(ir, footprints);
  assert.deepEqual(design.parts[0], {
    id: 'L7',
    symbol: 'IND',
    footprint: 'L0603',
    value: '10 µH',
    pins: { 1: 'REF', 2: 'INPUT' },
  });
  assert.deepEqual({ ir, footprints }, before);
});

test('accepts explicit page one and passive class while preserving marked values and net names', () => {
  const { ir, footprints } = fixture();
  ir.source.page = 1;
  delete ir.uncertainties; // Optional in an otherwise determinate v1 IR.
  ir.components[2].device_class = 'passive';
  ir.components[2].value = '0.1 µF';
  renameNet(ir, 'MID', 'MID_1');
  const design = structuredClone(expected);
  design.parts[1].pins[2] = 'MID_1';
  design.parts[2].pins[1] = 'MID_1';
  design.parts[2].value = '0.1 µF';
  assert.deepEqual(toEprj3Design(ir, footprints), design);
});

const invalidCases = {
  'unsupported IR version': ({ ir }) => (ir.ir_version = privateInput),
  'missing read status': ({ ir }) => delete ir.read_status,
  'provisional read status': ({ ir }) => (ir.read_status = 'provisional'),
  'false-like non-array uncertainty state': ({ ir }) => (ir.uncertainties = false),
  'outstanding uncertainty': ({ ir }) => {
    ir.uncertainties.push({ target: 'R1', question: privateInput });
  },
  'missing crossing state': ({ ir }) => delete ir.observations.crossings,
  'ambiguous crossing': ({ ir }) => {
    ir.observations.wires.push({ id: 'WA' }, { id: 'WB' });
    ir.observations.crossings.push({
      id: 'X1',
      wire_a: 'WA',
      wire_b: 'WB',
      resolution: 'ambiguous',
      reason: privateInput,
    });
  },
  'multiple pages': ({ ir }) => (ir.pages = [{ id: 'P1' }, { id: 'P2' }]),
  'source page other than the sole allowed page': ({ ir }) => (ir.source.page = 2),
  'non-RLC component': ({ ir }) => (ir.components[0].type = 'energy.dc_voltage_source'),
  'inductor with a resistor reference': ({ ir, footprints }) => {
    ir.components[0].type = 'passive.inductor';
    footprints.R1 = 'L0603';
  },
  'inductor with a nominally similar resistor footprint': ({ ir, footprints }) => {
    ir.components[0].id = 'L1';
    ir.components[0].type = 'passive.inductor';
    delete footprints.R1;
    footprints.L1 = 'R0603';
  },
  'duplicate reference designator': ({ ir }) => (ir.components[1].id = 'R1'),
  'lowercase reference designator': ({ ir, footprints }) => {
    ir.components[0].id = 'r1';
    footprints.r1 = footprints.R1;
    delete footprints.R1;
  },
  'wrong reference prefix for component type': ({ ir, footprints }) => {
    ir.components[0].id = 'C2';
    footprints.C2 = footprints.R1;
    delete footprints.R1;
  },
  'non-numeric reference suffix': ({ ir, footprints }) => {
    ir.components[0].id = privateInput;
    footprints[privateInput] = footprints.R1;
    delete footprints.R1;
  },
  'missing component value': ({ ir }) => delete ir.components[0].value,
  'numeric component value': ({ ir }) => (ir.components[0].value = 1000),
  'blank component value': ({ ir }) => (ir.components[0].value = ' '),
  'multiline component value': ({ ir }) => (ir.components[0].value = `1 kΩ\n${privateInput}`),
  'missing physical terminal': ({ ir }) => delete ir.components[0].terminals[2],
  'extra physical terminal': ({ ir }) => (ir.components[0].terminals[3] = 'MID'),
  'unconnected terminal': ({ ir }) => (ir.components[0].terminals[1] = null),
  'non-string terminal net': ({ ir }) => (ir.components[0].terminals[1] = 0),
  'undeclared terminal net': ({ ir }) => (ir.components[0].terminals[1] = privateInput),
  'unobserved terminal despite assignment': ({ ir }) => (ir.components[0].pins_unobserved = ['1']),
  'pinout metadata': ({ ir }) => (ir.components[0].pinout = { 1: '2', 2: '1' }),
  'model metadata': ({ ir }) => (ir.components[0].model = { name: privateInput }),
  'SPICE value metadata': ({ ir }) => (ir.components[0].spice_value = '1k'),
  'package metadata despite explicit footprint mapping': ({ ir }) =>
    (ir.components[0].package = 'R0603'),
  'power terminal metadata': ({ ir }) => (ir.components[0].power_terminals = { VCC: 'INPUT' }),
  'ground name without explicit ground state': ({ ir }) => {
    renameNet(ir, 'REF', 'GND');
    delete ir.nets.GND.spice_ground;
  },
  'multiple explicit grounds': ({ ir }) => (ir.nets.INPUT.spice_ground = true),
  'non-boolean ground state': ({ ir }) => (ir.nets.REF.spice_ground = 'true'),
  'lowercase net name': ({ ir }) => renameNet(ir, 'INPUT', 'input'),
  'trailing line break in net name': ({ ir }) => renameNet(ir, 'INPUT', 'INPUT\n'),
  'overlong net name': ({ ir }) => renameNet(ir, 'INPUT', 'A'.repeat(33)),
  'unsafe net name': ({ ir }) => renameNet(ir, 'INPUT', `BAD.${privateInput}`),
  'reserved NC name': ({ ir }) => renameNet(ir, 'INPUT', 'NC'),
  'reserved 0 reference': ({ ir }) => renameNet(ir, 'REF', '0'),
  'singleton net': ({ ir }) => (ir.components[1].terminals[1] = 'MID'),
  'unused declared net': ({ ir }) => (ir.nets.EXTRA = {}),
  'missing footprint entry': ({ footprints }) => delete footprints.R1,
  'unknown footprint entry key': ({ footprints }) => (footprints[privateInput] = 'R0603'),
  'non-whitelisted physical package': ({ footprints }) => (footprints.R1 = privateInput),
  'valid package for wrong part type': ({ footprints }) => (footprints.R1 = 'C0603'),
  'non-string footprint value': ({ footprints }) => (footprints.C1 = ['C0603']),
};

for (const [scenario, mutate] of Object.entries(invalidCases)) {
  test(`rejects ${scenario}`, () => {
    const input = fixture();
    mutate(input);
    unsupported(input.ir, input.footprints);
  });
}

test('rejects wrong top-level argument types', () => {
  const { ir, footprints } = fixture();
  for (const value of [undefined, null, [], privateInput]) {
    unsupported(value, footprints);
    unsupported(ir, value);
  }
});
