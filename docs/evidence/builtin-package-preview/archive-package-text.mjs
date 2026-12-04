import { TextDecoder } from 'node:util';
import { archiveDrawingMarkup } from '../../../scripts/archive-svg-markup.mjs';

const attributes = /([A-Za-z_:][-A-Za-z0-9_:.]*)\s*=\s*"([^"]*)"/gu;
const drawingTags = /<(\/?)([A-Za-z_][\w:.-]*)(?=[\s/>])((?:[^'"<>]|"[^"<>]*"|'[^'<>]*')*)>/gu;
const rawTags = new RegExp(
  String.raw`<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|` + drawingTags.source,
  'gu',
);
const drawingChildren = new Set(['g', 'text', 'rect', 'path', 'circle', 'line']);
const textContainers = new Set(['text', 'title', 'desc']);
const unsupportedPresentation = new Set([
  'transform',
  'style',
  'display',
  'visibility',
  'opacity',
  'fill-opacity',
  'stroke-opacity',
  'clip-path',
  'mask',
  'filter',
]);
const quotedAttribute = /([A-Za-z_:][-A-Za-z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/gu;

function drawingBounds(svg, invalid) {
  const stack = [];
  let bounds;
  let end = 0;
  const validGap = (next) => {
    const gap = svg.slice(end, next);
    return !gap.includes('<') && (!gap.trim() || textContainers.has(stack.at(-1)));
  };
  for (const match of svg.matchAll(drawingTags)) {
    if (!validGap(match.index)) invalid();
    const [tag, closing, name, markup] = match;
    end = match.index + tag.length;
    if (closing) {
      if (markup.trim() || stack.pop() !== name) invalid();
      continue;
    }
    const parent = stack.at(-1);
    const drawn = parent === 'svg' || parent === 'g';
    if (
      parent &&
      !(drawn && drawingChildren.has(name)) &&
      !(parent === 'svg' && ['title', 'desc'].includes(name))
    )
      invalid();
    if (!parent && (bounds || name !== 'svg' || tag.endsWith('/>'))) invalid();
    const attrs = Object.create(null);
    for (const [, key, double, single] of markup.matchAll(quotedAttribute)) {
      if (
        Object.hasOwn(attrs, key) ||
        unsupportedPresentation.has(key) ||
        (parent && /^xmlns(?::|$)/u.test(key))
      )
        invalid();
      attrs[key] = double ?? single;
    }
    if (markup.replace(quotedAttribute, '').replace(/\/$/u, '').trim()) invalid();
    if (!parent) {
      const { width, height } = attrs;
      if (
        attrs.xmlns !== 'http://www.w3.org/2000/svg' ||
        ![width, height].every(
          (value) => /^[1-9][0-9]*$/u.test(value) && Number.isSafeInteger(Number(value)),
        ) ||
        attrs.viewBox !== `0 0 ${width} ${height}`
      )
        invalid();
      bounds = [Number(width), Number(height)];
    }
    if (!tag.endsWith('/>')) stack.push(name);
  }
  if (!bounds || stack.length || !validGap(svg.length)) invalid();
  return bounds;
}

// Flat text tokens in the frozen package previews, not a general SVG parser.
export function readPackageMarkup(bytes, invalid) {
  const rawSvg = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  // Stylesheet rules can affect drawing text even when declared in defs.
  for (const [, , name] of rawSvg.matchAll(rawTags)) {
    if (name && /(?:^|:)style$/u.test(name)) invalid();
  }
  const svg = archiveDrawingMarkup(rawSvg);
  const [width, height] = drawingBounds(svg, invalid);
  const texts = [];
  for (const [, tag, raw] of svg.matchAll(/<text\b([^>]*)>([^<]*)<\/text>/gu)) {
    const entries = [...tag.matchAll(attributes)].map(([, key, value]) => [key, value]);
    const attrs = Object.fromEntries(entries);
    if (Object.keys(attrs).length !== entries.length || tag.replace(attributes, '').trim())
      invalid();
    if (
      ![attrs.x, attrs.y].every((value) => /^\d+(?:\.\d+)?$/u.test(value)) ||
      !(
        Number(attrs.x) > 0 &&
        Number(attrs.x) < width &&
        Number(attrs.y) > 0 &&
        Number(attrs.y) < height
      )
    )
      invalid();
    const text = raw.replace(/&amp;/gu, '&').trim();
    if (text) texts.push({ attrs, text });
  }
  return { svg, texts };
}

export function packageTextLabels(bytes, invalid) {
  return readPackageMarkup(bytes, invalid).texts;
}
