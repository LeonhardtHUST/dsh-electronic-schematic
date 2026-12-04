import { createHash } from 'node:crypto';
import { TextDecoder } from 'node:util';
import { archiveDrawingMarkup } from '../../../scripts/archive-svg-markup.mjs';
import { readBounded } from '../../../scripts/bounded-read.mjs';

const tags = /<(\/?)([A-Za-z_][\w:.-]*)(?=[\s/>])((?:[^'"<>]|"[^"]*"|'[^']*')*)>/gu;
const attribute = /([A-Za-z_:][-A-Za-z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/gu;
const presentation = 'display|visibility|opacity|fill-opacity|stroke-opacity|clip-path|mask|filter';
const presentationAttribute = new RegExp(`^(?:${presentation})$`, 'u');
const presentationDeclaration = new RegExp(`(?:^|;)\\s*(?:${presentation})\\s*:`, 'iu');
const originalFontSheet = 'e401af05f85ba3f66ad6803cd891d9ffaf0cf5cd7d065bf0838fc2263b554042';
const cssTokens = new RegExp(
  String.raw`<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|` + tags.source,
  'gu',
);
const invalidStylesheet = () => {
  throw new Error('unreviewed SVG stylesheet in fixed RLC archive');
};

function validateStylesheets(svg, backend) {
  let start;
  let count = 0;
  // CSS in defs is not drawing markup but may still apply to drawing text.
  // Check the same unfiltered bytes before definitions and CDATA are removed.
  for (const match of svg.matchAll(cssTokens)) {
    const [token, closing, tag] = match;
    if (!tag || !/(?:^|:)style$/u.test(tag)) continue;
    if (backend !== 'circuitikz' || tag !== 'style') invalidStylesheet();
    if (!closing) {
      if (start !== undefined || count || token.endsWith('/>')) invalidStylesheet();
      start = match.index;
    } else {
      if (start === undefined) invalidStylesheet();
      const block = svg.slice(start, match.index + token.length);
      if (createHash('sha256').update(block).digest('hex') !== originalFontSheet)
        invalidStylesheet();
      start = undefined;
      count++;
    }
  }
  if (start !== undefined || count !== (backend === 'circuitikz' ? 1 : 0)) invalidStylesheet();
  return count;
}

const decimal = '[+-]?(?:[0-9]+(?:\\.[0-9]+)?|\\.[0-9]+)';
const viewportDimension = new RegExp(`^(${decimal})pt$`, 'u');
const boxNumber = new RegExp(`^${decimal}$`, 'u');
const children = new Map([
  ['svg', new Set(['style', 'g', 'path', 'circle', 'text'])],
  ['g', new Set(['g', 'path', 'circle', 'text'])],
  ['text', new Set(['tspan'])],
]);

function viewport(attrs) {
  for (const size of [attrs.width, attrs.height]) {
    const value = Number(viewportDimension.exec(size ?? '')?.[1]);
    if (!Number.isFinite(value) || value <= 0)
      throw new Error('invalid SVG viewport in fixed RLC archive');
  }
  const fields = attrs.viewBox?.trim().split(/\s+/u) ?? [];
  const box = fields.map(Number);
  const [left, top, width, height] = box;
  if (
    fields.length !== 4 ||
    !fields.every((value) => boxNumber.test(value)) ||
    !box.every(Number.isFinite) ||
    !(width > 0 && height > 0) ||
    !Number.isFinite(left + width) ||
    !Number.isFinite(top + height)
  )
    throw new Error('invalid SVG viewBox in fixed RLC archive');
  return box;
}

// Closed drawing grammar for the frozen layouts, not an XML/SVG renderer.
// In particular, a second SVG viewport or non-drawing parent cannot supply
// coordinates interpreted in the root frame.
function readDrawingViewport(svg, backend, requiredStylesheets) {
  const invalid = () => {
    throw new Error('unsupported SVG drawing structure in RLC archive');
  };
  const stack = [];
  const drawing = svg.replace(
    /^\s*<\?xml\s+version=['"]1\.0['"]\s+encoding=['"]UTF-8['"]\s*\?>/u,
    '',
  );
  let box;
  let stylesheets = 0;
  let end = 0;
  function validateGap(next) {
    const gap = drawing.slice(end, next);
    if (gap.includes('<') || (gap.trim() && !['text', 'tspan'].includes(stack.at(-1)))) invalid();
  }
  for (const match of drawing.matchAll(tags)) {
    validateGap(match.index);
    const [token, closing, tag, markup] = match;
    end = match.index + token.length;
    if (closing) {
      if (markup.trim() || stack.pop() !== tag) invalid();
      continue;
    }
    const parent = stack.at(-1);
    if (parent ? !children.get(parent)?.has(tag) : box || tag !== 'svg' || token.endsWith('/>'))
      invalid();
    if (tag === 'style') stylesheets++;
    const attrs = Object.create(null);
    for (const [, key, double, single] of markup.matchAll(attribute)) {
      if (Object.hasOwn(attrs, key)) invalid();
      if (parent && (key === 'xmlns' || key.startsWith('xmlns:')))
        throw new Error('unsupported SVG namespace in RLC archive');
      attrs[key] = double ?? single;
      if (
        presentationAttribute.test(key) ||
        (key === 'style' &&
          (backend !== 'schemdraw' ||
            !['path', 'circle'].includes(tag) ||
            presentationDeclaration.test(attrs[key])))
      )
        throw new Error('unsupported explicit SVG presentation in RLC archive');
    }
    if (markup.replace(attribute, '').replace(/\/$/u, '').trim()) invalid();
    if (!parent) {
      if (attrs.xmlns !== 'http://www.w3.org/2000/svg')
        throw new Error('unsupported SVG namespace in RLC archive');
      box = viewport(attrs);
    }
    if (!token.endsWith('/>')) stack.push(tag);
  }
  validateGap(drawing.length);
  if (!box || stack.length) invalid();
  if (stylesheets !== requiredStylesheets) invalidStylesheet();
  return box;
}

export function readArchiveSvg(file, backend) {
  const bytes = readBounded(file, 256 * 1024, 'archived RLC SVG');
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error('invalid UTF-8 in RLC SVG');
  }
  const stylesheets = validateStylesheets(text, backend);
  const svg = archiveDrawingMarkup(text);
  return { bytes, svg, viewBox: readDrawingViewport(svg, backend, stylesheets) };
}
