import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parse } from 'yaml';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

test('documented glyph-record count matches the machine-readable file', () => {
  const records = parse(read('docs/standards-audit/glyph-records.yaml')).records.length;
  for (const doc of [
    'docs/standards-audit/README.md',
    'docs/SYMBOL-AUDIT.md',
    'docs/DELIVERY-HANDOFF.md',
  ]) {
    const text = read(doc);
    const mentioned = [...text.matchAll(/(\d+) 条/g)]
      .map(([, n]) => Number(n))
      .filter((n) => n > 5);
    assert.ok(
      mentioned.includes(records) || !mentioned.length,
      `${doc}: expected the record count ${records} to appear`,
    );
  }
});
