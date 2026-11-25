import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
const [svgPath] = process.argv.slice(2);
if (!svgPath) throw new Error('usage: readback-circuitikz-svg.mjs <svg>');
const svg = readFileSync(svgPath, 'utf8');
const strip = (s) =>
  s
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
const texts = [...svg.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)]
  .map((m) => {
    const attrs = Object.fromEntries(
      [...m[1].matchAll(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*'([^']*)'/g)].map((a) => [a[1], a[2]]),
    );
    const transform = attrs.transform ?? '';
    const matrix = transform.match(/matrix\(\s*1\s+0\s+0\s+1\s+(-?[\d.]+)\s+(-?[\d.]+)\s*\)/);
    const tx = matrix ? Number(matrix[1]) : Number(attrs.x ?? 0);
    const ty = matrix ? Number(matrix[2]) : Number(attrs.y ?? 0);
    return { tx, ty, text: strip(m[2]).trim() };
  })
  .filter((t) => t.text);
const net = texts.filter((t) => /^(VIN|VOUT|GND)$/.test(t.text));
const comps = texts.filter((t) => /^(V1|R1|L1|C1):/.test(t.text)).sort((a, b) => a.ty - b.ty);
const rows = [...new Set(net.map((t) => t.ty))].sort((a, b) => a - b);
const componentsWithCoords = comps.map((c) => ({ id: c.text.split(':')[0], tx: c.tx, ty: c.ty }));
const terminalObservations = [];
for (const [index, comp] of componentsWithCoords.entries()) {
  const row = rows[index];
  const rowNets = net.filter((n) => Math.abs(n.ty - row) < 1).sort((a, b) => a.tx - b.tx);
  if (rowNets.length !== 2) throw new Error(`row ${index} expected 2 net labels`);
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
console.log(
  JSON.stringify(
    {
      schema_version: 'schematic-label-observations/1.0',
      artifact_sha256: createHash('sha256').update(readFileSync(svgPath)).digest('hex'),
      rows,
      comps: componentsWithCoords,
      net: net.map((n) => ({ text: n.text, tx: n.tx, ty: n.ty })),
      legend: texts.filter((t) => t.text.includes('Reference')).map((t) => t.text),
      terminals: terminalObservations,
    },
    null,
    2,
  ),
);
