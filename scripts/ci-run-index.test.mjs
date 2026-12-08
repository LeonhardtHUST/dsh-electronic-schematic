import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = fileURLToPath(new URL('..', import.meta.url));
const ledgerPath = join(root, 'docs/CHECKPOINT-CI.md');
const ledger = readFileSync(ledgerPath, 'utf8').replaceAll('\r\n', '\n');

const RUN_ID = /\b4\d{10}\b/gu;
const COMMIT = /^[0-9a-f]{7,40}$/u;
const BLOB = /^[0-9a-f]{12}$/u;

function tableSection(title) {
  const start = ledger.indexOf(`## ${title}`);
  if (start === -1) return '';
  const rest = ledger.slice(start + title.length + 3);
  const end = rest.search(/^## /mu);
  return end === -1 ? rest : rest.slice(0, end);
}

const rows = tableSection('已观察的运行')
  .split('\n')
  .filter((line) => line.startsWith('|'))
  .slice(2)
  .map((line) =>
    line
      .split(/(?<!\\)\|/u)
      .slice(1, -1)
      .map((cell) => cell.trim()),
  );

const ledgerRuns = new Map();
for (const [runCell, commitCell, blobCell, resultCell] of rows) {
  const runId = RUN_ID.exec(runCell)?.[0];
  RUN_ID.lastIndex = 0;
  const commit = /`([^`]+)`/u.exec(commitCell)?.[1];
  const blob = /`([^`]+)`/u.exec(blobCell)?.[1];
  assert.ok(runId, `run id missing: ${runCell}`);
  assert.match(commit ?? '', COMMIT, `commit invalid for ${runId}`);
  assert.match(blob ?? '', BLOB, `workflow blob invalid for ${runId}`);
  assert.match(resultCell, /^(?:success|failure)/u, `result invalid for ${runId}`);
  ledgerRuns.set(runId, { commit, blob, result: resultCell });
}

const unverified = new Set(
  [...tableSection('未验证运行').matchAll(RUN_ID)].map((match) => match[0]),
);

function markdownFiles(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...markdownFiles(path));
    else if (entry.name.endsWith('.md')) files.push(path);
  }
  return files;
}

const docs = markdownFiles(join(root, 'docs')).map((path) =>
  readFileSync(path, 'utf8').replaceAll('\r\n', '\n'),
);

test('every CI run referenced by the docs is in the ledger or the unverified list', () => {
  assert.ok(ledgerRuns.size >= 15, `expected a populated CI ledger, got ${ledgerRuns.size}`);
  const referenced = new Set();
  for (const text of docs) for (const match of text.matchAll(RUN_ID)) referenced.add(match[0]);
  assert.ok(referenced.size > 0, 'expected at least one referenced run');
  for (const id of referenced) {
    assert.ok(
      ledgerRuns.has(id) || unverified.has(id),
      `run ${id} is referenced in docs but absent from CHECKPOINT-CI.md`,
    );
  }
  const head = ledgerRuns.get('47817459237');
  assert.ok(head, 'the audited HEAD run 47817459237 must be in the ledger');
  assert.equal(head.commit, '656ea6f');
  assert.match(head.result, /^success/u);
});

test('each ledger commit and workflow blob resolves in a full git checkout', (t) => {
  if (!existsSync(join(root, '.git'))) return t.skip('not a git checkout');
  const git = (args) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 }).trim();
  if (git(['rev-parse', '--is-shallow-repository']) === 'true')
    return t.skip('shallow checkout does not contain the ledger history');
  for (const [runId, { commit, blob }] of ledgerRuns) {
    assert.doesNotThrow(() => git(['cat-file', '-e', `${commit}^{commit}`]), `${runId} commit`);
    assert.doesNotThrow(
      () => git(['merge-base', '--is-ancestor', commit, 'HEAD']),
      `${runId} commit is not an ancestor of HEAD`,
    );
    assert.doesNotThrow(() => git(['cat-file', '-e', blob]), `${runId} workflow blob`);
    const workflow = git(['rev-parse', `${commit}:.github/workflows/ci.yml`]);
    assert.ok(workflow.startsWith(blob), `${runId} workflow blob mismatch: ${workflow}`);
  }
});
