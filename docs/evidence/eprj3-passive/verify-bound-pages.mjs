#!/usr/bin/env node
/** Verify fixed two-sheet output using sidecar readback, not the intermediate design. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { readBounded, readUniqueJson } from '../../../scripts/bounded-read.mjs';

const expected = {
  RootSheet: [
    { name: 'NET_1', flags: 1, pins: ['R1.1'] },
    { name: 'NET_4', flags: 0, pins: ['R1.2', 'R2.1'] },
    { name: 'REF', flags: 1, pins: ['R2.2'] },
  ],
  BranchSheet: [
    { name: 'NET_1', flags: 1, pins: ['R3.1'] },
    { name: 'NET_2', flags: 0, pins: ['R3.2', 'R4.1'] },
    { name: 'REF', flags: 1, pins: ['R4.2'] },
  ],
};
const name = 'dsh-flat-passive-fixture';
const order = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
try {
  assert.equal(process.argv.length, 3);
  const scratch = process.argv[2];
  const read = (file) => readUniqueJson(join(scratch, file), 64 * 1024, 'sidecar evidence');
  const { errors, warnings: formatWarnings } = read('validate.json');
  const { project, perSheet, pcb, warnings } = read('netlist.json');
  for (const rows of [errors, formatWarnings, warnings]) assert.deepEqual(rows, []);
  assert.equal(project.name, name);
  assert.equal(perSheet.length, 2);
  const sheets = Object.fromEntries(
    perSheet.map(({ schematic, sheet, netlist }) => {
      assert.equal(schematic, 'Schematic1');
      assert.deepEqual(netlist.unconnected, []);
      assert.equal(netlist.wireCount, 4);
      assert.equal(netlist.pinCount, 6);
      return [
        sheet,
        netlist.nets
          .map(({ name: net, flags, pins, auto }) => {
            assert.equal(auto, false);
            return { name: net, flags, pins: pins.map(({ ref, num }) => `${ref}.${num}`).sort() };
          })
          .sort(order),
      ];
    }),
  );
  assert.deepEqual(sheets, expected);
  assert.equal(pcb.length, 1);
  assert.deepEqual(pcb[0].netlist, { pads: [], nets: [] });
  const files = [
    `${name}.eprj3`,
    'sch/Schematic1/RootSheet.esch2',
    'sch/Schematic1/BranchSheet.esch2',
    'pcb/PCB1.epcb2',
  ];
  const sha256 = Object.fromEntries(
    files.map((file) => [
      file,
      createHash('sha256')
        .update(readBounded(join(scratch, 'project', file), 512 * 1024, 'project bytes'))
        .digest('hex'),
    ]),
  );
  console.log(
    JSON.stringify(
      {
        scope: 'two-sheet-sidecar-readback-no-client-union',
        sheets,
        format_errors: 0,
        format_warnings: 0,
        sha256,
      },
      null,
      2,
    ),
  );
} catch {
  console.error('FIXED_EPRJ3_BOUND_PAGES_READBACK_MISMATCH');
  process.exitCode = 1;
}
