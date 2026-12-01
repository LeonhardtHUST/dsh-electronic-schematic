import assert from 'node:assert/strict';
import test from 'node:test';
import { readSampleImages } from '../../src/host/reader.js';

test('the Host reads a fixed sample image from docs/evidence', () => {
  const images = readSampleImages(['reader-photo/input.png']);
  assert.equal(images.length, 1);
  assert.equal(images[0].type, 'image');
  assert.equal(images[0].mediaType, 'image/png');
  assert.equal(images[0].name, 'reader-photo/input.png');
  assert.ok(images[0].data.length > 1000);
  assert.equal(images[0].data, Buffer.from(images[0].data, 'base64').toString('base64'));
});

test('sample paths cannot escape docs/evidence or smuggle another type', () => {
  for (const bad of [
    ['../package.json'],
    ['/etc/passwd'],
    ['reader-photo/README.md'],
    ['missing.png'],
    [],
    [1],
    [
      'reader-photo/input.png',
      'reader-photo/input.png',
      'reader-photo/input.png',
      'reader-photo/input.png',
      'reader-photo/input.png',
    ],
  ]) {
    assert.throws(() => readSampleImages(bad), { code: 'INVALID_REQUEST' }, JSON.stringify(bad));
  }
  assert.deepEqual(readSampleImages(undefined), []);
});

test('options.images keeps its encoded-only contract', () => {
  const encoded = readSampleImages(['reader-photo/input.png'])[0];
  assert.deepEqual(Object.keys(encoded).sort(), ['data', 'mediaType', 'name', 'type']);
});
