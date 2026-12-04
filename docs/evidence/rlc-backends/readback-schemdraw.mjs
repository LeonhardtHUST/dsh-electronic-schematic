import { createHash } from 'node:crypto';
import { requireCaptionRow, requireCaptionValue } from './caption-row.mjs';
import { readArchiveSvg } from './read-archive-svg.mjs';
import { referenceLegend, requireLegendAnchors } from './reference-legend.mjs';

const [svgPath] = process.argv.slice(2);
if (!svgPath) throw new Error('usage: readback-schemdraw.mjs <svg>');
const { bytes, svg, viewBox } = readArchiveSvg(svgPath, 'schemdraw');
// The frozen Schemdraw artifact uses absolute positions, with no SVG transforms.
// Refuse transformed drawings instead of judging the pre-transform coordinates.
if (
  [...svg.matchAll(/<[\w:]+\b([^>]*)>/gu)].some(([, markup]) =>
    /(?:^|\s)transform\s*=/u.test(markup),
  )
)
  throw new Error('unsupported SVG transform in fixed Schemdraw archive');

const attributes = (markup) => {
  const entries = [
    ...markup.matchAll(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/gu),
  ].map(([, key, double, single]) => [key, double ?? single]);
  const attrs = Object.fromEntries(entries);
  if (Object.keys(attrs).length !== entries.length) throw new Error('duplicate SVG attribute');
  return attrs;
};
const decode = (s) =>
  s
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
const texts = [...svg.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)].map((m) => {
  const attrs = attributes(m[1]);
  const x = Number(attrs.x);
  const y = Number(attrs.y);
  const text = decode(m[2]).trim();
  if (/^(?:(?:VIN|GND|VOUT)$|(?:V1|R1|L1|C1):|Reference)/u.test(text)) {
    // The expected single run gives the text its actual x and baseline. A moved
    // tspan must not inherit an apparently valid position from its parent.
    const run = /^<tspan\b([^>]*)>[^<]*<\/tspan>$/u.exec(m[2]);
    const span = run ? attributes(run[1]) : {};
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      Object.keys(span).length !== 2 ||
      Number(span.x) !== x ||
      Number(span.dy) !== 14
    ) {
      throw new Error('unsupported positioned text run in fixed Schemdraw archive');
    }
  }
  return { x, y, text, anchor: attrs['text-anchor'], attrs };
});
const dots = [...svg.matchAll(/<circle\b([^>]*)\/?>(?:<\/circle>)?/g)]
  .map((m) => {
    const attrs = attributes(m[1]);
    return { x: Number(attrs.cx), y: Number(attrs.cy), r: Number(attrs.r) };
  })
  .filter((d) => d.r === 2.7);

const components = texts
  .map((t) => ({ ...t, m: t.text.match(/^(V1|R1|L1|C1):/) }))
  .filter((t) => t.m)
  .map((t) => ({ id: t.m[1], x: t.x, y: t.y, text: t.text }));
if (components.length !== 4 || new Set(components.map((c) => c.id)).size !== 4)
  throw new Error('expected one caption for each RLC component');

const candidates = texts.filter((t) => /^(VIN|GND|VOUT)$/.test(t.text));
if (candidates.length !== 2 * components.length || candidates.length !== dots.length)
  throw new Error('expected one net label per terminal');
const used = new Set();
const labelForDot = (dot, side) => {
  // Layout convention of this actual archive, not a general Schemdraw rule.
  const exterior = candidates.filter(
    (t) =>
      (side === 'left' ? t.x < dot.x && t.anchor === 'end' : t.x > dot.x && t.anchor === 'start') &&
      Math.abs(t.y - (dot.y - 14)) <= 1e-9 &&
      Math.hypot(t.x - dot.x, t.y - dot.y) <= 30,
  );
  if (exterior.length !== 1 || used.has(exterior[0]))
    throw new Error(`expected one exterior net label for dot ${dot.x},${dot.y}`);
  used.add(exterior[0]);
  return exterior[0];
};

const rows = [...new Set(dots.map((d) => d.y))].sort((a, b) => a - b);
const orderedComponents = [...components].sort((a, b) => a.y - b.y);
if (rows.length !== orderedComponents.length) throw new Error('component rows and dot rows differ');
const terminals = [];
for (const [index, component] of orderedComponents.entries()) {
  const rowDots = dots.filter((d) => Math.abs(d.y - rows[index]) < 1).sort((a, b) => a.x - b.x);
  if (rowDots.length !== 2)
    throw new Error(`${component.id}: expected 2 terminal dots, got ${rowDots.length}`);
  const left = rowDots[0],
    right = rowDots[1];
  if (!(left.x < right.x)) throw new Error(`${component.id}: terminals not left/right ordered`);
  requireCaptionRow(component.id, component.y + 14, rows, index);
  requireCaptionValue(component.id, component.text, 'schemdraw');
  if (!(left.x < component.x && component.x < right.x))
    throw new Error(`${component.id}: caption does not match its fixed RLC row`);
  const leftLabel = labelForDot(left, 'left');
  const rightLabel = labelForDot(right, 'right');
  terminals.push({
    component_id: component.id,
    terminal_id: '1',
    net_label: leftLabel.text,
    dot_x: left.x,
    dot_y: left.y,
    label_x: leftLabel.x,
    label_y: leftLabel.y,
  });
  terminals.push({
    component_id: component.id,
    terminal_id: '2',
    net_label: rightLabel.text,
    dot_x: right.x,
    dot_y: right.y,
    label_x: rightLabel.x,
    label_y: rightLabel.y,
  });
}

const { text: legendText, net: referenceGroundLabel } = referenceLegend(
  texts.map((t) => t.text),
  new Set(terminals.map((t) => t.net_label)),
);
const note = texts.find(({ text }) => text === legendText);
if (
  Object.keys(note.attrs).some(
    (key) =>
      !['x', 'y', 'dominant-baseline', 'fill', 'font-size', 'font-family', 'text-anchor'].includes(
        key,
      ),
  )
)
  throw new Error('unsupported positioned reference-legend run in fixed Schemdraw archive');
// For this single text run the verified tspan advances by 14 user units.
requireLegendAnchors(viewBox, [[note.x, note.y + 14]]);
const evidence = {
  schema_version: 'schematic-label-observations/1.0',
  artifact_sha256: createHash('sha256').update(bytes).digest('hex'),
  dots: dots.map((d) => ({ x: d.x, y: d.y, r: d.r })),
  terminals,
  reference_ground_label: referenceGroundLabel,
};
console.log(JSON.stringify(evidence, null, 2));
