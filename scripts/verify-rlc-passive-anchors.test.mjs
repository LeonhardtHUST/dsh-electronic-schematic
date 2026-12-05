import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { checkPassiveAnchors, verifyArchive } from './verify-rlc-passive-anchors.mjs';

const root = new URL('../docs/evidence/rlc-backends/', import.meta.url);
const read = (name) => JSON.parse(readFileSync(new URL(name, root), 'utf8'));
const input = (backend) => {
  const labels = read(`${backend}.readback.json`);
  const geometry = Object.fromEntries(
    ['resistor', 'capacitor', 'inductor'].map((kind) => [kind, read(`${kind}-geometry.json`)]),
  );
  return { backend, labels, geometry, artifactSha256: labels.artifact_sha256 };
};
const pins = (labels, designator) =>
  labels.terminals.filter(({ component_id }) => component_id === designator);
function reject(value, reason) {
  assert.throws(() => checkPassiveAnchors(value), {
    code: 'RLC_PASSIVE_BINDING_INVALID',
    message: reason,
  });
}

test('archive join binds both independent sets of passive evidence to actual SVG bytes', () => {
  const result = verifyArchive();
  assert.equal(result.runtime_release, false);
  assert.deepEqual(
    result.artifacts.map(({ artifact, artifact_bytes }) => [artifact, artifact_bytes]),
    [
      ['circuitikz.diagram.svg', 23019],
      ['schemdraw.diagram.svg', 5262],
    ],
  );
  assert.deepEqual(
    result.artifacts.map(({ anchor_check }) => anchor_check),
    ['fixed-row-offset-and-label-side', 'observed-dot-centres'],
  );
  for (const { symbols } of result.artifacts) {
    assert.deepEqual(symbols, [
      { designator: 'R1', left_net: 'VIN', right_net: 'VOUT' },
      { designator: 'C1', left_net: 'VOUT', right_net: 'GND' },
      { designator: 'L1', left_net: 'VOUT', right_net: 'GND' },
    ]);
  }
});

test('matching filenames do not excuse a wrong artifact digest or duplicated terminal', () => {
  const data = input('circuitikz');
  const archivedDigest = data.geometry.capacitor.circuitikz.artifact_sha256;
  data.geometry.capacitor.circuitikz.artifact_sha256 =
    data.geometry.capacitor.schemdraw.artifact_sha256;
  reject(data, 'geometry-receipt-mismatch');
  data.geometry.capacitor.circuitikz.artifact_sha256 = archivedDigest;
  data.labels.artifact_sha256 = '0'.repeat(64);
  reject(data, 'label-receipt-mismatch');
  data.labels.artifact_sha256 = data.artifactSha256;
  const [pin] = pins(data.labels, 'L1');
  data.labels.terminals.push(pin);
  reject(data, 'unexpected-terminal-count');
});

test('CircuiTikZ joins the actual label anchor, not the translation alone or an arbitrary common row offset', () => {
  const inside = input('circuitikz');
  const [, right] = pins(inside.labels, 'R1');
  const printed = inside.labels.net.find(({ tx, ty }) => tx === right.net_x && ty === right.net_y);
  // 100 is right of the pin at 92.7815 as a translation, but the actual
  // label anchor adds the SVG text origin x=-20.604526 and is inside.
  printed.tx = right.net_x = 100;
  reject(inside, 'label-slot-mismatch');

  const shifted = input('circuitikz');
  // Equal changes preserve inter-row spacing and all supplied net associations.
  for (const terminal of shifted.labels.terminals) terminal.net_y += 20;
  for (const text of shifted.labels.net) text.ty += 20;
  reject(shifted, 'label-axis-offset-mismatch');

  const other = input('circuitikz');
  other.artifactSha256 = other.labels.artifact_sha256 = '0'.repeat(64);
  for (const row of Object.values(other.geometry))
    row.circuitikz.artifact_sha256 = other.artifactSha256;
  reject(other, 'unknown-text-origin');
});

test('identical net partitions are insufficient if anchors or text rows disagree', () => {
  const schemdraw = input('schemdraw');
  const [dot] = pins(schemdraw.labels, 'L1');
  dot.dot_y += 1;
  reject(schemdraw, 'dot-anchor-mismatch');
  dot.dot_y -= 1;
  dot.label_y += 1;
  reject(schemdraw, 'label-placement-mismatch');
  const circuitikz = input('circuitikz');
  const capacitorPins = pins(circuitikz.labels, 'C1');
  const previousRow = capacitorPins[0].net_y;
  for (const pin of capacitorPins) pin.net_y += 68;
  reject(circuitikz, 'unbound-text-row');
  for (const text of circuitikz.labels.net.filter(({ ty }) => ty === previousRow)) text.ty += 68;
  reject(circuitikz, 'label-axis-offset-mismatch');
  const duplicate = input('circuitikz');
  duplicate.geometry.inductor.circuitikz.lead_anchor_endpoints =
    duplicate.geometry.capacitor.circuitikz.terminal_anchors;
  reject(duplicate, 'duplicate-geometry-row');
  const inside = input('circuitikz');
  pins(inside.labels, 'R1')[0].net_x = 30;
  reject(inside, 'label-slot-mismatch');
});
