import { Buffer } from 'node:buffer';
import { closeSync, constants, fstatSync, lstatSync, openSync, readSync } from 'node:fs';

export function readBounded(file, limit, role) {
  const invalid = () => new Error(`${role} must be a nonempty regular file within ${limit} bytes`);
  const eligible = (stat) => stat.isFile() && stat.size > 0 && stat.size <= limit;
  if (!eligible(lstatSync(file))) throw invalid();
  const fd = openSync(
    file,
    constants.O_RDONLY | (constants.O_NONBLOCK ?? 0) | (constants.O_NOFOLLOW ?? 0),
  );
  try {
    const stat = fstatSync(fd);
    if (!eligible(stat)) throw invalid();
    const bytes = Buffer.alloc(stat.size + 1);
    let offset = 0;
    while (offset < bytes.length) {
      const n = readSync(fd, bytes, offset, bytes.length - offset, null);
      if (n === 0) break;
      offset += n;
    }
    if (offset !== stat.size) throw new Error(`${role} changed length during read`);
    return bytes.subarray(0, offset);
  } finally {
    closeSync(fd);
  }
}
