import { archiveDrawingMarkup } from './archive-svg-markup.mjs';

const tag = /<(\/?)([A-Za-z_][\w:.-]*)(?=[\s/>])((?:[^'"<>]|"[^"<>]*"|'[^'<>]*')*)>/gu;
const opaqueOrTag = new RegExp(
  String.raw`<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|` + tag.source,
  'gu',
);
const drawing = new Set(['g', 'text', 'rect', 'circle', 'ellipse', 'path']);
const fontRule = String.raw`text(?:\.f[0-9]+)?\s*\{\s*(?:font-family:(?:cmr10|cmsy10);\s*)?font-size:\s*[1-9]\d?(?:\.\d+)?px\s*\}\s*`;
const fontSheet = new RegExp(
  `^<style type=['"]text/css['"]>\\s*<!\\[CDATA\\[${fontRule}(?:${fontRule})*\\]\\]>\\s*</style>$`,
  'u',
);

// Only a literal subset of font directives used by the fixed archive; never
// evaluate CSS. Inspect raw style blocks before stripping definitions/CDATA.
function countFontSheets(svg, fail) {
  let start;
  let count = 0;
  for (const match of svg.matchAll(opaqueOrTag)) {
    const [token, closing, name] = match;
    if (!name || !/(?:^|:)style$/u.test(name)) continue;
    if (name !== 'style') fail('unsupported-stylesheet');
    if (!closing) {
      if (start !== undefined || count || token.endsWith('/>')) fail('unsupported-stylesheet');
      start = match.index;
    } else {
      if (start === undefined || !fontSheet.test(svg.slice(start, match.index + token.length)))
        fail('unsupported-stylesheet');
      start = undefined;
      count++;
    }
  }
  if (start !== undefined) fail('unsupported-stylesheet');
  return count;
}

export function mixedGateDrawingMarkup(svg, fail) {
  const count = countFontSheets(svg, fail);
  let clean;
  try {
    clean = archiveDrawingMarkup(svg).replace(/^\s*<\?xml\s+[^<>]*\?>/u, '');
  } catch {
    fail('invalid-definition-scope');
  }
  const parents = [];
  let end = 0;
  let roots = 0;
  let styles = 0;
  function checkGap(next) {
    const between = clean.slice(end, next);
    if (between.includes('<') || (between.trim() && !['text', 'tspan'].includes(parents.at(-1))))
      fail('unsupported-drawing-structure');
  }
  for (const match of clean.matchAll(tag)) {
    checkGap(match.index);
    const [token, closing, name, attrs] = match;
    end = match.index + token.length;
    if (closing) {
      if (attrs.trim() || parents.pop() !== name) fail('unsupported-drawing-structure');
      continue;
    }
    const parent = parents.at(-1);
    if (!parent) {
      if (
        roots++ ||
        name !== 'svg' ||
        token.endsWith('/>') ||
        !/\sxmlns=(['"])http:\/\/www\.w3\.org\/2000\/svg\1/u.test(attrs)
      )
        fail('unsupported-drawing-structure');
    } else {
      if (/\sxmlns(?::|\s*=)/u.test(attrs)) fail('unsupported-drawing-structure');
      if (name === 'style' && parent === 'svg') styles++;
      else if (
        !(
          (drawing.has(name) && (parent === 'svg' || parent === 'g')) ||
          (name === 'tspan' && parent === 'text')
        )
      )
        fail('unsupported-drawing-structure');
    }
    if (!token.endsWith('/>')) parents.push(name);
  }
  checkGap(clean.length);
  if (roots !== 1 || parents.length) fail('unsupported-drawing-structure');
  if (styles !== count) fail('unsupported-stylesheet');
  return clean.replace(/<style\b[^>]*>\s*<\/style>/gu, '');
}
