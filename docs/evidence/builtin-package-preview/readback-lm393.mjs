import { readBounded } from '../../../scripts/bounded-read.mjs';
import { packageTextLabels } from './archive-package-text.mjs';
import { publishPackageReadback, readbackArguments } from './package-readback-result.mjs';

const invalid = () => {
  throw new Error('LM393_READBACK_INVALID');
};
const x = (entry, position) => entry.attrs.x === String(position);
const y = (entry, position) => entry.attrs.y === String(position);

function uniqueLabel(texts, condition, anchor, caption = 'terminal') {
  const labels = texts.filter(condition);
  if (labels.length !== 1) invalid();
  const [label] = labels;
  const {
    x,
    y,
    fill,
    stroke,
    'text-anchor': actualAnchor,
    'font-size': size,
    'font-weight': weight,
    ...extra
  } = label.attrs;
  const paintMatches =
    caption === 'value'
      ? fill === '#526174' && size === '12' && weight === undefined
      : fill === '#253447' &&
        ((size === '13' && weight === undefined) || (weight === '700' && size === undefined));
  if (
    !/^\d+$/u.test(x) ||
    !/^\d+$/u.test(y) ||
    !paintMatches ||
    stroke !== 'none' ||
    actualAnchor !== anchor ||
    Object.keys(extra).length
  )
    invalid();
  return label;
}

// Only the fixed U1 LM393P show fixture and its two pull-up rows. Coordinates
// join labels to slots; the net names themselves are read, not supplied by IR.
function measure(bytes) {
  const texts = packageTextLabels(bytes, invalid);
  const at = (col, row, anchor, caption) =>
    uniqueLabel(texts, (entry) => x(entry, col) && y(entry, row), anchor, caption).text;
  const titleRow = (col, title, anchor) =>
    Number(uniqueLabel(texts, (entry) => x(entry, col) && entry.text === title, anchor).attrs.y);
  const groups = new Map();
  function add(net, id, pin) {
    // Historical compatibility flag; the verifier ignores it.
    if (!groups.has(net)) groups.set(net, { terminals: [], referenceGround: net === 'GND' });
    groups.get(net).terminals.push([id, pin]);
  }

  for (const [unit, baseline, plus, minus, out] of [
    ['A', 138, '3', '2', '1'],
    ['B', 256, '5', '6', '7'],
  ]) {
    const row = titleRow(427, `U1.${unit} LM393P`, 'start');
    if (
      row !== baseline ||
      at(305, row + 17, 'start') !== '+' ||
      at(305, row + 48, 'start') !== '−' ||
      at(356, row + 32, 'start') !== 'OC' ||
      at(245, row + 8, 'middle') !== `${plus} IN+` ||
      at(245, row + 38, 'middle') !== `${minus} IN−` ||
      at(455, row + 23, 'middle') !== `${out} OUT`
    )
      invalid();
    add(at(190, row + 17, 'end'), 'U1', plus);
    add(at(190, row + 47, 'end'), 'U1', minus);
    add(at(510, row + 32, 'start'), 'U1', out);
  }
  const supply = titleRow(300, 'U1 shared supply', 'start');
  if (
    supply !== 406 ||
    at(245, supply - 9, 'middle') !== '8 VCC' ||
    at(455, supply - 9, 'middle') !== '4 GND'
  )
    invalid();
  add(at(190, supply, 'end'), 'U1', '8');
  add(at(510, supply, 'start'), 'U1', '4');

  for (const [id, baseline] of [
    ['R1', 478],
    ['R2', 596],
  ]) {
    const row = titleRow(350, id, 'middle');
    if (row !== baseline || at(350, row + 95, 'middle', 'value') !== '4.7 kΩ') invalid();
    add(at(190, row + 47, 'end'), id, '1');
    add(at(510, row + 47), id, '2');
  }
  return groups;
}

try {
  const { file, checkNames } = readbackArguments(process.argv.slice(2), invalid);
  const bytes = readBounded(file, 256 * 1024, 'archived LM393P SVG');
  publishPackageReadback('lm393', bytes, measure(bytes), checkNames);
} catch {
  console.error('LM393_READBACK_INVALID');
  process.exitCode = 1;
}
