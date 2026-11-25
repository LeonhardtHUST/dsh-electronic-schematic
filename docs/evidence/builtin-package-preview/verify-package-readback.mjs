import { readFileSync } from 'node:fs';
import { compareTerminalReadback } from '/mnt/d/projects/github/dsh-electronic-schematic/src/core/connectivity-readback.js';
const [fixturePath, evidencePath] = process.argv.slice(2);
if (!fixturePath || !evidencePath)
  throw new Error('usage: verify-opamp-readback.mjs <fixture> <evidence>');
const ir = JSON.parse(readFileSync(fixturePath, 'utf8'));
const evidence = JSON.parse(readFileSync(evidencePath, 'utf8'));
const result = compareTerminalReadback(ir, evidence.groups);
console.log(
  JSON.stringify(
    {
      schema_version: 'opamp-readback-check/1.0',
      scope: 'supplied-groups-only',
      backend: evidence.backend,
      artifact_sha256: evidence.artifact_sha256,
      ...result,
    },
    null,
    2,
  ),
);
process.exitCode = result.matches ? 0 : 2;
