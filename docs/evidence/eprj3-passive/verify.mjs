import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { readBounded, readUniqueJson } from '../../../scripts/bounded-read.mjs';
import { toEprj3Design } from '../../../scripts/export-eprj3-design.mjs';

// The scratch project and CLI reports must already exist. Do not run an EDA process here.
const [dir, kind] = process.argv.slice(2);
assert.ok(
  dir &&
    ((process.argv.length === 3 && kind === undefined) ||
      (process.argv.length === 4 && kind === '--rlc')),
);
const rlc = kind === '--rlc';
const json = (name) => readUniqueJson(join(dir, name), 1024 * 1024, 'fixed EDA evidence');
const localBytes = (name) => readFileSync(new URL(name, import.meta.url));
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const artifact = (path) =>
  digest(readBounded(join(dir, 'project', path), 1024 * 1024, 'EDA artifact'));
const fixture = localBytes(rlc ? 'rlc-passive.ir.json' : 'passive.ir.json');
const footprints = localBytes(rlc ? 'rlc-passive.footprints.json' : 'footprints.json');
assert.deepEqual(json('design.json'), toEprj3Design(JSON.parse(fixture), JSON.parse(footprints)));
const readback = json('netlist.json');
const validation = json('validate.json');
assert.equal(validation.ok, true);
assert.deepEqual(validation.errors, []);
assert.deepEqual(validation.warnings, []);
assert.equal(readback.project.dir, resolve(dir, 'project'));
assert.equal(validation.dir, readback.project.dir);
assert.deepEqual(readback.warnings, []);
assert.equal(readback.perSheet.length, 1);
const [{ schematic, sheet, file, netlist }] = readback.perSheet;
assert.equal(schematic, 'Schematic1');
assert.equal(sheet, 'P1');
assert.equal(file, resolve(dir, 'project', 'sch/Schematic1/P1.esch2'));
assert.deepEqual(netlist.unconnected, []);
const groups = netlist.nets
  .map(({ name, pins, flags, auto }) => {
    assert.equal(auto, false);
    return { name, terminals: pins.map(({ ref, num }) => `${ref}.${num}`).sort(), flags };
  })
  .sort((a, b) => a.name.localeCompare(b.name));
// Hand-entered oracle, not a copy of the mapped design.json or the EDA netlist.
assert.deepEqual(
  groups,
  rlc
    ? [
        { name: 'MID', terminals: ['L1.1', 'R1.2'], flags: 0 },
        { name: 'REF', terminals: ['C1.2', 'R2.2'], flags: 1 },
        { name: 'VIN', terminals: ['R1.1', 'R2.1'], flags: 0 },
        { name: 'VOUT', terminals: ['C1.1', 'L1.2'], flags: 0 },
      ]
    : [
        { name: 'REF', terminals: ['C1.2', 'R2.2'], flags: 1 },
        { name: 'VIN', terminals: ['R1.1', 'R2.1'], flags: 0 },
        { name: 'VOUT', terminals: ['C1.1', 'R1.2'], flags: 0 },
      ],
);
assert.equal(netlist.pinCount, rlc ? 9 : 7); // component pins plus the REF marker
assert.equal(netlist.wireCount, rlc ? 16 : 12);
assert.equal(readback.pcb.length, 1);
assert.deepEqual(readback.pcb[0].netlist, { pads: [], nets: [] });
console.log(
  JSON.stringify(
    {
      schema_version: 'eprj3-passive-readback/0.1',
      scope: 'fixed-offline-project-netlist',
      format_gate: {
        ok: validation.ok,
        errors: validation.errors.length,
        warnings: validation.warnings.length,
        stats: validation.stats,
      },
      groups,
      schematic_pin_count_including_ref_marker: netlist.pinCount,
      wire_count: netlist.wireCount,
      pcb_stub: { pads: 0, nets: 0 },
      sha256: {
        ir: digest(fixture),
        footprints: digest(footprints),
        design: digest(readBounded(join(dir, 'design.json'), 64 * 1024, 'design')),
        index: artifact('dsh-passive-fixture.eprj3'),
        schematic: artifact('sch/Schematic1/P1.esch2'),
        pcb_stub: artifact('pcb/PCB1.epcb2'),
      },
    },
    null,
    2,
  ),
);
