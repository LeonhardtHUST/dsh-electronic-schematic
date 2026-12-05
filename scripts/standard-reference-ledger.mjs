import { posix } from 'node:path';

export const STANDARD_ROOT = 'docs/standards/';
export const REFERENCE_LEDGER = 'docs/standards-audit/reference-files.sha256';

/** Parse the committed metadata, not the referenced PDF files. */
export function parseReferenceLedger(text) {
  const entries = new Map();
  for (const line of text.replace(/\r?\n$/u, '').split(/\r?\n/u)) {
    const match = /^([a-f0-9]{64}) {2}(docs\/standards\/[^\\\p{Cc}]+\.pdf)$/u.exec(line);
    const path = match?.[2];
    if (!path || posix.normalize(path) !== path || entries.has(path)) {
      throw Object.assign(new Error('Invalid standards reference ledger.'), {
        code: 'REFERENCE_LEDGER_INVALID',
      });
    }
    entries.set(path, match[1]);
  }
  return entries;
}
