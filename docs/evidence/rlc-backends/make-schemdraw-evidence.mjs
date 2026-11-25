import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
const [readbackPath, sourcePath, artifactPath] = process.argv.slice(2);
const readback = JSON.parse(readFileSync(readbackPath, 'utf8'));
const source = readFileSync(sourcePath);
const artifact = readFileSync(artifactPath);
const groups = new Map();
for (const t of readback.terminals) {
  if (!groups.has(t.net_label))
    groups.set(t.net_label, {
      terminals: [],
      referenceGround: t.net_label === readback.reference_ground_label,
    });
  groups.get(t.net_label).terminals.push([t.component_id, t.terminal_id]);
}
const evidence = {
  schema_version: 'schematic-readback/1.0',
  backend: 'schemdraw',
  source_sha256: createHash('sha256').update(source).digest('hex'),
  artifact_sha256: createHash('sha256').update(artifact).digest('hex'),
  groups: [...groups.values()],
};
console.log(JSON.stringify(evidence, null, 2));
