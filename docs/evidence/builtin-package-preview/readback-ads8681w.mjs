import { readBounded } from '../../../scripts/bounded-read.mjs';
import { packageTextLabels } from './archive-package-text.mjs';
import { publishPackageReadback, readbackArguments } from './package-readback-result.mjs';

const invalid = () => {
  throw new Error('ADS8681W_READBACK_INVALID');
};
const columns = new Set(['35', '275', '515']);
const labelNumber = /^(\d+) \S/u;
// Observation oracle for this historical all-visible SVG only. Do not borrow
// renderer tables or translate function labels into modelled net identities.
const rows = [
  ['analog', 272, ['5 AIN_P', '6 AIN_M']],
  ['digital', 390, ['7 RST', '8 SDI', '9 CONVST / CS']],
  ['digital', 508, ['10 SCLK', '11 SDO-0', '12 ALARM / SDO-1 / GPO']],
  ['digital', 626, ['13 RVS']],
  ['power', 744, ['1 AGND', '3 REFGND', '14 DVDD']],
  ['power', 862, ['15 DGND', '16 AVDD']],
  ['reference', 980, ['2 REFIO / VREF', '4 REFCAP']],
];
const slots = new Map(
  rows.flatMap(([, y, labels]) =>
    labels.map((caption, i) => [
      caption.split(' ')[0],
      { caption, x: String(35 + i * 240), y: String(y) },
    ]),
  ),
);
const labelStyle = ({ x, y, fill, stroke, 'font-size': size, ...extra }) =>
  columns.has(x) &&
  /^\d+$/u.test(y) &&
  fill === '#253447' &&
  stroke === 'none' &&
  size === '12' &&
  Object.keys(extra).length === 0;

// Read literal text in the fixed historical row layout, not data-pin/data-net
// metadata, CSS, rendered glyph bounds, or a general SVG document model.
function measure(bytes) {
  const texts = packageTextLabels(bytes, invalid);
  if (texts.filter(({ text }) => text === 'U1 ADS8681W — numbered-pin domain preview').length !== 1)
    invalid();
  for (const [domain, y] of rows) {
    const headers = texts.filter(({ attrs }) => attrs.x === '24' && attrs.y === String(y - 28));
    if (headers.length !== 1 || headers[0].text !== `U1 ADS8681W ${domain}`) invalid();
  }
  const pins = texts.filter(({ attrs, text }) => columns.has(attrs.x) && labelNumber.test(text));
  if (pins.length !== slots.size) invalid();
  const seen = new Set();
  const groups = new Map();
  for (const { attrs, text } of pins) {
    const [, pin] = labelNumber.exec(text);
    const slot = slots.get(pin);
    if (
      !slot ||
      text !== slot.caption ||
      attrs.x !== slot.x ||
      attrs.y !== slot.y ||
      seen.has(pin) ||
      !labelStyle(attrs)
    )
      invalid();
    seen.add(pin);
    const netY = String(Number(attrs.y) + 34);
    const candidates = texts.filter((entry) => entry.attrs.x === attrs.x && entry.attrs.y === netY);
    if (
      candidates.length !== 1 ||
      !labelStyle(candidates[0].attrs) ||
      labelNumber.test(candidates[0].text)
    )
      invalid();
    const net = candidates[0].text;
    // Preserve the historical flag for receipt comparison, not as reference evidence.
    if (!groups.has(net)) groups.set(net, { terminals: [], referenceGround: net === 'AGND' });
    groups.get(net).terminals.push(['U1', pin]);
  }
  return groups;
}

try {
  const { file, checkNames } = readbackArguments(process.argv.slice(2), invalid);
  const bytes = readBounded(file, 256 * 1024, 'archived ADS8681W SVG');
  publishPackageReadback('ads8681w', bytes, measure(bytes), checkNames);
} catch {
  console.error('ADS8681W_READBACK_INVALID');
  process.exitCode = 1;
}
