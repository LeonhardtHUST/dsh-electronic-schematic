import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = fileURLToPath(new URL('..', import.meta.url));
const git = (args) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
const inGitCheckout = () => {
  try {
    return git(['rev-parse', '--is-inside-work-tree']).trim() === 'true';
  } catch {
    return false;
  }
};

// Windows checkouts previously produced CRLF text, which broke byte-bound
// archives and line-oriented fixtures only on CI. These checks pin the policy
// rather than one machine's working tree.
test('text is checked out with LF on every platform', (t) => {
  if (!inGitCheckout()) return t.skip('not a git checkout');
  const files = [
    'tests/fixtures/rlc-series-parallel.txt',
    'docs/evidence/reader-photo-run2/preview.svg',
    'docs/ACCEPTANCE.md',
  ];
  const lines = git(['check-attr', 'eol', '--', ...files])
    .trim()
    .split('\n');
  assert.equal(lines.length, files.length);
  for (const line of lines) assert.match(line, /: eol: lf$/u, line);
});

test('byte-bound archives keep their recorded bytes regardless of checkout', (t) => {
  if (!inGitCheckout()) return t.skip('not a git checkout');
  const files = [
    'docs/evidence/rlc-backends/circuitikz.diagram.svg',
    'docs/evidence/mixed-gates-source/circuitikz-default/diagram.svg',
    'docs/evidence/builtin-package-preview/sn74hc00-show.svg',
  ];
  for (const file of files) {
    const attr = git(['check-attr', 'text', '--', file]).trim();
    assert.match(attr, /: text: unset$/u, attr);
    // The committed blob must be the exact bytes the receipts were made from.
    const blob = execFileSync('git', ['cat-file', 'blob', `HEAD:${file}`], {
      cwd: root,
      maxBuffer: 8 * 1024 * 1024,
    });
    assert.equal(blob.includes(Buffer.from('\r\n')), false, `${file} blob contains CRLF`);
  }
});
