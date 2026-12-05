#!/usr/bin/env node
/**
 * Export a review pack for a human reviewer: our rendered SVG plus a checklist that
 * names the standard entry and page to open. It deliberately does not copy standard
 * figures; the reviewer reads those in the local, git-ignored corpus.
 *
 * The pack is written outside the repository only. It is review material, not evidence
 * that a glyph is verified.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, opendirSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseUniqueJson } from '../src/core/json-text.js';
import { renderSchematic } from '../src/render/index.js';
import { readBounded } from './bounded-read.mjs';
import {
  REFERENCE_LEDGER,
  STANDARD_ROOT,
  parseReferenceLedger,
} from './standard-reference-ledger.mjs';
import {
  REVIEW_PACK_FILES,
  REVIEW_PACK_SCHEMA,
  REVIEW_PACK_SCOPE,
} from './glyph-review-pack-format.mjs';

const REPO = realpathSync(fileURLToPath(new URL('..', import.meta.url)));
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');

const CASES = [
  {
    file: REVIEW_PACK_FILES.rlc,
    label: 'R1/C1/L1/V1（节点 0 只有文字，不评核接地图形）',
    fixture: 'rlc-series-parallel.ir.json',
    options: { backend: 'svg', preset: 'default' },
    entries: [
      [
        'S00555',
        'GB/T 4728.4—2018',
        '5',
        '电阻：矩形体、共轴引线、无极性',
        [['R1', 'passive.resistor.rect']],
      ],
      [
        'S00567',
        'GB/T 4728.4—2018',
        '8–9',
        '电容：两平行极板、引线止于极板',
        [['C1', 'passive.capacitor.plates']],
      ],
      [
        'S00583',
        'GB/T 4728.4—2018',
        '12',
        '线圈：印刷 8 页首条 S00583 的半圆序列，原图未画外引线；候选引线另核，不借用同页 S00585 的磁芯线或下折端线',
        [['L1', 'passive.inductor.semicircles']],
      ],
      [
        'S00206',
        'GB/T 4728.2—2018',
        '61',
        '理想电压源：印刷 57 页中部的圆及同轴直径，不借用上方 S00205 的横向直径；不据此认定极性标记',
        [['V1', 'power.dc-voltage-source.circle']],
      ],
    ],
  },
  {
    file: REVIEW_PACK_FILES.opamp,
    label: 'U1 运算放大器',
    fixture: 'opamp-inverting.ir.json',
    options: { backend: 'svg', preset: 'default' },
    entries: [
      [
        'S01782',
        'GB/T 4728.13—2022',
        '22',
        '原图为矩形，内置为三角；只对照输入极性标记和布局，不认定轮廓等同',
        [['U1', 'analog.opamp.triangle']],
      ],
    ],
  },
  {
    file: REVIEW_PACK_FILES.distinctiveGates,
    label: 'U1 AND / U2 OR（特征形）',
    fixture: 'mixed-gates.ir.json',
    options: { backend: 'svg', preset: 'default' },
    entries: [
      [
        'A00348',
        'GB/T 4728.12—2022',
        '205',
        '特征形仅作非首选替代的用法对照；不据此核验 IEEE 字形',
        [
          ['U1', 'logic.and.distinctive', 'distinctive-shape'],
          ['U2', 'logic.or.distinctive', 'distinctive-shape'],
        ],
      ],
    ],
  },
  {
    file: REVIEW_PACK_FILES.rectangularGates,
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
      [
        'S01566',
        'IEC 60617:2025-06-03 快照',
        '1259',
        'OR：矩形轮廓 + ≥1；无歧义时可用 1',
        [['U2', 'logic.or.rectangular', 'rectangular']],
      ],
      [
        'S01567',
        'IEC 60617:2025-06-03 快照',
        '1260',
        'AND：矩形轮廓 + &；不据小图审定字号或间距',
        [['U1', 'logic.and.rectangular', 'rectangular']],
      ],
    ],
  },
];

function requireOutsideRepo(target) {
  const rel = relative(REPO, target);
  if (!isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${sep}`))
    throw Object.assign(new Error('the review pack must be written outside the repository'), {
      code: 'OUTSIDE_REPO_ONLY',
    });
}

// Resolve links in the existing prefix before creating any missing directories.
function prospectiveRealpath(target) {
  try {
    return realpathSync(target);
  } catch (error) {
    const parent = dirname(target);
    if (error.code !== 'ENOENT' || parent === target) throw error;
    return join(prospectiveRealpath(parent), basename(target));
  }
}

// Only the checklist's two spelling conventions are equivalent to report IDs.
const editionKey = (standard) =>
  standard
    .replace(/^GB\/T (4728\.\d+)—(\d{4})$/u, 'GB/T $1-$2')
    .replace(/^(IEC 60617:\d{4}-\d{2}-\d{2}) 快照$/u, '$1 snapshot');

export function reviewEntry([symbol, standard, page, focus, references], report) {
  const candidates = references.map(([designator, audit_record_id, shape]) => {
    const row = report.components.find((component) => component.id === designator);
    if (!row?.audit_records?.includes(audit_record_id) || (shape && row.logic_shape !== shape)) {
      throw Object.assign(
        new Error(`${designator}: review record does not describe the candidate`),
        {
          code: 'REVIEW_RECORD_MISMATCH',
        },
      );
    }
    return {
      designator,
      audit_record_id,
      relationship:
        row.symbol_origin?.symbol_identifier === symbol &&
        row.symbol_origin.standard === editionKey(standard)
          ? 'candidate-reference'
          : 'comparison-only',
    };
  });
  return { symbol, standard, page, focus, candidates };
}

const referenceFilesByEdition = new Map([
  [
    'GB/T 4728.2-2018',
    'GB-T 4728/电气简图用图形符号  第2部分_符号要素、限定符号和其他常用符号.pdf',
  ],
  ['GB/T 4728.4-2018', 'GB-T 4728/电气简图用图形符号  第4部分_基本无源元件.pdf'],
  ['GB/T 4728.12-2022', 'GB-T 4728/电气简图用图形符号  第12部分_二进制逻辑元件.pdf'],
  ['GB/T 4728.13-2022', 'GB-T 4728/电气简图用图形符号  第13部分_模拟元件.pdf'],
  [
    'IEC 60617:2025-06-03 snapshot',
    'IEC 60617 Snapshot_2025-06-03 Graphical symbols for diagrams.pdf',
  ],
]);

function referenceDocument(standard, ledger) {
  const file = referenceFilesByEdition.get(editionKey(standard));
  const path = file && `${STANDARD_ROOT}${file}`;
  const sha256 = ledger.get(path);
  if (!sha256) {
    throw Object.assign(new Error('Review reference not found in the standards ledger.'), {
      code: 'REVIEW_REFERENCE_MISSING',
    });
  }
  // This copies recorded metadata only and never opens the original.
  return { path, sha256 };
}

/** Render only fixed local cases in memory; no pack or PDF is read or written. */
export function prepareGlyphReviewPack() {
  const ledgerBytes = readBounded(
    new URL(`../${REFERENCE_LEDGER}`, import.meta.url),
    64 * 1024,
    'standards ledger',
  );
  const ledger = parseReferenceLedger(utf8.decode(ledgerBytes));
  // Both gate styles must use the same fixture bytes within one pack, even
  // if another process edits the checkout while preparing an export.
  const fixtures = new Map();
  const prepared = CASES.map((item) => {
    const fixture = `tests/fixtures/${item.fixture}`;
    if (!fixtures.has(fixture)) {
      const bytes = readBounded(new URL(`../${fixture}`, import.meta.url), 512 * 1024, 'review IR');
      fixtures.set(fixture, {
        metadata: { fixture, bytes: bytes.length, sha256: digest(bytes) },
        ir: parseUniqueJson(utf8.decode(bytes)),
      });
    }
    const { metadata, ir } = fixtures.get(fixture);
    const options = structuredClone(item.options);
    const { svg, report } = renderSchematic(ir, options);
    const payload = Buffer.from(svg, 'utf8');
    return {
      payload,
      metadata: {
        file: item.file,
        label: item.label,
        input: { ...metadata, render_options: options },
        entries: item.entries.map((entry) => ({
          ...reviewEntry(entry, report),
          reference_document: referenceDocument(entry[1], ledger),
        })),
        bytes: payload.length,
        sha256: digest(payload),
      },
    };
  });
  const manifest = {
    schema_version: REVIEW_PACK_SCHEMA,
    scope: REVIEW_PACK_SCOPE,
    runtime_release: false,
    reference_ledger_sha256: digest(ledgerBytes),
    note: '标准引用的摘要取自随仓库维护的原件字节清单；未打开 PDF、未验证本机原件或许可。',
    cases: prepared.map(({ metadata }) => metadata),
  };
  const manifestBytes = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  return { prepared, manifest, manifestBytes, manifest_sha256: digest(manifestBytes) };
}

export function exportPack(outDir) {
  if (typeof outDir !== 'string' || outDir.trim() === '')
    throw Object.assign(new Error('output directory is required'), { code: 'USAGE' });
  const requested = resolve(outDir);
  requireOutsideRepo(requested);
  const planned = prospectiveRealpath(requested);
  requireOutsideRepo(planned);
  const { prepared, manifest, manifestBytes, manifest_sha256 } = prepareGlyphReviewPack();
  mkdirSync(planned, { recursive: true });
  const target = realpathSync(planned);
  requireOutsideRepo(target);
  // Do not place reviewed output alongside unrelated files (which may include
  // originals). Read at most one entry; exclusive writes still protect names.
  const directory = opendirSync(target);
  try {
    if (directory.readSync() !== null)
      throw Object.assign(new Error('review pack output directory must be empty'), {
        code: 'EEXIST',
      });
  } finally {
    directory.closeSync();
  }
  for (const { payload, metadata } of prepared)
    writeFileSync(join(target, metadata.file), payload, { flag: 'wx' });
  writeFileSync(join(target, 'CHECKLIST.md'), checklist(manifest), { flag: 'wx' });
  // Emit the manifest last; an interrupted export is not a complete pack.
  writeFileSync(join(target, 'manifest.json'), manifestBytes, { flag: 'wx' });
  return {
    dir: target,
    files: manifest.cases.map(({ file }) => file),
    manifest,
    manifest_sha256,
  };
}

function checklist(manifest) {
  const lines = [
    '# 图元复核清单（复核者填写）',
    '',
    '本包只含我们自己的渲染结果和原件摘要元数据。导出未打开 PDF；请使用本机获准保存的原件自行复算。',
    `原件摘要清单 SHA-256：\`${manifest.reference_ledger_sha256}\`（不是 PDF 本体或其验证回执）。`,
    '先复算并核对各 SVG 的 SHA-256，再逐项记录观察。签名只确认复核记录，不代替实现批准或出版许可。',
    '候选引用（candidate-reference）要求报告引用的条目号与文献版次均匹配；选中的目标版次不替代实际参考版次。仅作对照（comparison-only）不表示候选实现了该条目。两者均未核准。',
    '',
    '复核者：______  日期：______  对照文献版本：______',
    '',
  ];
  for (const item of manifest.cases) {
    lines.push(
      `## ${item.label}（${item.file}）`,
      '',
      `SVG SHA-256: \`${item.sha256}\``,
      `固定 IR：\`${item.input.fixture}\`；SHA-256：\`${item.input.sha256}\`。实际选项见清单的 \`input.render_options\`。`,
      '',
    );
    for (const entry of item.entries) {
      const links = entry.candidates
        .map(
          ({ designator, audit_record_id, relationship }) =>
            `${designator} \`${audit_record_id}\` [${relationship}]`,
        )
        .join('；');
      lines.push(
        `- [ ] ${entry.standard} ${entry.symbol}（PDF ${entry.page}）：${entry.focus} —— 记录观察、差异或无法判断之处`,
        `  - 原件预期摘要：\`${entry.reference_document.sha256}\`（\`${entry.reference_document.path}\`）`,
        `  - 对应技术记录：${links}`,
      );
    }
    lines.push('');
  }
  lines.push(
    '## 结论',
    '',
    '差异、待补证据及复核适用的变体：______',
    '本包未授权运行时放行。',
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
    const { dir, files, manifest_sha256 } = result;
    process.stdout.write(
      `${JSON.stringify({ dir, files, manifest_sha256, runtime_release: false })}\n`,
    );
  } catch (error) {
    process.stderr.write(`export-glyph-review-pack: ${error?.code ?? 'INVALID_INPUT'}\n`);
    process.exitCode = 1;
  }
}
