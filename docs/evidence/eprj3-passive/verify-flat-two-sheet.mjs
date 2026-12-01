#!/usr/bin/env node
/** Check a fixed offline sidecar readback against manually enumerated pin groups. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { readBounded, readUniqueJson } from '../../../scripts/bounded-read.mjs';

const projectName = 'dsh-passive-flat-two-sheet';
const expected = {
  LoadSheet: {
    BUS: { pins: ['L1.1', 'R2.1'], flags: 2 },
    RETURN_B: { pins: ['L1.2', 'R2.2'], flags: 0 },
  },
  SourceSheet: {
    BUS: { pins: ['C1.1', 'R1.1'], flags: 2 },
    REF_A: { pins: ['C1.2', 'R1.2'], flags: 1 },
  },
};
try {
  assert.equal(process.argv.length, 3);
  const root = process.argv[2];
  const netlist = readUniqueJson(join(root, 'netlist.json'), 64 * 1024, 'sidecar readback');
  const validation = readUniqueJson(join(root, 'validate.json'), 64 * 1024, 'format check');
  assert.equal(netlist.project.name, projectName);
  assert.deepEqual(netlist.warnings, []);
  assert.deepEqual(validation.errors, []);
  assert.deepEqual(validation.warnings, []);
  assert.equal(netlist.perSheet.length, 2);
  const sheets = Object.fromEntries(
    netlist.perSheet
      .map(({ schematic, sheet, netlist: page }) => {
        assert.equal(schematic, 'Schematic1');
        assert.deepEqual(page.unconnected, []);
        assert.equal(page.wireCount, 5);
        assert.equal(page.nets.length, 2);
        return [
          sheet,
          Object.fromEntries(
            page.nets.map(({ name, pins, flags, auto }) => {
              assert.equal(auto, false);
              return [name, { pins: pins.map(({ ref, num }) => `${ref}.${num}`).sort(), flags }];
            }),
          ),
        ];
      })
      .sort(([a], [b]) => a.localeCompare(b)),
  );
  assert.deepEqual(sheets, expected);
  assert.equal(netlist.pcb.length, 1);
  assert.deepEqual(netlist.pcb[0].netlist, { pads: [], nets: [] });
  const files = [
    `${projectName}.eprj3`,
    'sch/Schematic1/LoadSheet.esch2',
    'sch/Schematic1/SourceSheet.esch2',
    'pcb/PCB1.epcb2',
  ];
  const sha256 = Object.fromEntries(
    files.map((file) => [
      file,
      createHash('sha256')
        .update(readBounded(join(root, 'project', file), 512 * 1024, 'project artifact'))
        .digest('hex'),
    ]),
  );
  console.log(
    JSON.stringify(
      {
        scope: 'sidecar-per-sheet-not-live-client',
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
  console.error('FIXED_EPRJ3_TWO_SHEET_READBACK_MISMATCH');
  process.exitCode = 1;
}
