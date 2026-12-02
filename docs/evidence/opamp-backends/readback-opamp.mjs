import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const [backend, svgPath] = process.argv.slice(2);
if (!['schemdraw', 'circuitikz'].includes(backend) || !svgPath)
  throw new Error('usage: readback-opamp.mjs <schemdraw|circuitikz> <svg|->');
const bytes = readFileSync(svgPath === '-' ? 0 : svgPath);
const svg = bytes.toString('utf8');
const strip = (s) =>
  s
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
const NET = /^(VIN|VOUT|FB|GND|VCC|VEE)$/;
let texts, signs, opampY;
if (backend === 'schemdraw') {
  texts = [...svg.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)]
    .map((m) => {
      const a = Object.fromEntries(
        [...m[1].matchAll(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*"([^"]*)"/g)].map((x) => [
          x[1],
          x[2],
        ]),
      );
      return { x: Number(a.x), y: Number(a.y), text: strip(m[2]).trim(), anchor: a['text-anchor'] };
    })
    .filter((t) => t.text);
  const paths = [...svg.matchAll(/<path\b[^>]*d="([^"]+)"/g)].map((m) => m[1]);
  signs = [];
  for (const d of paths) {
    if (d.length > 120) continue;
    const nums = [...d.matchAll(/-?\d+(?:\.\d+)?/g)].map((n) => Number(n[0]));
    if (nums.length < 4) continue;
    const xs = nums.filter((_, i) => i % 2 === 0),
      ys = nums.filter((_, i) => i % 2 === 1);
    const xmin = Math.min(...xs),
      xmax = Math.max(...xs),
      ymin = Math.min(...ys),
      ymax = Math.max(...ys);
    if (xmin < 25 || xmax > 45 || ymin < -32 || ymax > 32) continue;
    // Opamp input signs: plus has vertical extent; minus is a horizontal line.
    const plus = ymax - ymin > 2;
    const y = (ymin + ymax) / 2;
    signs.push({ y, plus });
  }
  // Deduplicate plus rows (two paths share the same row).
  const dedup = [];
  for (const s of signs.sort((a, b) => a.y - b.y)) {
    const last = dedup[dedup.length - 1];
    if (last && Math.abs(last.y - s.y) < 1) last.plus ||= s.plus;
    else dedup.push({ ...s });
  }
  signs = dedup;
  const u1 = texts.find((t) => /^U1$/.test(t.text));
  if (!u1) throw new Error('U1 label missing');
  opampY = 0;
} else {
  texts = [...svg.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)]
    .map((m) => {
      const a = Object.fromEntries(
        [...m[1].matchAll(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*'([^']*)'/g)].map((x) => [
          x[1],
          x[2],
        ]),
      );
      const tr = (a.transform ?? '').match(/matrix\(1 0 0 1 (-?[\d.]+) (-?[\d.]+)\)/);
      return {
        x: tr ? Number(tr[1]) : Number(a.x),
        y: tr ? Number(tr[2]) : Number(a.y),
        text: strip(m[2]).trim(),
      };
    })
    .filter((t) => t.text);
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
const outLabel = texts.find(
  (t) =>
    t.text === 'VOUT' && t.x > (backend === 'schemdraw' ? 100 : 90) && Math.abs(t.y - opampY) < 20,
);
if (!outLabel) throw new Error('OUT label missing');
byPin.OUT = outLabel.text;
const powerLabels = texts.filter(
  (t) => (t.text === 'VCC' || t.text === 'VEE') && t.x > 30 && t.x < 80,
);
for (const label of powerLabels) {
  if (label.y < -20) byPin.V_PLUS = label.text;
  else if (label.y > 20) byPin.V_MINUS = label.text;
}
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
  hidden_power: !byPin.V_PLUS || !byPin.V_MINUS,
  legend: legend.text,
};
console.log(JSON.stringify(evidence, null, 2));
