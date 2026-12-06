import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const root = new URL('../../docs/evidence/rlc-current-2026-12-06/', import.meta.url);
const read = (name) => readFileSync(new URL(name, root));
const readJson = (name) => JSON.parse(read(name).toString('utf8'));
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

test('the current CircuitikZ build keeps its source and SVG byte-identical', () => {
  const manifest = readJson('manifest.json');
  assert.equal(sha256(read('circuitikz.diagram.tex')), manifest.source.sha256);
  assert.equal(sha256(read('circuitikz.diagram.svg')), manifest.artifact.sha256);
  const source = read('circuitikz.diagram.tex').toString('utf8');
  assert.match(source, /at \(1,0\) \{\$\+\$\}/u);
  assert.match(source, /at \(3,0\) \{\$-\$\}/u);
});

test('the compiled SVG still yields the fixed RLC groups and split polarity', () => {
  const receipt = readJson('readback-receipt.json');
  const polarity = readJson('polarity.json');
  const pins = (group) => group.terminals.map(([ref, pin]) => `${ref}.${pin}`).sort();
  assert.deepEqual(pins(receipt.groups[0]), ['R1.1', 'V1.1']);
  assert.deepEqual(pins(receipt.groups[1]), ['C1.2', 'L1.2', 'V1.2']);
  assert.equal(receipt.groups[1].referenceGround, true);
  assert.deepEqual(pins(receipt.groups[2]), ['C1.1', 'L1.1', 'R1.2']);
  assert.equal(polarity.matches_expected_pin_sides, true);
  assert.equal(polarity.positive.side_of_centre, 'left');
  assert.equal(polarity.negative.side_of_centre, 'right');
});
