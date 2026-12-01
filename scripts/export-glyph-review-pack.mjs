#!/usr/bin/env node
/**
 * Export a review pack for a human reviewer: our rendered SVG plus a checklist that
 * names the standard entry and page to open. It deliberately does not copy standard
 * figures; the reviewer reads those in the local, git-ignored corpus.
 *
 * The pack is written outside the repository only. It is review material, not evidence
 * that a glyph is verified.
 */
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderSchematic } from '../src/render/index.js';

const REPO = realpathSync(fileURLToPath(new URL('..', import.meta.url)));
const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../tests/fixtures/${name}`, import.meta.url), 'utf8'));

const CASES = [
  {
    file: 'rlc-default.svg',
    label: 'R1/C1/L1/V1 + 参考地',
    fixture: 'rlc-series-parallel.ir.json',
    options: { backend: 'svg', preset: 'default' },
    entries: [
      ['S00555', 'GB/T 4728.4—2018', '5', '电阻：矩形体、共轴引线、无极性'],
      ['S00567', 'GB/T 4728.4—2018', '9', '电容：两平行极板、引线止于极板'],
      ['S00583', 'GB/T 4728.4—2018', '12', '电感：半圆序列 + 引线'],
      ['S00200', 'GB/T 4728.2—2018', '59', '接地符号：线条构成、段长比例'],
      [
        'S00206',
        'GB/T 4728.2—2018（A00054）',
        '61',
        '理想电压源：圆+直线；极性为按 IEC 60375 的附加标记',
      ],
      [
        'S00205',
        'GB/T 4728.2—2018（A00054）',
        '61',
        '理想电流源：圆+直线；方向为按 IEC 60375 的附加标记',
      ],
    ],
  },
  {
    file: 'opamp-default.svg',
    label: 'U1 运算放大器',
    fixture: 'opamp-inverting.ir.json',
    options: { backend: 'svg', preset: 'default' },
    entries: [['S01782', 'GB/T 4728.13—2022', '22', '等边三角形轮廓、极性符号在体内']],
  },
  {
    file: 'gates-distinctive.svg',
    label: 'U1 AND / U2 OR（特征形）',
    fixture: 'mixed-gates.ir.json',
    options: { backend: 'svg', preset: 'default' },
    entries: [['S01566/S01567', 'GB/T 4728.12—2022', '54–55', 'A00348：特征形允许但不推荐']],
  },
  {
    file: 'gates-rectangular.svg',
    label: 'U1 AND / U2 OR（矩形 + 体内标记）',
    fixture: 'mixed-gates.ir.json',
    options: {
      backend: 'svg',
      preset: 'custom',
      category_overrides: {
        logic_basic: { system: 'IEC', standard: 'IEC 60617:2026 DB', style: 'rectangular' },
      },
    },
    entries: [
      ['S01566', 'GB/T 4728.12—2022', '54', 'OR：矩形轮廓 + ≥1（可用 1 代替）'],
      ['S01567', 'GB/T 4728.12—2022', '55', 'AND：矩形轮廓 + &（字形依据待定）'],
    ],
  },
];

function insideRepo(target) {
  const rel = relative(REPO, target);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

export function exportPack(outDir) {
  if (typeof outDir !== 'string' || outDir.trim() === '')
    throw Object.assign(new Error('output directory is required'), { code: 'USAGE' });
  const target = resolve(outDir);
  if (insideRepo(target))
    throw Object.assign(new Error('the review pack must be written outside the repository'), {
      code: 'OUTSIDE_REPO_ONLY',
    });
  mkdirSync(target, { recursive: true });
  const files = [];
  for (const item of CASES) {
    const rendered = renderSchematic(fixture(item.fixture), item.options);
    const path = join(target, item.file);
    writeFileSync(path, rendered.svg, { flag: 'wx' });
    files.push({ file: item.file, label: item.label, bytes: Buffer.byteLength(rendered.svg) });
  }
  const manifest = {
    schema_version: 'glyph-review-pack/1.0',
    scope: 'review-material-only-not-verification',
    runtime_release: false,
    note: '标准图形请在本机被忽略的 docs/standards/ 中按页查阅；本包不复制标准图片。',
    cases: CASES.map((item, index) => ({
      file: item.file,
      label: item.label,
      entries: item.entries.map(([symbol, standard, page, focus]) => ({
        symbol,
        standard,
        page,
        focus,
      })),
      bytes: files[index].bytes,
    })),
  };
  writeFileSync(join(target, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, {
    flag: 'wx',
  });
  writeFileSync(join(target, 'CHECKLIST.md'), checklist(manifest), { flag: 'wx' });
  return { dir: target, files: files.map(({ file }) => file), manifest };
}

function checklist(manifest) {
  const lines = [
    '# 图元复核清单（复核者填写）',
    '',
    '本包由脚本生成，只含我们自己的渲染结果。标准原件在本地被忽略的 `docs/standards/`。',
    '逐项核对后在此文件签名；任一项未通过就不要签，也不要修改 `glyph-records.yaml` 的 `reviewer`。',
    '',
    '复核者：______  日期：______  渲染源码摘要（`git rev-parse HEAD`）：______',
    '',
  ];
  for (const item of manifest.cases) {
    lines.push(`## ${item.label}（${item.file}）`, '');
    for (const entry of item.entries)
      lines.push(
        `- [ ] ${entry.standard} ${entry.symbol}（第 ${entry.page} 页）：${entry.focus} —— 与图上一致 / 不一致（说明）`,
      );
    lines.push('');
  }
  lines.push(
    '## 结论',
    '',
    '- [ ] 全部条目与图形一致，可进入实现摘要登记',
    '- [ ] 存在差异（列出）',
    '',
    '签名：______',
    '',
  );
  return lines.join('\n');
}

if (process.argv[1] && resolve(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    const index = process.argv.indexOf('--out');
    const out = index === -1 ? undefined : process.argv[index + 1];
    const result = exportPack(out);
    process.stdout.write(
      `${JSON.stringify({ dir: result.dir, files: result.files, runtime_release: false })}\n`,
    );
  } catch (error) {
    process.stderr.write(`export-glyph-review-pack: ${error?.code ?? 'INVALID_INPUT'}\n`);
    process.exitCode = 1;
  }
}
