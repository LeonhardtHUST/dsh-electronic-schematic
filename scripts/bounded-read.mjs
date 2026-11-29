import { Buffer } from 'node:buffer';
import { closeSync, constants, fstatSync, lstatSync, openSync, readSync } from 'node:fs';
import { TextDecoder } from 'node:util';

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

/** UTF-8 JSON with explicit work bounds. Reject duplicate keys, including escaped equivalents. */
export function readUniqueJson(file, limit, role) {
  const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
    readBounded(file, limit, role),
  );
  const invalid = () => {
    throw new Error('Invalid or oversized JSON document');
  };
  const stack = [];
  let previous;
  let tokens = 0;
  for (const [token] of text.matchAll(/"(?:\\[\s\S]|[^"\\])*"|[{}[\]:,]|[^{}[\]:,"\s]+/g)) {
    if (++tokens > 120_000) invalid();
    if (token === '{' || token === '[') {
      stack.push(token === '{' ? new Set() : null);
      if (stack.length > 48) invalid();
    } else if (token === '}' || token === ']') {
      if (!stack.length) invalid();
      stack.pop();
    } else if (token === ':') {
      const keys = stack.at(-1);
      if (!keys || !previous?.startsWith('"')) invalid();
      const key = JSON.parse(previous);
      if (keys.has(key)) invalid();
      keys.add(key);
    }
    previous = token;
  }
  return JSON.parse(text);
}
