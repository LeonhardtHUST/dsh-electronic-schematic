import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const dir = new URL('../../docs/evidence/eda-client-netlist-rc-2026-12-06/', import.meta.url);
const read = (name) => JSON.parse(readFileSync(new URL(name, dir), 'utf8'));

test('the RC sidecar nets match the client groups', () => {
  const sidecar = read('sidecar-groups.json');
  const expected = read('groups.expected.json');
  const normalized = {};
  for (const sheet of sidecar.sheets) {
    for (const net of sheet.nets) normalized[net.name] = [...new Set(net.pins)].sort();
  }
  const expectedSorted = Object.fromEntries(
    Object.entries(expected).map(([name, pins]) => [name, [...pins].sort()]),
  );
  assert.deepEqual(normalized, expectedSorted);
});
