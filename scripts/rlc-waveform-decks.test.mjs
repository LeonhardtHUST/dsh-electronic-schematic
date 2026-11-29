import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { exportSpice } from '../src/core/spice.js';

const fixture = (name) => readFileSync(new URL(`../tests/fixtures/${name}`, import.meta.url));
const ir = JSON.parse(fixture('rlc-series-parallel.ir.json'));
const linesFromIR = exportSpice(ir).trimEnd().split('\n');
const experiments = [
  {
    mode: 'tran',
    hash: 'b69c71d6150b515a4f5e2efeb63f13af17989a7963173a9fff88048aedc847a5',
    source: 'PWL(0 0 10u 0 11u 10 500u 10)',
    analysis: 'tran 0.1u 500u 0 0.1u',
  },
  {
    mode: 'ac',
    hash: '54fb643d1d090482dd6f08edfd435ba1cdadbb41b3f98c382475388aeef2893b',
    source: 'DC 10 AC 1 0',
    analysis: 'ac lin 3 2516.460605 7549.381816',
  },
];

for (const { mode, hash, source, analysis } of experiments) {
  test(`${mode} review deck preserves the verified passive circuit and contains only the fixed experiment`, () => {
    const bytes = fixture(`rlc-waveform-${mode}.cir`);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), hash);
    assert.equal(linesFromIR[1], 'V1 VIN 0 DC 10');
    const reference = [
      `V1 VIN 0 ${source}`,
      ...linesFromIR.slice(2, -1),
      '.control',
      'set filetype=ascii',
      analysis,
      `write ${mode}.raw v(vin) v(vout)`,
      'quit',
      '.endc',
      '.end',
      '',
    ];
    const [title, ...deck] = bytes.toString('utf8').split('\n');
    assert.match(title, /^\* Fixed passive RLC /);
    assert.deepEqual(deck, reference);
  });
}
