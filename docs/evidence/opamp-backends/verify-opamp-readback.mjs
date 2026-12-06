import { createHash } from 'node:crypto';
import { readBounded, readUniqueJson } from '../../../scripts/bounded-read.mjs';
import { compareTerminalReadback } from '../../../src/core/connectivity-readback.js';

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const invalid = () => {
  throw new Error('OPAMP_READBACK_INVALID');
};
const netName = /^(?:VIN|VOUT|FB|GND|VCC|VEE)$/u;

// Check the fixed reader's redundant U1 labels/visibility against its groups.
// A group with only resistor pins has no literal net name in this receipt.
function checkObservations(evidence) {
  if (
    !isRecord(evidence) ||
    evidence.schema_version !== 'opamp-label-observations/1.0' ||
    !['circuitikz', 'schemdraw'].includes(evidence.backend) ||
    typeof evidence.hidden_power !== 'boolean' ||
    evidence.opamp?.id !== 'U1' ||
    !isRecord(evidence.opamp.terminals) ||
    !Array.isArray(evidence.groups)
  )
    invalid();
  const reference =
    typeof evidence.legend === 'string'
      ? /^Reference\s*ground\s*\(SPICE\s*node\s*0\):\s*([A-Z]+)$/u.exec(evidence.legend)?.[1]
      : undefined;
  if (!reference || !netName.test(reference)) invalid();
  const expectedPins = ['IN_PLUS', 'IN_MINUS', 'OUT'];
  if (!evidence.hidden_power) expectedPins.push('V_PLUS', 'V_MINUS');
  const pins = evidence.opamp.terminals;
  if (
    Object.keys(pins).length !== expectedPins.length ||
    !expectedPins.every((pin) => typeof pins[pin] === 'string' && netName.test(pins[pin]))
  )
    invalid();

  const seenPins = new Set();
  const seenLabels = new Set();
  let referenceGroups = 0;
  for (const group of evidence.groups) {
    if (
      !isRecord(group) ||
      typeof group.referenceGround !== 'boolean' ||
      !Array.isArray(group.terminals)
    )
      invalid();
    if (group.referenceGround) referenceGroups++;
    const labels = new Set();
    for (const pair of group.terminals) {
      if (!Array.isArray(pair) || pair.length !== 2) invalid();
      const [id, pin] = pair;
      if (id !== 'U1') continue;
      if (!expectedPins.includes(pin) || seenPins.has(pin)) invalid();
      seenPins.add(pin);
      labels.add(pins[pin]);
    }
    if (labels.size > 1) invalid();
    for (const label of labels) {
      if (seenLabels.has(label) || group.referenceGround !== (label === reference)) invalid();
      seenLabels.add(label);
    }
  }
  if (referenceGroups !== 1 || seenPins.size !== expectedPins.length) invalid();
}

const [fixturePath, evidencePath, svgPath] = process.argv.slice(2);
if (!fixturePath || !evidencePath || !svgPath)
  throw new Error('usage: verify-opamp-readback.mjs <fixture> <readback> <svg>');
const ir = readUniqueJson(fixturePath, 128 * 1024, 'fixture');
const evidence = readUniqueJson(evidencePath, 128 * 1024, 'readback');
const svg = readBounded(svgPath, 256 * 1024, 'svg');
const digest = createHash('sha256').update(svg).digest('hex');
if (digest !== evidence?.artifact_sha256) throw new Error('readback artifact digest mismatch');
checkObservations(evidence);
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
