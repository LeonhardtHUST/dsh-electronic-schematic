import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { collectImages, readSampleImages } from '../../src/host/reader.js';

test('the Host serves the exact bundled byte copy of the evidence photo', () => {
  const images = readSampleImages(['reader-photo/input.png']);
  assert.equal(images.length, 1);
  assert.equal(images[0].type, 'image');
  assert.equal(images[0].mediaType, 'image/png');
  assert.equal(images[0].name, 'reader-photo/input.png');
  assert.deepEqual(
    Buffer.from(images[0].data, 'base64'),
    readFileSync(new URL('../../docs/evidence/reader-photo/input.png', import.meta.url)),
  );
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

test('collectImages sends host samples through admission', async () => {
  const calls = [];
  const ctx = {
    attachments: {
      imageLimits: { maxImagesPerMessage: 4 },
      admitPromptContent: async (images) => {
        calls.push(images.length);
        return images.map((_, index) => ({
          type: 'image',
          attachment: { attachmentId: `a${index}`, mediaType: 'image/png' },
        }));
      },
    },
  };
  const result = await collectImages(
    ctx,
    undefined,
    { image_paths: ['reader-photo/input.png'] },
    4,
  );
  assert.equal(result.length, 1);
  assert.equal(result[0].attachment.attachmentId, 'a0');
  assert.deepEqual(calls, [1]);
});

test('a sample path and encoded images are both admitted', async () => {
  const ctx = {
    attachments: {
      imageLimits: { maxImagesPerMessage: 4 },
      admitPromptContent: async (images) =>
        images.map((_, index) => ({
          type: 'image',
          attachment: { attachmentId: `b${index}`, mediaType: 'image/png' },
        })),
    },
  };
  const encoded = { type: 'image', mediaType: 'image/png', data: 'AAAA', name: 'x.png' };
  const result = await collectImages(
    ctx,
    undefined,
    { image_paths: ['reader-photo/input.png'], images: [encoded] },
    4,
  );
  assert.deepEqual(
    result.map(({ attachment }) => attachment.attachmentId),
    ['b0', 'b1'],
  );
});

test('only the exact public photo ID is accepted, not another existing PNG, a path alias, or duplicates', () => {
  for (const bad of [
    ['reader-rlc/input.png'],
    ['./reader-photo/input.png'],
    ['reader-photo/../reader-photo/input.png'],
    ['reader-photo/input.png', 'reader-photo/input.png'],
  ]) {
    assert.throws(() => readSampleImages(bad), { code: 'INVALID_REQUEST' });
  }
});
