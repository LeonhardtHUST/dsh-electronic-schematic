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
const groups = new Map();
const add = (net, id, pin) => {
  if (!groups.has(net)) groups.set(net, { terminals: [], referenceGround: net === 'GND' });
  groups.get(net).terminals.push([id, pin]);
};
const units = texts.filter((t) => /^U1\.[AB] LM393P$/.test(t.text));
for (const [index, unit] of units.entries()) {
  const next =
    units[index + 1]?.y ?? texts.find((t) => t.text === 'U1 shared supply')?.y ?? unit.y + 120;
  const row = texts.filter((t) => t.y > unit.y && t.y < next);
  const leftPins = row.filter((t) => t.x === 245 && /^\d+ IN[+−]$/.test(t.text));
  const leftNets = row.filter((t) => t.x === 190 && t.anchor === 'end');
  const rightPin = row.find((t) => t.x === 455 && /^\d+ OUT$/.test(t.text));
  const rightNet = row.find((t) => t.x === 510 && t.anchor === 'start');
  if (leftPins.length !== 2 || leftNets.length !== 2 || !rightPin || !rightNet)
    throw new Error('unit shape mismatch');
  for (const pin of leftPins) {
    const net = leftNets
      .map((n) => ({ n, d: Math.abs(n.y - (pin.y + 9)) }))
      .sort((a, b) => a.d - b.d)[0];
    if (!net || net.d > 3) throw new Error('no net for ' + pin.text);
    add(net.n.text, 'U1', pin.text.split(' ')[0]);
  }
  add(rightNet.text, 'U1', rightPin.text.split(' ')[0]);
}
const supply = texts.filter((t) => t.y > (units.at(-1)?.y ?? 0));
const vccPin = supply.find((t) => /^8 VCC$/.test(t.text));
const gndPin = supply.find((t) => /^4 GND$/.test(t.text));
const vccNet = supply.find((t) => t.x === 190 && t.text === 'VCC_IC');
const gndNet = supply.find((t) => t.x === 510 && t.text === 'GND');
if (!vccPin || !gndPin || !vccNet || !gndNet) throw new Error('supply incomplete');
add(vccNet.text, 'U1', '8');
add(gndNet.text, 'U1', '4');
for (const id of ['R1', 'R2']) {
  const label = texts.find((t) => t.text === id && t.x === 350);
  if (!label) throw new Error('resistor label missing ' + id);
  const left = texts.find((t) => t.x === 190 && Math.abs(t.y - (label.y + 47)) < 2);
  const right = texts.find((t) => t.x === 510 && Math.abs(t.y - (label.y + 47)) < 2);
  if (!left || !right) throw new Error('resistor nets missing ' + id);
  add(left.text, id, '1');
  add(right.text, id, '2');
}
const evidence = {
  schema_version: 'schematic-label-observations/1.0',
  artifact_sha256: createHash('sha256').update(bytes).digest('hex'),
  groups: [...groups.values()],
  hidden_power: false,
};
console.log(JSON.stringify(evidence, null, 2));
