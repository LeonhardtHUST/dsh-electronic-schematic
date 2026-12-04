import { readBounded } from '../../../scripts/bounded-read.mjs';
import { readPackageMarkup } from './archive-package-text.mjs';
import { publishPackageReadback, readbackArguments } from './package-readback-result.mjs';

const invalid = () => {
  throw new Error('SN74HC00_READBACK_INVALID');
};
const { file, checkNames } = readbackArguments(process.argv.slice(2), invalid);
const bytes = readBounded(file, 256 * 1024, 'archived SN74HC00N SVG');
const { svg, texts: labels } = readPackageMarkup(bytes, invalid);
const texts = labels.map(({ attrs, text }) => ({
  x: Number(attrs.x),
  y: Number(attrs.y),
  anchor: attrs['text-anchor'],
  text,
}));
function unique(condition) {
  const candidates = texts.filter(condition);
  if (candidates.length !== 1) invalid();
  const [label] = candidates;
  if (!(label.y > 0 && label.y < 859)) invalid();
  return label;
}
function title(x, text) {
  const label = unique((entry) => entry.text === text);
  if (label.x !== x || label.anchor !== undefined) invalid();
  return label.y;
}
function at(x, y, anchor) {
  const label = unique((entry) => entry.x === x && entry.y === y);
  if (label.anchor !== anchor) invalid();
  return label.text;
}
const groups = new Map();
const seen = new Set();
const add = (net, terminal) => {
  if (seen.has(terminal)) invalid();
  seen.add(terminal);
  // A legacy grouping flag, not a literal SPICE reference in the artifact.
  if (!groups.has(net)) groups.set(net, { terminals: [], referenceGround: net === 'GND' });
  groups.get(net).terminals.push(['U1', terminal]);
};
function port(physical, x, y, netX, side) {
  if (at(x, y, 'middle') !== physical) invalid();
  add(at(netX, y + 9, side), physical.split(' ')[0]);
}

// These are literal drawing tokens of the frozen built-in candidate. The
// body arc ends at x=375 on axis; the circle spans x=375..387; the lead
// starts at x=387. This is not the only permitted SVG or standard drawing.
const marks = new Map();
const drawing = svg.replace(/<(title|desc|metadata)\b[^>]*>[\s\S]*?<\/\1>/gu, '');
for (const [tag] of drawing.matchAll(/<(?:path|circle|line)\b[^<>]*\/>/gu)) {
  marks.set(tag, (marks.get(tag) ?? 0) + 1);
}
function checkOutputBubble(y) {
  const required = [
    `<path d="M290 ${y - 30} H345 A30 30 0 0 1 345 ${y + 30} H290 Z" fill="white"/>`,
    `<circle cx="381" cy="${y}" r="6" fill="white"/>`,
    `<line x1="387" y1="${y}" x2="500" y2="${y}"/>`,
  ];
  if (required.some((tag) => marks.get(tag) !== 1)) invalid();
}

// Slots measured relative to the literal captions in these frozen previews.
// The fixed package roster is expected, but net labels themselves are read.
let last = 0;
for (const [unit, a, b, y] of [
  ['A', 1, 2, 3],
  ['B', 4, 5, 6],
  ['C', 9, 10, 8],
  ['D', 12, 13, 11],
]) {
  const row = title(427, `U1.${unit} SN74HC00N`);
  if (row <= last) invalid();
  port(`${a} A`, 245, row + 9, 190, 'end');
  port(`${b} B`, 245, row + 37, 190, 'end');
  port(`${y} Y`, 443.5, row + 23, 510, 'start');
  checkOutputBubble(row + 28);
  last = row + 46;
}
const supply = title(302, 'U1 shared supply');
if (supply <= last) invalid();
port('14 VCC', 245, supply + 3, 190, 'end');
port('7 GND', 455, supply + 3, 510, 'start');
publishPackageReadback('sn74hc00', bytes, groups, checkNames);
