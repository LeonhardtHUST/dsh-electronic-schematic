import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const commitlintConfig = require('../commitlint.config.cjs');
const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

const subjectHasHan = commitlintConfig.plugins[0].rules['subject-has-han'];

test('commitlint：中文 subject 通过', () => {
  assert.deepEqual(subjectHasHan({ subject: '添加原理图校验' }), [true]);
});

test('commitlint：纯英文 subject 被拒绝', () => {
  const [valid, message] = subjectHasHan({ subject: 'add schematic validation' });
  assert.equal(valid, false);
  assert.match(message, /汉字/u);
});

test('commitlint：空白 subject 被拒绝', () => {
  assert.equal(subjectHasHan({ subject: '   ' })[0], false);
  assert.equal(subjectHasHan({ subject: undefined })[0], false);
});

test('commitlint：继承 Angular convention 并启用汉字规则', () => {
  assert.ok(commitlintConfig.extends.includes('@commitlint/config-angular'));
  assert.deepEqual(commitlintConfig.rules['subject-has-han'], [2, 'always']);
});

test('manifest：ESM DSH bundle 的导出与 patch 约定', () => {
  assert.equal(manifest.version, '0.1.0');
  assert.equal(manifest.type, 'module');
  assert.equal(manifest.exports['.'], './index.js');
  assert.equal(manifest.exports['./client'], './dist/client.js');
  assert.equal(manifest.exports['./locale/*.json'], './locale/*.json');
  assert.equal(manifest.exports['./icon'], './icon.svg');
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml');
});

test('manifest：client 段与打包文件清单', () => {
  assert.equal(manifest.dsh.client.platform, 'web');
  assert.equal(manifest.dsh.client.immediately, true);
  assert.deepEqual(manifest.dsh.client.inject, [
    '@deepseek-ai/dsh-client-ui-layout',
    '@deepseek-ai/dsh-client-ui-sidebar',
    '@deepseek-ai/dsh-client-ui-session',
    '@deepseek-ai/dsh-client-locale',
    '@deepseek-ai/dsh-api-remotes',
  ]);
  assert.ok(manifest.files.includes('dist/client.js'));
});

test('manifest：只发布运行资产、插件详情和一张已许可的 Reader 样本', () => {
  assert.deepEqual(
    new Set(manifest.files),
    new Set([
      'index.js',
      'cordis.patch.yml',
      'dist/client.js',
      'locale/*.json',
      'icon.svg',
      'src',
      'spec/dsh-schematic-spec/examples',
      'spec/dsh-schematic-spec/prompts',
      'spec/dsh-schematic-spec/registry',
      'spec/dsh-schematic-spec/schema',
      'docs/DETAIL.md',
      'docs/standards-audit/glyph-records.yaml',
      'assets/reader-samples/reader-photo.png',
      'assets/reader-samples/SOURCE.md',
      'README.md',
      'LICENSE',
    ]),
  );
  for (const lang of ['en', 'zh']) {
    const locale = JSON.parse(readFileSync(new URL(`../locale/${lang}.json`, import.meta.url)));
    assert.ok(manifest.files.includes(locale.meta.detail));
  }
});

test('manifest：运行时依赖 ajv 与 yaml，工具链走 vite-plus', () => {
  assert.ok(manifest.dependencies.ajv);
  assert.ok(manifest.dependencies.yaml);
  assert.ok(manifest.devDependencies['vite-plus']);
  assert.ok(manifest.devDependencies['@commitlint/cli']);
  assert.ok(manifest.devDependencies['@commitlint/config-angular']);
});

test('manifest：test 脚本通过 vp 运行 node --test', () => {
  assert.match(manifest.scripts.test, /^vp exec node --test /u);
});

test('仓库钩子：commit-msg 脚本存在且调用 commitlint', () => {
  const hook = readFileSync(new URL('../.githooks/commit-msg', import.meta.url), 'utf8');
  assert.match(hook, /commitlint --edit/u);
});
