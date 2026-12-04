import { createHash } from 'node:crypto';
import { readBounded, readUniqueJson } from '../../../scripts/bounded-read.mjs';
import { executionPolicy } from '../../../src/render/executor.js';
import { referenceLegend } from './reference-legend.mjs';

const [readbackPath, sourcePath, artifactPath] = process.argv.slice(2);
const { sourceLimitBytes, artifactLimitBytes } = executionPolicy();
const readback = readUniqueJson(readbackPath, 64 * 1024, 'readback');
const source = readBounded(sourcePath, sourceLimitBytes, 'source');
const artifact = readBounded(artifactPath, artifactLimitBytes, 'artifact');
const artifactSha256 = createHash('sha256').update(artifact).digest('hex');
if (readback.artifact_sha256 !== artifactSha256)
  throw new Error('readback artifact digest mismatch');
const { net: reference } = referenceLegend(
  readback.legend,
  new Set(readback.terminals.map((t) => t.net_label)),
);
const groups = new Map();
for (const { component_id: id, terminal_id: pin, net_label: net } of readback.terminals) {
  if (!groups.has(net)) groups.set(net, { terminals: [], referenceGround: net === reference });
  groups.get(net).terminals.push([id, pin]);
}
const evidence = {
  schema_version: 'schematic-readback/1.0',
  backend: 'circuitikz',
  source_sha256: createHash('sha256').update(source).digest('hex'),
  artifact_sha256: artifactSha256,
  groups: [...groups.values()],
};
console.log(JSON.stringify(evidence, null, 2));
