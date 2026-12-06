import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { readSync } from 'node:fs';
import { TextDecoder } from 'node:util';
import { archiveDrawingMarkup } from '../../../scripts/archive-svg-markup.mjs';
import { readBounded } from '../../../scripts/bounded-read.mjs';

const [backend, svgPath] = process.argv.slice(2);
if (!['schemdraw', 'circuitikz'].includes(backend) || !svgPath)
  throw new Error('usage: readback-opamp.mjs <schemdraw|circuitikz> <svg|->');
const limit = 256 * 1024;
function readSvgStdin() {
  // Read at most one past the limit, without allocating for, or processing,
  // the rest of a pipe. Keep these exact bytes for the evidence digest.
  const buffer = Buffer.alloc(limit + 1);
  let offset = 0;
  while (offset < buffer.length) {
    const count = readSync(0, buffer, offset, buffer.length - offset, null);
    if (count === 0) break;
    offset += count;
  }
  if (offset > limit) throw new Error(`op-amp SVG exceeds ${limit} bytes`);
  if (offset === 0) throw new Error('empty op-amp SVG');
  return buffer.subarray(0, offset);
}
const bytes = svgPath === '-' ? readSvgStdin() : readBounded(svgPath, limit, 'op-amp SVG');
let decoded;
try {
  decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
} catch {
  throw new Error('invalid UTF-8 in op-amp SVG');
}
const svg = archiveDrawingMarkup(decoded);
const strip = (s) =>
  s
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
const NET = /^(VIN|VOUT|FB|GND|VCC|VEE)$/;
const attributePairs = (markup) =>
  [...markup.matchAll(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:'([^']*)'|"([^"]*)")/gu)].map(
    ([, name, single, double]) => [name, single ?? double],
  );
const attributes = (markup) => {
  const pairs = attributePairs(markup);
  const result = Object.fromEntries(pairs);
  if (Object.keys(result).length !== pairs.length) throw new Error('duplicate SVG attribute');
  return result;
};
const number = String.raw`[+-]?(?:\d+(?:\.\d*)?|\.\d+)`;
const translation = new RegExp(
  `^matrix\\(\\s*1\\s+0\\s+0\\s+1\\s+(${number})\\s+(${number})\\s*\\)$`,
  'u',
);
for (const [, tag, markup] of svg.matchAll(/<([\w:]+)\b([^>]*)>/gu)) {
  if (!/(?:^|\s)transform\s*=/u.test(markup)) continue;
  const found = attributePairs(markup).filter(([name]) => name === 'transform');
  if (
    backend !== 'circuitikz' ||
    tag !== 'text' ||
    found.length !== 1 ||
    !translation.test(found[0][1])
  )
    throw new Error('unsupported SVG transform in fixed op-amp archive');
}
let texts, signs, opampY;
if (backend === 'schemdraw') {
  texts = [...svg.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)]
    .map((m) => {
      const a = attributes(m[1]);
      const x = Number(a.x);
      const y = Number(a.y);
      const text = strip(m[2]).trim();
      if (NET.test(text)) {
        const tag = /^<tspan\b([^>]*)>[^<]*<\/tspan>$/u.exec(m[2]);
        const span = tag ? attributes(tag[1]) : {};
        if (
          !Number.isFinite(x) ||
          !Number.isFinite(y) ||
          Object.keys(span).length !== 2 ||
          Number(span.x) !== x ||
          Number(span.dy) !== 14
        )
          throw new Error('unsupported positioned text run in fixed op-amp archive');
      }
      return { x, y, text, anchor: a['text-anchor'] };
    })
    .filter((t) => t.text);
  const segment = new RegExp(`^M (${number}),(${number}) L (${number}),(${number})$`, 'u');
  const coordinates = new RegExp(number, 'gu');
  const axisNear = (a, b) => Math.abs(a - b) <= 0.001;
  const invalidStrokes = () => {
    throw new Error('invalid op-amp polarity strokes');
  };
  const horizontal = [],
    vertical = [];
  for (const [, markup] of svg.matchAll(/<path\b([^>]*)>/gu)) {
    const { d = '' } = attributes(markup);
    const coords = [...d.matchAll(coordinates)].map(([n]) => Number(n));
    // Window of the two input marks in the four frozen Schemdraw artifacts.
    if (
      coords.length < 4 ||
      !coords.every((v, i) => (i % 2 ? v >= -32 && v <= 32 : v >= 25 && v <= 45))
    )
      continue;
    if (!segment.test(d)) invalidStrokes();
    const [x1, y1, x2, y2] = coords;
    const centre = { x: (x1 + x2) / 2, y: (y1 + y2) / 2 };
    if (axisNear(y1, y2) && axisNear(Math.abs(x1 - x2), 7.2)) horizontal.push(centre);
    else if (axisNear(x1, x2) && axisNear(Math.abs(y1 - y2), 7.2)) vertical.push(centre);
    else invalidStrokes();
  }
  // Distinguish an actual + (two centred strokes) from an isolated upright
  // and require a separate horizontal-only −. The tolerance is for archive
  // coordinate rounding, not a symbol standard or an image detector.
  if (
    horizontal.length !== 2 ||
    vertical.length !== 1 ||
    axisNear(horizontal[0].y, horizontal[1].y)
  )
    invalidStrokes();
  const cross = vertical[0];
  signs = horizontal.map(({ x, y }) => ({ y, plus: axisNear(x, cross.x) && axisNear(y, cross.y) }));
  if (signs.filter(({ plus }) => plus).length !== 1) invalidStrokes();
  const u1 = texts.find((t) => /^U1$/.test(t.text));
  if (!u1) throw new Error('U1 label missing');
  opampY = 0;
} else {
  const entries = [...svg.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)]
    .map(([, markup, content]) => ({ ...attributes(markup), text: strip(content).trim() }))
    .filter(({ text }) => text);
  const [u1, ...duplicates] = entries.filter(({ text }) => text === 'U1');
  if (!u1 || duplicates.length) throw new Error('expected exactly one U1 label');
  // dvisvgm gives text a page-dependent origin. Normalize by the U1 parent
  // text origin, not its translated label position, to keep the fixture's
  // local rows comparable. Include the primary x/y before applying translation.
  const [originX, originY] = [Number(u1.x), Number(u1.y)];
  texts = entries.map(({ x, y, transform, text }) => {
    const tr = translation.exec(transform ?? '');
    if (!tr) throw new Error('unsupported positioned text run in fixed op-amp archive');
    const atX = Number(x) - originX + Number(tr[1]);
    const atY = Number(y) - originY + Number(tr[2]);
    if (![atX, atY].every(Number.isFinite)) throw new Error('invalid op-amp text position');
    return { x: atX, y: atY, text };
  });
  signs = texts
    .filter((t) => t.text === '+' || t.text === '−')
    .map((t) => ({ y: t.y, plus: t.text === '+' }));
  opampY = 0;
}
if (signs.length !== 2) throw new Error(`expected 2 opamp signs, got ${signs.length}`);
signs.sort((a, b) => a.y - b.y);

const opampLabel = texts.find((t) => /^U1$/.test(t.text));
if (!opampLabel) throw new Error('U1 label missing');
const inputLabels = texts.filter(
  (t) =>
    NET.test(t.text) &&
    t.x < (backend === 'schemdraw' ? 0 : 0) &&
    Math.abs(t.y - opampY) < (backend === 'schemdraw' ? 50 : 30),
);
if (inputLabels.length !== 2)
  throw new Error(
    `expected 2 opamp input labels, got ${inputLabels.length}: ${JSON.stringify(inputLabels)}`,
  );
const byPin = {};
for (const label of inputLabels) {
  const nearest = [...signs].sort((a, b) => Math.abs(a.y - label.y) - Math.abs(b.y - label.y))[0];
  if (Math.abs(nearest.y - label.y) > 20) throw new Error('input label not near sign');
  const pin = nearest.plus ? 'IN_PLUS' : 'IN_MINUS';
  if (byPin[pin]) throw new Error(`duplicate ${pin}`);
  byPin[pin] = label.text;
}
const outputLabels = texts.filter(
  (t) =>
    NET.test(t.text) && t.x > (backend === 'schemdraw' ? 100 : 90) && Math.abs(t.y - opampY) < 20,
);
if (outputLabels.length !== 1)
  throw new Error(`expected exactly one opamp output label, got ${outputLabels.length}`);
byPin.OUT = outputLabels[0].text;
const powerLabels = texts.filter(
  (t) => (t.text === 'VCC' || t.text === 'VEE') && t.x > 30 && t.x < 80,
);
for (const label of powerLabels) {
  const pin = label.y < -20 ? 'V_PLUS' : label.y > 20 ? 'V_MINUS' : null;
  if (!pin) throw new Error('supply label outside both expected rows');
  if (byPin[pin]) throw new Error(`duplicate ${pin} supply label`);
  byPin[pin] = label.text;
}
if (Boolean(byPin.V_PLUS) !== Boolean(byPin.V_MINUS))
  throw new Error('expected both supply labels or neither');
const hiddenPower = !byPin.V_PLUS;
// The frozen hide candidates have one notice. Missing labels alone cannot
// distinguish an intentionally hidden pair from a failed or incomplete draw.
const notices = texts.filter((t) => /^Supply\s*pins\s*hidden/u.test(t.text));
if (
  notices.length !== Number(hiddenPower) ||
  (hiddenPower &&
    !/^Supply\s*pins\s*hidden\s*\(connections\s*retained\s*in\s*IR\)$/u.test(notices[0].text))
)
  throw new Error('supply visibility annotation mismatch');
// CircuiTikZ lays out words across text spans without literal spaces in the SVG.
// In either archive format only the explicit node-zero legend establishes the reference.
const legendPattern = /^Reference\s*ground\s*\(SPICE\s*node\s*0\):\s*([A-Z]+)$/u;
const legends = texts.filter((t) => /^Reference\s*ground/u.test(t.text));
if (legends.length !== 1) throw new Error('expected exactly one reference ground legend');
const [legend] = legends;
const reference = legendPattern.exec(legend.text)?.[1];
if (!reference || !NET.test(reference)) throw new Error('invalid SPICE node 0 legend');
const groups = new Map();
const add = (net, component, terminal) => {
  if (!groups.has(net)) groups.set(net, { terminals: [], referenceGround: net === reference });
  groups.get(net).terminals.push([component, terminal]);
};
for (const [pin, net] of Object.entries(byPin)) add(net, 'U1', pin);
// Resistor rows: component labels RIN/RF/RG and net labels on both sides.
const resistors = texts.filter((t) => /^(RIN|RF|RG):/.test(t.text));
for (const rowLabel of resistors) {
  const id = rowLabel.text.split(':')[0];
  const row = texts.filter(
    (t) => NET.test(t.text) && Math.abs(t.y - rowLabel.y) < (backend === 'schemdraw' ? 15 : 20),
  );
  if (row.length !== 2) throw new Error(`${id}: expected two net labels, got ${row.length}`);
  const [left, right] = row.sort((a, b) => a.x - b.x);
  add(left.text, id, '1');
  add(right.text, id, '2');
}
if (!groups.has(reference)) throw new Error('reference ground net has no visible terminal');
const evidence = {
  schema_version: 'opamp-label-observations/1.0',
  backend,
  artifact_sha256: createHash('sha256').update(bytes).digest('hex'),
  opamp: { id: 'U1', terminals: byPin },
  groups: [...groups.values()],
  hidden_power: hiddenPower,
  legend: legend.text,
};
console.log(JSON.stringify(evidence, null, 2));
