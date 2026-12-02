import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const evidence = new URL('../docs/evidence/opamp-backends/', import.meta.url);
const script = fileURLToPath(new URL('readback-opamp.mjs', evidence));
const read = (base, ext) => readFileSync(new URL(`${base}.${ext}`, evidence), 'utf8');
const run = (backend, svg) =>
  spawnSync(process.execPath, [script, backend, '-'], { input: svg, encoding: 'utf8' });

for (const backend of ['schemdraw', 'circuitikz']) {
  test(`${backend} op-amp archived receipts still reproduce`, () => {
    for (const wiring of ['inverting', 'noninverting']) {
      for (const display of ['show', 'hide']) {
        const base = `${backend}-${wiring}-${display}`;
        const result = spawnSync(
          process.execPath,
          [script, backend, fileURLToPath(new URL(`${base}.svg`, evidence))],
          { encoding: 'utf8' },
        );
        assert.equal(result.status, 0, result.stderr);
        assert.deepEqual(JSON.parse(result.stdout), JSON.parse(read(base, 'readback.json')));
      }
    }
  });

  test(`${backend} op-amp readback follows node-zero legend, not net name`, () => {
    const base = `${backend}-inverting-show`;
    const svg = read(base, 'svg');
    const marker = [...svg.matchAll(/<text\b[^>]*>[^]*?<\/text>/gu)]
      .map(([text]) => text)
      .find((text) =>
        text
          .replace(/<[^>]+>/gu, '')
          .trim()
          .startsWith('Reference'),
      );
    assert.ok(marker);
    const moved = svg.replace(marker, marker.replace('GND', 'VOUT'));
    const ok = run(backend, moved);
    assert.equal(ok.status, 0, ok.stderr);
    const { groups } = JSON.parse(ok.stdout);
    assert.deepEqual(
      groups.filter(({ referenceGround }) => referenceGround).flatMap(({ terminals }) => terminals),
      [
        ['U1', 'OUT'],
        ['RF', '1'],
      ],
    );
    for (const [changed, reason] of [
      [svg.replace(marker, ''), /exactly one reference ground legend/],
      [svg.replace(marker, marker + marker), /exactly one reference ground legend/],
      [svg.replace(marker, marker.replace('0):', '1):')), /invalid SPICE node 0 legend/],
      [svg.replace(marker, marker.replace('GND', 'MISSING')), /invalid SPICE node 0 legend/],
    ]) {
      const result = run(backend, changed);
      assert.equal(result.status, 1, result.stderr);
      assert.equal(result.stdout, '');
      assert.match(result.stderr, reason);
    }
  });
}
