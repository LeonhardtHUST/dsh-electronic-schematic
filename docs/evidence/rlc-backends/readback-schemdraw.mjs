import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const [svgPath] = process.argv.slice(2);
if (!svgPath) throw new Error('usage: readback-rlc-svg.mjs <svg>');
const svg = readFileSync(svgPath, 'utf8');
const bytes = readFileSync(svgPath);

const decode = (s) =>
  s
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
const texts = [...svg.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)].map((m) => {
  const attrs = Object.fromEntries(
    [...m[1].matchAll(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*"([^"]*)"/g)].map((a) => [a[1], a[2]]),
  );
  return { x: Number(attrs.x), y: Number(attrs.y), text: decode(m[2]).trim(), attrs };
});
const dots = [...svg.matchAll(/<circle\b([^>]*)\/?>(?:<\/circle>)?/g)]
  .map((m) => {
    const attrs = Object.fromEntries(
      [...m[1].matchAll(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*"([^"]*)"/g)].map((a) => [a[1], a[2]]),
    );
    return { x: Number(attrs.cx), y: Number(attrs.cy), r: Number(attrs.r) };
  })
  .filter((d) => d.r === 2.7);

const components = texts
  .map((t) => ({ ...t, m: t.text.match(/^(V1|R1|L1|C1):/) }))
  .filter((t) => t.m)
  .map((t) => ({ id: t.m[1], x: t.x, y: t.y }));
if (components.length !== 4)
  throw new Error(`expected 4 component labels, got ${components.length}`);

const labelForDot = (dot) => {
  const candidates = texts.filter((t) => /^(VIN|GND|VOUT)$/.test(t.text));
  const nearest = candidates
    .map((t) => ({ t, d: Math.hypot(t.x - dot.x, t.y - dot.y) }))
    .sort((a, b) => a.d - b.d)[0];
  if (!nearest || nearest.d > 30) throw new Error(`no net label near dot ${dot.x},${dot.y}`);
  return nearest.t;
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
  const leftLabel = labelForDot(left);
  const rightLabel = labelForDot(right);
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

const legend = texts.find((t) => /^Reference ground \(SPICE node 0\): ([^ ]+)$/.test(t.text));
if (!legend) throw new Error('no explicit reference-ground legend in SVG');
const referenceGroundLabel = legend.text.match(/^Reference ground \(SPICE node 0\): ([^ ]+)$/)[1];
const evidence = {
  schema_version: 'schematic-label-observations/1.0',
  artifact_sha256: createHash('sha256').update(bytes).digest('hex'),
  dots: dots.map((d) => ({ x: d.x, y: d.y, r: d.r })),
  terminals,
  reference_ground_label: referenceGroundLabel,
};
console.log(JSON.stringify(evidence, null, 2));
