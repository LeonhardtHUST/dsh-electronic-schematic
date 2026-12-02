import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const readFixture = (name) =>
  readFileSync(new URL(`../docs/evidence/reader-review-fixture/${name}`, import.meta.url), 'utf8');

test('the paper control changes only the bridge crossing, not the RLC labels or other joints', () => {
  const master = readFixture('master.svg');
  const plain = readFixture('master-plain-cross.svg');
  assert.equal(
    createHash('sha256').update(master).digest('hex'),
    '361ce5b042ed20b2f8af79e1bdada67191113b9cb6a1737e3c41b8aa8d5db769',
  );
  const splitHorizontal = 'M90 157V94H229 M251 94H308';
  const continuousHorizontal = 'M90 157V94H308';
  const bridgeLines = [
    '  <path d="M229 94a11 11 0 0 1 22 0" stroke="#fff" stroke-width="8" fill="none"/>',
    '  <path d="M229 94a11 11 0 0 1 22 0" stroke="#000" stroke-width="2.3" fill="none"/>',
  ].join('\n');
  assert.ok(master.includes(splitHorizontal) && master.includes(bridgeLines));
  assert.equal(
    plain,
    master.replace(splitHorizontal, continuousHorizontal).replace(`${bridgeLines}\n`, ''),
  );
  assert.match(plain, /d="M240 161V51H398V159 M368 94H398"/);
  assert.doesNotMatch(plain, /<circle\b[^>]*\bcx="240"\s+cy="94"/);
});
