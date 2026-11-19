import assert from 'node:assert/strict';
import test from 'node:test';
import { extractTopology } from '../../src/core/topology.js';

// Hand-entered observation-layer cases only; no page or hierarchy parser is exercised.
const wire = (id, scope, pins = []) => ({
  id,
  ...(scope === undefined ? {} : { label_scope: scope }),
  net_labels: ['BUS'],
  pins,
});
const group = (wires, pins = []) => ({ wires, pins, net_labels: ['BUS'] });
function check(doc, expected) {
  const original = structuredClone(doc);
  assert.deepEqual(extractTopology(doc), expected);
  assert.deepEqual(doc, original, 'topology extraction must not modify observations');
  const reordered = structuredClone(doc);
  reordered.observations.wires.reverse();
  reordered.observations.crossings.reverse();
  for (const item of reordered.observations.wires) {
    item.pins.reverse();
    item.net_labels.reverse();
  }
  const before = structuredClone(reordered);
  assert.deepEqual(
    extractTopology(reordered),
    expected,
    'observation order must not change groups',
  );
  assert.deepEqual(reordered, before);
}
const doc = (wires, crossings = []) => ({ observations: { wires, crossings } });
const result = (groups, ambiguous = []) => ({
  groups,
  ambiguous_crossings: ambiguous,
  issues: [],
  safe_for_full_netlist: ambiguous.length === 0,
});

test('observation baseline merges the same text in the same explicit label scope', () => {
  check(doc([wire('w1', 'sheet-a'), wire('w2', 'sheet-a')]), result([group(['w1', 'w2'])]));
});
test('observation baseline separates the same text in different explicit label scopes', () => {
  check(
    doc([wire('w1', 'sheet-a'), wire('w2', 'sheet-b')]),
    result([group(['w1']), group(['w2'])]),
  );
});
test('observation baseline treats missing label scope as the existing sheet default', () => {
  check(doc([wire('w1', undefined), wire('w2', 'sheet')]), result([group(['w1', 'w2'])]));
});
test('observation baseline merges different scopes when an explicit component pin is shared', () => {
  check(
    doc([wire('w1', 'sheet-a', ['U1.A']), wire('w2', 'sheet-b', ['U1.A'])]),
    result([group(['w1', 'w2'], ['U1.A'])]),
  );
});
test('observation baseline keeps two scopes separate at an ambiguous crossing and marks unsafe', () => {
  check(
    doc(
      [wire('w1', 'sheet-a'), wire('w2', 'sheet-b')],
      [{ id: 'x1', wire_a: 'w1', wire_b: 'w2', resolution: 'ambiguous' }],
    ),
    result([group(['w1']), group(['w2'])], ['x1']),
  );
});
test('observation baseline ambiguity remains unsafe but does not undo an explicit same-scope label merge', () => {
  check(
    doc(
      [wire('w1', 'sheet-a'), wire('w2', 'sheet-a')],
      [{ id: 'x1', wire_a: 'w1', wire_b: 'w2', resolution: 'ambiguous' }],
    ),
    result([group(['w1', 'w2'])], ['x1']),
  );
});
test('observation baseline ambiguity remains unsafe but does not undo an explicit shared pin merge', () => {
  check(
    doc(
      [wire('w1', 'sheet-a', ['U1.A']), wire('w2', 'sheet-b', ['U1.A'])],
      [{ id: 'x1', wire_a: 'w1', wire_b: 'w2', resolution: 'ambiguous' }],
    ),
    result([group(['w1', 'w2'], ['U1.A'])], ['x1']),
  );
});
