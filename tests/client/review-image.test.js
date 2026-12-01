import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { readReviewPng } from '../../src/client/review-image.js';

const original = () =>
  readFileSync(new URL('../../docs/evidence/reader-ambiguous-crossing/input.png', import.meta.url));

// An input name or MIME alone does not determine acceptance.
test('keeps a bounded PNG byte-for-byte as a local raster', async () => {
  const bytes = original();
  const png = await readReviewPng(new Blob([bytes]));
  assert.equal(png.type, 'image/png');
  assert.deepEqual(Buffer.from(await png.arrayBuffer()), bytes);
});

test('refuses oversized uploads before reading, oversized IHDR and animated or invalid framing', async () => {
  let reads = 0;
  await assert.rejects(
    readReviewPng({
      size: 4 * 1024 * 1024 + 1,
      arrayBuffer() {
        reads++;
      },
    }),
  );
  assert.equal(reads, 0);
  for (const alter of [
    (png) => {
      png[0] = 0;
      return png;
    },
    (png) => {
      png.writeUInt32BE(4097, 16);
      return png;
    },
    (png) => {
      png.writeUInt32BE(4096, 16);
      png.writeUInt32BE(4096, 20);
      return png;
    },
    (png) => {
      png.write('acTL', 37, 'ascii');
      return png;
    },
    (png) => png.subarray(0, png.length - 1),
    (png) => Buffer.concat([png, Buffer.of(0)]),
  ])
    await assert.rejects(readReviewPng(new Blob([alter(original())])), /Invalid review PNG/);
});
