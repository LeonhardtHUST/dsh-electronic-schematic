// Review-only raster: never added to a command or Reader attachment list.
const MAX_BYTES = 4 * 1024 * 1024;
const MAX_PIXELS = 8 * 1024 * 1024;
const PNG = [137, 80, 78, 71, 13, 10, 26, 10];

/** Inspect the PNG framing before the browser decodes it. No coordinate registration. */
export async function readReviewPng(file) {
  const invalid = () => {
    throw new Error('Invalid review PNG');
  };
  if (!Number.isSafeInteger(file?.size) || file.size < 45 || file.size > MAX_BYTES) invalid();
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length !== file.size || !PNG.every((item, i) => bytes[i] === item)) invalid();
  const view = new DataView(bytes.buffer);
  if (view.getUint32(8) !== 13 || view.getUint32(12) !== 0x49484452) invalid(); // IHDR
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  if (width < 1 || height < 1 || width > 4096 || height > 4096 || width * height > MAX_PIXELS)
    invalid();

  let idat = false;
  let count = 0;
  for (let offset = 8; offset + 12 <= bytes.length;) {
    if (++count > 4096) invalid();
    const size = view.getUint32(offset);
    const tag = view.getUint32(offset + 4);
    const next = offset + 12 + size;
    if (next > bytes.length) invalid();
    if (tag === 0x6163544c || tag === 0x6663544c || tag === 0x66644154) invalid(); // APNG
    if (tag === 0x49444154) idat = true; // IDAT
    if (tag === 0x49454e44) {
      // IEND
      if (size !== 0 || next !== bytes.length || !idat) invalid();
      return new Blob([bytes], { type: 'image/png' });
    }
    offset = next;
  }
  return invalid();
}
