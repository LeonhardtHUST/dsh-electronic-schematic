import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, normalize, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { execFileSync } from 'node:child_process';

const root = fileURLToPath(new URL('..', import.meta.url));
const inGitCheckout = () => {
  try {
    return (
      execFileSync('git', ['rev-parse', '--is-inside-work-tree'], {
        cwd: root,
        encoding: 'utf8',
      }).trim() === 'true'
    );
  } catch {
    return false;
  }
};
let files = [];
try {
  files = execFileSync('git', ['ls-files', 'README.md', 'PLAN.md', 'docs/*.md', 'docs/**/*.md'], {
    cwd: root,
    encoding: 'utf8',
  })
    .trim()
    .split('\n');
} catch {
  files = [];
}

// Relative Markdown links in the delivery documentation are traceability, not
// decoration: T01–T18 and every evidence boundary point at them.
// GitHub heading slug: lowercase, drop punctuation, then one hyphen per space.
const slug = (heading) =>
  heading
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N} -]/gu, '')
    .replace(/ /gu, '-');

const linkPattern = /\]\((?:<([^>]+)>|([^\s)]+))\)/gu;
const external = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/iu;
const linksOf = (file) => {
  const text = readFileSync(join(root, file), 'utf8');
  return [...text.matchAll(linkPattern)]
    .map((match) => match[1] ?? match[2])
    .filter((target) => !external.test(target) && !target.startsWith('#'));
};

test('every relative documentation link resolves inside the repository', (t) => {
  if (!inGitCheckout()) return t.skip('not a git checkout');
  let checked = 0;
  const rootPrefix = join(root, '');
  for (const file of files) {
    for (const target of linksOf(file)) {
      const path = decodeURI(target.split('#')[0]);
      if (!path) continue;
      const resolved = normalize(join(root, dirname(file), path));
      assert.ok(
        resolved === root || resolved.startsWith(rootPrefix),
        `${file}: link escapes the repository: ${target}`,
      );
      assert.doesNotMatch(target, /^\/|^[A-Za-z]:[\\/]/u, `${file}: absolute path ${target}`);
      assert.doesNotMatch(target, /(?:^|\/)node_modules\//u, `${file}: vendored path ${target}`);
      // The standards corpus and built archives are local, ignored artifacts:
      // CI checkouts do not have them, but tracking them would still be wrong.
      const localStandard = relative(join(root, 'docs/standards'), resolved);
      if (!localStandard.startsWith('..')) continue;
      if (/[\\/]\.dsh-install[\\/]/u.test(resolved)) {
        assert.doesNotMatch(target, /^\//u, `${file}: absolute archive path ${target}`);
        continue;
      }
      assert.ok(existsSync(resolved), `${file}: missing ${target}`);
      const anchor = target.split('#')[1];
      // Line anchors into test files drift silently and have already pointed at
      // unrelated assertions; link the file or a heading instead.
      if (anchor && /^L\d+/u.test(anchor) && /(?:^|\/)tests\//u.test(path))
        assert.fail(`${file}: use a file link, not a line anchor: ${target}`);
      // '#L12' line anchors are a GitHub file-view feature, not headings.
      if (anchor && /[^/]+\.(?:md)$/u.test(path) && !/^L\d+(?:-L\d+)?$/u.test(anchor)) {
        const headings = [...readFileSync(resolved, 'utf8').matchAll(/^#{1,6}\s+(.+)$/gmu)].map(
          ([, text]) => slug(text),
        );
        assert.ok(
          headings.includes(decodeURIComponent(anchor)),
          `${file}: missing anchor ${target}`,
        );
      }
      checked += 1;
    }
  }
  assert.ok(checked > 500, `expected the delivery docs to carry links, got ${checked}`);
});

test('documentation links never point at ignored local standard files as tracked evidence', (t) => {
  if (!inGitCheckout()) return t.skip('not a git checkout');
  const tracked = new Set(
    execFileSync('git', ['ls-files', 'docs/standards'], { cwd: root, encoding: 'utf8' })
      .trim()
      .split('\n')
      .filter(Boolean),
  );
  let standardLinks = 0;
  for (const file of files) {
    for (const target of linksOf(file)) {
      const path = decodeURI(target.split('#')[0]);
      const resolved = normalize(join(root, dirname(file), path));
      if (!relative(join(root, 'docs/standards'), resolved).startsWith('..')) {
        standardLinks += 1;
        assert.equal(
          tracked.has(relative(root, resolved).replaceAll(sep, '/')),
          false,
          `${file}: standards bytes must stay untracked: ${target}`,
        );
      }
    }
  }
  assert.ok(standardLinks > 0, 'standards citations should exist');
});
