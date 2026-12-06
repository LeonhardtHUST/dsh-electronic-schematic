import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const dir = new URL('../../docs/evidence/eda-client-flat-two-sheet-2026-12-06/', import.meta.url);
const read = (name) => JSON.parse(readFileSync(new URL(name, dir), 'utf8'));

test('the sidecar per-sheet nets union to the client whole-project groups', () => {
  const sidecar = read('sidecar-groups.json');
  const expected = read('groups.expected.json');
  const union = new Map();
  for (const sheet of sidecar.sheets) {
    for (const net of sheet.nets) {
      const pins = union.get(net.name) ?? [];
      pins.push(...net.pins);
      union.set(net.name, pins);
    }
  }
  const normalized = Object.fromEntries(
    [...union].map(([name, pins]) => [name, [...new Set(pins)].sort()]),
  );
  const expectedSorted = Object.fromEntries(
    Object.entries(expected).map(([name, pins]) => [name, [...pins].sort()]),
  );
  assert.deepEqual(normalized, expectedSorted);
});
