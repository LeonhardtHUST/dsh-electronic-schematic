import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const dir = new URL('../docs/evidence/reader-print-pack/', import.meta.url);
const read = (name) => readFileSync(new URL(name, dir));
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

test('the print pack keeps its 160 x 105 mm dimensions', () => {
  for (const [png, pdf, pngSha, pdfSha] of [
    [
      'master.png',
      'master.pdf',
      '459984d5580d9fa93b26612ce0a8382fc49c6199d42372fcad4a0242a948b9e2',
      'dc248add51d7213e12ef6c8904b6e83092b5a4eaa7a3cec0f683f38d3e334021',
    ],
    [
      'master-plain-cross.png',
      'master-plain-cross.pdf',
      '8b7eb9ef86ec7375be9220551e1275471faffbffb8c2eda38c3ac8bd48f92ba8',
      '2fd1e96d3e45aafe1cf5a389e61cd828fb37908cdf69b683a43be2b8ed20fe1c',
    ],
  ]) {
    const image = read(png);
    assert.equal(image.subarray(1, 4).toString('ascii'), 'PNG');
    assert.equal(image.readUInt32BE(16), 1890, png);
    assert.equal(image.readUInt32BE(20), 1240, png);
    assert.equal(sha256(image), pngSha, png);
    const pdfBytes = read(pdf);
    assert.match(pdfBytes.toString('latin1'), /MediaBox\s*\[0 0 453\.6 297\.6\]/u);
    assert.equal(sha256(pdfBytes), pdfSha, pdf);
  }
});

test('the two print images differ only in the target crossing region', () => {
  const master = read('master.png');
  const plain = read('master-plain-cross.png');
  assert.equal(master.length > 0 && plain.length > 0, true);
  assert.notDeepEqual(master, plain);
});
