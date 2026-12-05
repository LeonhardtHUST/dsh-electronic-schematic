import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import test from 'node:test';
import {
  REFERENCE_LEDGER as ledger,
  STANDARD_ROOT as root,
  parseReferenceLedger,
} from './standard-reference-ledger.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

// CI only checks the tracked ledger and its citations. It never needs a local PDF.
const references = () => parseReferenceLedger(read(ledger));

test('reject malformed, duplicate or escaping digest entries', () => {
  const digest = 'a'.repeat(64);
  const row = `${digest}  docs/standards/one.pdf`;
  assert.deepEqual([...parseReferenceLedger(`${row}\r\n`)], [['docs/standards/one.pdf', digest]]);
  for (const text of [
    '',
    `${row}\n${row}\n`,
    `${digest}  docs/standards/../escape.pdf`,
    `${digest}  /absolute.pdf`,
    `${row}\n\n`,
  ]) {
    assert.throws(() => parseReferenceLedger(text), { code: 'REFERENCE_LEDGER_INVALID' });
  }
});

test('standard references use only ignored local PDF paths and not the standards bytes', () => {
  const found = references();
  assert.equal(found.size, 14);
  for (const title of ['第6部分_电能的发生与转换', '第7部分_开关、控制和保护器件']) {
    assert.ok(found.has(`${root}GB-T 4728/电气简图用图形符号  ${title}.pdf`));
  }
  assert.ok(read('.gitignore').split(/\r?\n/u).includes(root));
  const pkg = JSON.parse(read('package.json'));
  assert.ok(!pkg.files.includes('docs') && !pkg.files.includes('docs/'));
  assert.ok(pkg.files.every((entry) => !entry.startsWith(root) && entry !== ledger));
});

test('each direct local PDF citation in the evidence index has a pinned byte reference', () => {
  const found = references();
  const indexed = [
    'docs/standards-audit/connection-lines.md',
    'docs/standards-audit/ieee-logic-symbols.md',
    'docs/standards-audit/licence.md',
    'docs/SYMBOL-AUDIT.md',
  ];
  let citations = 0;
  for (const document of indexed) {
    for (const [, href] of read(document).matchAll(
      /\]\(<((?:\.\.\/)?standards\/[^<>]+\.pdf)>\)/gu,
    )) {
      const path = posix.join(posix.dirname(document), href);
      assert.ok(found.has(path), `${document}: missing digest for ${path}`);
      citations++;
    }
  }
  assert.ok(citations >= indexed.length);
});
