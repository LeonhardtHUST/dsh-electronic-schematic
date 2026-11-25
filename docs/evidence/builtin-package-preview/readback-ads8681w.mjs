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
    return { x: Number(a.x), y: Number(a.y), text: strip(m[2]) };
  })
  .filter((t) => t.text);
const groups = new Map();
const add = (net, pin) => {
  if (!groups.has(net)) groups.set(net, { terminals: [], referenceGround: net === 'AGND' });
  groups.get(net).terminals.push(['U1', pin]);
};
const pins = texts.filter((t) => /^\d+ \S/.test(t.text) && [35, 275, 515].includes(t.x));
for (const pin of pins) {
  const match = pin.text.match(/^(\d+) /);
  const net = texts.find(
    (t) => t.x === pin.x && Math.abs(t.y - (pin.y + 34)) < 2 && !/^\d+ /.test(t.text),
  );
  if (!net) throw new Error(`net missing for ${pin.text}`);
  add(net.text, match[1]);
}
const evidence = {
  schema_version: 'schematic-label-observations/1.0',
  artifact_sha256: createHash('sha256').update(bytes).digest('hex'),
  groups: [...groups.values()],
  hidden_power: false,
};
console.log(JSON.stringify(evidence, null, 2));
