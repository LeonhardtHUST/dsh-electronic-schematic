import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { parse } from 'yaml';

const ledgerUrl = new URL('../docs/ACCEPTANCE.md', import.meta.url);
const ledger = readFileSync(ledgerUrl, 'utf8').replaceAll('\r\n', '\n');
const contract = parse(
  readFileSync(new URL('../spec/delivery-v1.0/acceptance.yaml', import.meta.url), 'utf8'),
);

// Only the two fixed tables in this ledger, not a general Markdown parser.
function table(section) {
  const content = ledger.split(`\n## ${section}\n`)[1]?.split(/^#{1,6} /mu)[0];
  assert.ok(content, `section missing: ${section}`);
  return content
    .split(/\r?\n/u)
    .filter((line) => line.startsWith('|'))
    .slice(2) // header and separator
    .map((line) =>
      line
        .split(/(?<!\\)\|/u)
        .slice(1, -1)
        .map((cell) => cell.trim()),
    );
}

const localLinks = (text) =>
  [...text.matchAll(/\]\((?:<([^>]+)>|([^\s)]+))\)/gu)].map((match) => match[1] ?? match[2]);

// Consistency only: the ledger can reference records, not prove that the underlying tests ran.
test('acceptance ledger exactly tracks the immutable scenario IDs and status totals', () => {
  const rows = table('当前状态');
  const counts = new Map(contract.status_enum.map((status) => [status, 0]));
  assert.deepEqual(
    rows.map(([label]) => /^T\d{2}/u.exec(label)?.[0]),
    contract.tests.map(({ id }) => id),
  );
  for (const [label, status] of rows) {
    assert.ok(counts.has(status), `${label}: unknown status ${status}`);
    counts.set(status, counts.get(status) + 1);
  }
  const summary = ledger.split(/\r?\n/u).find((line) => line.startsWith('验收基线：'));
  assert.ok(summary, 'missing summary');
  const reported = [...summary.matchAll(/`([A-Z_]+)` (\d+)/gu)].map(([, status, count]) => [
    status,
    Number(count),
  ]);
  assert.equal(reported.length, counts.size);
  assert.deepEqual(new Map(reported), counts);
});

test('each acceptance row points to evidence and states its boundary or next step', () => {
  const commands = new Map(table('复现命令索引').map(([id, cmd]) => [id, cmd]));
  for (const row of table('当前状态')) {
    const [label, , evidence, boundary] = row;
    assert.equal(row.length, 4, `${label}: expected four columns`);
    assert.ok(evidence && boundary, `${label}: evidence and boundary must be explicit`);
    assert.doesNotMatch(boundary, /^同上/u, `${label}: record the scenario's own boundary`);
    const links = localLinks(evidence + ' ' + boundary).filter(
      (href) => !/^[a-z][a-z0-9+.-]*:/iu.test(href) && !href.startsWith('#'),
    );
    for (const href of links) {
      assert.ok(existsSync(new URL(href.split('#')[0], ledgerUrl)), `${label}: missing ${href}`);
    }
    const commandIds = /^(C\d+(?:\/C\d+)*)/u.exec(evidence)?.[1].split('/') ?? [];
    for (const command of commandIds) {
      assert.match(commands.get(command) ?? '', /^`vp /u, `${label}: unknown command ${command}`);
    }
    assert.ok(
      localLinks(evidence).some((href) => links.includes(href)) || commandIds.length,
      `${label}: missing evidence pointer`,
    );
  }
});
