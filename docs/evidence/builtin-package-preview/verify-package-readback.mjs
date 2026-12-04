import { createHash } from 'node:crypto';
import { readBounded, readUniqueJson } from '../../../scripts/bounded-read.mjs';
import { compareTerminalReadback } from '../../../src/core/connectivity-readback.js';
import { validateIRLifecycle } from '../../../src/core/ir-lifecycle.js';

const [fixturePath, evidencePath, svgPath] = process.argv.slice(2);
if (!fixturePath || !evidencePath || !svgPath)
  throw new Error('usage: verify-package-readback.mjs <fixture> <readback> <svg>');
const ir = readUniqueJson(fixturePath, 128 * 1024, 'fixture');
const evidence = readUniqueJson(evidencePath, 128 * 1024, 'readback');
// This entry point consumes the historical package grouping envelope only.
// Other receipts, even with a correct artifact digest, have different meanings.
const evidenceFields = ['schema_version', 'artifact_sha256', 'groups', 'hidden_power'];
if (
  evidence === null ||
  typeof evidence !== 'object' ||
  Array.isArray(evidence) ||
  Object.keys(evidence).length !== evidenceFields.length ||
  !evidenceFields.every((field) => Object.hasOwn(evidence, field)) ||
  evidence.schema_version !== 'schematic-label-observations/1.0' ||
  typeof evidence.artifact_sha256 !== 'string' ||
  evidence.artifact_sha256.length !== 64 ||
  !/^[0-9a-f]{64}$/u.test(evidence.artifact_sha256) ||
  typeof evidence.hidden_power !== 'boolean' ||
  !Array.isArray(evidence.groups)
)
  throw new Error('PACKAGE_READBACK_INVALID');
const artifact = readBounded(svgPath, 256 * 1024, 'svg');
const digest = createHash('sha256').update(artifact).digest('hex');
if (evidence.artifact_sha256 !== digest) throw new Error('readback artifact digest mismatch');

// The historical package SVGs omit a node-zero legend. Their software-derived
// reference flags are not observations. Validate the unmodified IR first,
// then project out the reference flags for the terminal grouping comparison.
validateIRLifecycle(ir);
const projected = structuredClone(ir);
for (const net of Object.values(projected.nets)) delete net.spice_ground;
const observed = evidence.groups.map(({ referenceGround, ...group }) => {
  if (typeof referenceGround !== 'boolean') throw new Error('invalid legacy reference flag');
  return { ...group, referenceGround: false };
});
const result = compareTerminalReadback(projected, observed);
console.log(
  JSON.stringify(
    {
      schema_version: 'package-terminal-readback-check/1.0',
      scope: 'supplied-terminal-groups-only',
      reference_ground: 'not-evaluated',
      artifact_sha256: digest,
      ...result,
    },
    null,
    2,
  ),
);
process.exitCode = result.matches ? 0 : 2;
