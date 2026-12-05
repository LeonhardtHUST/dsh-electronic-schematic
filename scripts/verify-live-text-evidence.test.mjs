import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { compareTerminalReadback } from '../src/core/connectivity-readback.js';
import { parsePassiveText } from '../src/core/passive-text.js';
import { renderSchematic } from '../src/render/index.js';

const fixture = new URL('../tests/fixtures/rlc-series-parallel.txt', import.meta.url);
const proof = new URL('../docs/evidence/workbench-live-text/', import.meta.url);
const archived = (name) => readFileSync(new URL(name, proof));
const expectedGroups = [
  {
    referenceGround: false,
    terminals: [
      ['V1', '1'],
      ['R1', '1'],
    ],
  },
  {
    referenceGround: false,
    terminals: [
      ['R1', '2'],
      ['L1', '1'],
      ['C1', '1'],
    ],
  },
  {
    referenceGround: true,
    terminals: [
      ['V1', '2'],
      ['L1', '2'],
      ['C1', '2'],
    ],
  },
];
const sha256 = (data) => createHash('sha256').update(data).digest('hex');

test('fixed live Workbench RLC download retains the original IR bytes and terminal groups', () => {
  const download = archived('downloaded-ir.txt');
  assert.equal(
    sha256(download),
    '561aa7dfefe03a20375a10d51a079044124523d17bfd31017417918a81a16595',
  );
  assert.equal(compareTerminalReadback(JSON.parse(download), expectedGroups).matches, true);
  const offline = parsePassiveText(readFileSync(fixture, 'utf8'));
  assert.deepEqual(download, Buffer.from(JSON.stringify(offline, null, 2)));
});

for (const [backend, name, hash, format] of [
  [
    'circuitikz',
    'schematic.tex',
    'a8c8f9c22c581d073eb53ca82d05cfee46680925ea2ea65be869ff4fa51dfaac',
    'tex',
  ],
  [
    'schemdraw',
    'schematic.py.txt',
    'd191822bee29b70ea115f80306b69c48b75eb3d2b6f2ab9afe1056919a10fdf1',
    'py',
  ],
]) {
  test(`archived live Workbench ${backend} download is immutable and bounds current source drift`, () => {
    const artifact = archived(name);
    assert.equal(sha256(artifact), hash);
    const generated = renderSchematic(JSON.parse(archived('downloaded-ir.txt')), {
      preset: 'default',
      backend,
    });
    if (backend === 'circuitikz') {
      // Keep the historical download pinned. Allow only the two independent
      // voltage-polarity nodes replacing its previously in-path annotations.
      const prior = artifact.toString('utf8').split('\n');
      const inline =
        ' node[pos=0.25,above,font=\\small]{$+$} node[pos=0.75,above,font=\\small]{$-$}';
      const voltageRows = prior.filter((line) => line.includes(inline));
      assert.equal(voltageRows.length, 1);
      const [voltageRow] = voltageRows;
      assert.match(voltageRow, /\(0,0\) node\[left\]\{VIN\} to\[V,/u);
      const offset = prior.indexOf(voltageRow);
      prior.splice(
        offset,
        1,
        voltageRow.replace(inline, ''),
        '\\node[below,font=\\small] at (1,0) {$+$};',
        '\\node[below,font=\\small] at (3,0) {$-$};',
      );
      assert.deepEqual(Buffer.from(generated.source), Buffer.from(prior.join('\n')));
    } else {
      assert.deepEqual(artifact, Buffer.from(generated.source));
    }
    assert.equal(generated.format, format);
    assert.equal(generated.report.source_execution, 'not-executed');
    assert.equal(
      generated.report.topology_fingerprint,
      'aa9f3d33f00b818c3765bcf384bb26564817774a403a2c08364b7a2a120dd883',
    );
  });
}
