import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
const [svgPath] = process.argv.slice(2);
const svg = readFileSync(svgPath, 'utf8');
const bytes = readFileSync(svgPath);
const strip = (s) =>
  s
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .trim();
const texts = [...svg.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)]
  .map((m) => {
    const a = Object.fromEntries(
      [...m[1].matchAll(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*"([^"]*)"/g)].map((x) => [x[1], x[2]]),
    );
    return { x: Number(a.x), y: Number(a.y), anchor: a['text-anchor'], text: strip(m[2]) };
  })
  .filter((t) => t.text);
const gates = texts.filter((t) => /^U1\.[A-D] SN74HC00N$/.test(t.text));
const groups = new Map();
const add = (net, terminal) => {
  if (!groups.has(net)) groups.set(net, { terminals: [], referenceGround: net === 'GND' });
  groups.get(net).terminals.push(['U1', terminal]);
};
for (const [index, gate] of gates.entries()) {
  const next =
    gates[index + 1]?.y ?? texts.find((t) => t.text === 'U1 shared supply')?.y ?? gate.y + 120;
  const row = texts.filter((t) => t.y > gate.y && t.y < next);
  const leftPins = row.filter((t) => t.x === 245 && /^\d+ [AB]$/.test(t.text));
  const leftNets = row.filter((t) => t.x === 190 && t.anchor === 'end');
  const rightPin = row.find((t) => t.x === 443.5 && /^\d+ Y$/.test(t.text));
  const rightNet = row.find((t) => t.x === 510 && t.anchor === 'start');
  if (leftPins.length !== 2 || leftNets.length !== 2 || !rightPin || !rightNet)
    throw new Error(`gate ${gate.text} shape mismatch`);
  for (const pin of leftPins) {
    const net = leftNets
      .map((n) => ({ n, d: Math.abs(n.y - (pin.y + 9)) }))
      .sort((a, b) => a.d - b.d)[0];
    if (!net || net.d > 3) throw new Error(`no net for ${pin.text}`);
    add(net.n.text, pin.text.split(' ')[0]);
  }
  add(rightNet.text, rightPin.text.split(' ')[0]);
}
const supply = texts.filter((t) => t.y > (gates.at(-1)?.y ?? 0));
const vccPin = supply.find((t) => /^14 VCC$/.test(t.text));
const gndPin = supply.find((t) => /^7 GND$/.test(t.text));
const vccNet = supply.find((t) => t.x === 190 && t.text === 'VCC');
const gndNet = supply.find((t) => t.x === 510 && t.text === 'GND');
if (!vccPin || !gndPin || !vccNet || !gndNet) throw new Error('supply row incomplete');
add(vccNet.text, '14');
add(gndNet.text, '7');
const evidence = {
  schema_version: 'schematic-label-observations/1.0',
  artifact_sha256: createHash('sha256').update(bytes).digest('hex'),
  groups: [...groups.values()],
  hidden_power: false,
};
console.log(JSON.stringify(evidence, null, 2));
