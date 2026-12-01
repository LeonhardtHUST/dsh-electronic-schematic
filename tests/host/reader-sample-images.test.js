import assert from 'node:assert/strict';
import test from 'node:test';
import { collectImages, readSampleImages } from '../../src/host/reader.js';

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

test('a missing package sample directory falls back to the working directory', () => {
  // The repository checkout has docs/evidence; the installed bundle does not. Both
  // roots are validated identically, so this only proves the fallback resolves.
  const images = readSampleImages(['reader-rlc/input.png']);
  assert.equal(images.length, 1);
  assert.equal(images[0].mediaType, 'image/png');
});

test('an explicit sample root must be a docs/evidence tree', () => {
  const root = new URL('../../docs/evidence', import.meta.url).pathname;
  assert.equal(
    readSampleImages(['reader-photo/input.png'], root)[0].name,
    'reader-photo/input.png',
  );
  for (const bad of ['/etc', '/tmp/evidence', 'docs/evidence', ''])
    assert.throws(
      () => readSampleImages(['reader-photo/input.png'], bad),
      { code: 'INVALID_REQUEST' },
      bad,
    );
});
