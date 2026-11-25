import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
const [readbackPath, sourcePath, artifactPath] = process.argv.slice(2);
const readback = JSON.parse(readFileSync(readbackPath, 'utf8'));
const source = readFileSync(sourcePath);
const artifact = readFileSync(artifactPath);
const groups = new Map();
for (const [index, comp] of readback.comps.entries()) {
  const row = readback.rows[index];
  const rowNets = readback.net.filter((n) => Math.abs(n.ty - row) < 1).sort((a, b) => a.tx - b.tx);
  if (rowNets.length !== 2) throw new Error(`row ${index} expected 2 net labels`);
  for (const [pin, netLabel] of [
    ['1', rowNets[0].text],
    ['2', rowNets[1].text],
  ]) {
    if (!groups.has(netLabel))
      groups.set(netLabel, { terminals: [], referenceGround: netLabel === 'GND' });
    groups.get(netLabel).terminals.push([comp.id, pin]);
  }
}
const evidence = {
  schema_version: 'schematic-readback/1.0',
  backend: 'circuitikz',
  source_sha256: createHash('sha256').update(source).digest('hex'),
  artifact_sha256: createHash('sha256').update(artifact).digest('hex'),
  groups: [...groups.values()],
};
console.log(JSON.stringify(evidence, null, 2));
