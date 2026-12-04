import { createHash } from 'node:crypto';
import { requireCaptionRow, requireCaptionValue } from './caption-row.mjs';
import { readArchiveSvg } from './read-archive-svg.mjs';
import { referenceLegend, requireLegendAnchors } from './reference-legend.mjs';

const [svgPath] = process.argv.slice(2);
if (!svgPath) throw new Error('usage: readback-circuitikz.mjs <svg>');
const { bytes, svg, viewBox } = readArchiveSvg(svgPath, 'circuitikz');
const strip = (s) =>
  s
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
const netName = /^(?:VIN|VOUT|GND)$/u;
const numeric = String.raw`[+-]?(?:\d+(?:\.\d*)?|\.\d+)`;
const splitNet = new RegExp(
  String.raw`^V<tspan\s+x\s*=\s*(['"])(${numeric})\1\s*>OUT</tspan>$`,
  'u',
);
const pureTranslation = new RegExp(
  `^matrix\\(\\s*1\\s+0\\s+0\\s+1\\s+(${numeric})\\s+(${numeric})\\s*\\)$`,
  'u',
);
const attributes = (markup) =>
  [...markup.matchAll(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:'([^']*)'|"([^"]*)")/gu)].map(
    ([, key, single, double]) => [key, single ?? double],
  );
for (const [, tag, markup] of svg.matchAll(/<([\w:]+)\b([^>]*)>/gu)) {
  const found = attributes(markup).filter(([key]) => key === 'transform');
  if (!/(?:^|\s)transform\s*=/u.test(markup)) continue;
  if (tag !== 'text' || found.length !== 1 || !pureTranslation.test(found[0][1]))
    throw new Error('unsupported SVG transform in fixed CircuiTikZ archive');
}
const texts = [...svg.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)]
  .map((m) => {
    const entries = attributes(m[1]);
    const attrs = Object.fromEntries(entries);
    if (entries.length !== Object.keys(attrs).length) throw new Error('duplicate text attribute');
    const matrix = pureTranslation.exec(attrs.transform ?? '');
    const x = Number(attrs.x ?? 0);
    const y = Number(attrs.y ?? 0);
    // Keep the archive's raw translation fields; use effective positions only
    // for row/side selection, not as geometric pin anchors.
    const tx = matrix ? Number(matrix[1]) : x;
    const ty = matrix ? Number(matrix[2]) : y;
    const visibleX = matrix ? x + tx : x;
    const visibleY = matrix ? y + ty : y;
    if (![visibleX, visibleY].every(Number.isFinite)) throw new Error('invalid text position');
    const content = m[2].trim();
    const text = strip(content).trim();
    if (netName.test(text) && content.includes('<')) {
      // The frozen dvisvgm file splits VOUT into a leading V and one OUT
      // suffix at a known relative x. Neither a moved suffix nor a new
      // baseline is evidence for the complete name at the V's position.
      const run = splitNet.exec(content);
      if (!run || Math.abs(Number(run[2]) - x - 7.19525) > 0.001)
        throw new Error('unsupported positioned net-label run in fixed CircuiTikZ archive');
    }
    return { tx, ty, visibleX, visibleY, text, content, attrs, textTranslationX: matrix ? tx : 0 };
  })
  .filter((t) => t.text);
const net = texts.filter((t) => netName.test(t.text));
const comps = texts
  .filter((t) => /^(V1|R1|L1|C1):/.test(t.text))
  .sort((a, b) => a.visibleY - b.visibleY);
const rows = [...new Set(net.map((t) => t.ty))].sort((a, b) => a - b);
const visibleRows = [...new Set(net.map((t) => t.visibleY))].sort((a, b) => a - b);
const componentsWithCoords = comps.map((c) => ({ id: c.text.split(':')[0], tx: c.tx, ty: c.ty }));
// These IDs and the one-caption-per-row layout belong to the fixed fixture.
if (componentsWithCoords.length !== 4 || new Set(componentsWithCoords.map((c) => c.id)).size !== 4)
  throw new Error('expected one caption for each RLC component');
if (
  rows.length !== comps.length ||
  visibleRows.length !== comps.length ||
  net.length !== 2 * visibleRows.length
)
  throw new Error('expected one two-label row for each RLC component');
const terminalObservations = [];
for (const [index, comp] of componentsWithCoords.entries()) {
  const row = visibleRows[index];
  requireCaptionRow(comp.id, comps[index].visibleY, visibleRows, index);
  requireCaptionValue(comp.id, comps[index].text, 'circuitikz');
  const captionX = comps[index].visibleX;
  const rowNets = net.filter((n) => n.visibleY === row).sort((a, b) => a.visibleX - b.visibleX);
  if (rowNets.length !== 2 || !(rowNets[0].visibleX < captionX && captionX < rowNets[1].visibleX))
    throw new Error(`row ${index} expected left and right net labels`);
  terminalObservations.push({
    component_id: comp.id,
    terminal_id: '1',
    net_label: rowNets[0].text,
    net_x: rowNets[0].tx,
    net_y: rowNets[0].ty,
    component_x: comp.tx,
    component_y: comp.ty,
  });
  terminalObservations.push({
    component_id: comp.id,
    terminal_id: '2',
    net_label: rowNets[1].text,
    net_x: rowNets[1].tx,
    net_y: rowNets[1].ty,
    component_x: comp.tx,
    component_y: comp.ty,
  });
}
const legend = referenceLegend(
  texts.map((t) => t.text),
  new Set(terminalObservations.map((t) => t.net_label)),
);
const note = texts.find(({ text }) => text === legend.text);
const runPattern = String.raw`<tspan\s+x\s*=\s*(['"])(${numeric})\1\s*>[^<]+</tspan>`;
const invalidRun = () => {
  throw new Error('unsupported positioned reference-legend run in fixed CircuiTikZ archive');
};
if (
  Object.keys(note.attrs).some((key) => !['class', 'x', 'y', 'transform'].includes(key)) ||
  !new RegExp(`^[^<]+(?:${runPattern})+$`, 'u').test(note.content)
)
  invalidRun();
const spanX = Array.from(
  note.content.matchAll(new RegExp(runPattern, 'gu')),
  ([, , x]) => Number(x) + note.textTranslationX,
);
requireLegendAnchors(viewBox, [
  [note.visibleX, note.visibleY],
  ...spanX.map((x) => [x, note.visibleY]),
]);
// The frozen word runs have fixed relative advances, independent of absolute
// placement and the actual net name in the final word.
const offsets = [45.274782, 79.064837, 116.148082, 126.940986, 140.22453, 156.275489];
if (
  spanX.length !== offsets.length ||
  spanX.some((x, i) => Math.abs(x - note.visibleX - offsets[i]) > 0.001)
)
  invalidRun();
console.log(
  JSON.stringify(
    {
      schema_version: 'schematic-label-observations/1.0',
      artifact_sha256: createHash('sha256').update(bytes).digest('hex'),
      rows,
      comps: componentsWithCoords,
      net: net.map((n) => ({ text: n.text, tx: n.tx, ty: n.ty })),
      legend: [legend.text],
      terminals: terminalObservations,
    },
    null,
    2,
  ),
);
