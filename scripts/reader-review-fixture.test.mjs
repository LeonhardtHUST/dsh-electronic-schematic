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
    '3da659bcd87d641bd0855dda9d9457d97dbfed2d2280ecb44e75f6779a97af22',
  );
  assert.equal(
    createHash('sha256').update(plain).digest('hex'),
    '572104d88f51c830927fe1dc3aaf723717efbf0b4f03ae73c10edbdfbeffd336',
  );
  const continuousBridge = 'M90 157V94H226 C232 94 232 83 240 83 S248 94 254 94 H308';
  const interruptedVertical = 'M240 161V90 M240 76V51H398V159 M368 94H398';
  assert.ok(master.includes(continuousBridge) && master.includes(interruptedVertical));
  assert.equal(
    plain,
    master
      .replace(continuousBridge, 'M90 157V94H308')
      .replace(interruptedVertical, 'M240 161V51H398V159 M368 94H398'),
  );
  for (const svg of [master, plain]) {
    assert.doesNotMatch(svg, /stroke="#fff"|<mask\b|<clipPath\b/);
    assert.doesNotMatch(svg, /<circle\b[^>]*\bcx="240"\s+cy="(?:83|94)"/);
  }
});
