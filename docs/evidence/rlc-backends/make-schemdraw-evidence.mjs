import { createHash } from 'node:crypto';
import { readBounded, readUniqueJson } from '../../../scripts/bounded-read.mjs';
import { executionPolicy } from '../../../src/render/executor.js';
const [readbackPath, sourcePath, artifactPath] = process.argv.slice(2);
const { sourceLimitBytes, artifactLimitBytes } = executionPolicy();
const readback = readUniqueJson(readbackPath, 64 * 1024, 'readback');
const source = readBounded(sourcePath, sourceLimitBytes, 'source');
const artifact = readBounded(artifactPath, artifactLimitBytes, 'artifact');
const artifactSha256 = createHash('sha256').update(artifact).digest('hex');
if (readback.artifact_sha256 !== artifactSha256)
  throw new Error('readback artifact digest mismatch');
const reference = readback.reference_ground_label;
if (!readback.terminals.some((t) => t.net_label === reference))
  throw new Error('SPICE node 0 legend must name a visible net');
const groups = new Map();
for (const t of readback.terminals) {
  if (!groups.has(t.net_label))
    groups.set(t.net_label, {
      terminals: [],
      referenceGround: t.net_label === reference,
    });
  groups.get(t.net_label).terminals.push([t.component_id, t.terminal_id]);
}
const evidence = {
  schema_version: 'schematic-readback/1.0',
  backend: 'schemdraw',
  source_sha256: createHash('sha256').update(source).digest('hex'),
  artifact_sha256: artifactSha256,
  groups: [...groups.values()],
};
console.log(JSON.stringify(evidence, null, 2));
