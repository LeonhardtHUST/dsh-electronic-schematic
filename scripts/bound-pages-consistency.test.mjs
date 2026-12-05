import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { GROUPS } from './verify-eprj3-bound-pages-enet.mjs';

// The bound-page terminal table is archived in four places: this verifier's
// constant, its expected-groups copy, the export manifest's observation, and
// the two-sheet sidecar readback. Each consumer is checked separately; this
// cross-check keeps a renamed or re-pinned copy from drifting silently.
const read = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const canonical = (groups) =>
  Object.fromEntries(
    Object.entries(groups)
      .map(([net, pins]) => [net, [...pins].sort()])
      .sort(([a], [b]) => a.localeCompare(b)),
  );

test('the four archived bound-page terminal tables agree', () => {
  const sidecar = read('docs/evidence/eprj3-passive/bound-pages.readback.json');
  const union = {};
  for (const rows of Object.values(sidecar.sheets)) {
    for (const { name, pins } of rows) (union[name] ??= []).push(...pins);
  }
  const table = canonical(GROUPS);
  assert.deepEqual(table, {
    NET_1: ['R1.1', 'R3.1'],
    NET_2: ['R3.2', 'R4.1'],
    NET_4: ['R1.2', 'R2.1'],
    REF: ['R2.2', 'R4.2'],
  });
  for (const [label, groups] of [
    ['groups.expected.json', read('docs/evidence/eda-client-two-page/groups.expected.json')],
    ['manifest.json observed', read('docs/evidence/eda-client-two-page/manifest.json').observed],
    ['bound-pages.readback.json union', union],
  ])
    assert.deepEqual(canonical(groups), table, label);
});

test('the verifier reference set is derived from the same terminal table', () => {
  const refs = new Set(Object.keys(GROUPS));
  assert.deepEqual([...refs].sort(), ['NET_1', 'NET_2', 'NET_4', 'REF']);
  const components = new Set(
    Object.values(GROUPS)
      .flat()
      .map((terminal) => terminal.split('.')[0]),
  );
  assert.deepEqual([...components].sort(), ['R1', 'R2', 'R3', 'R4']);
  // A terminal may not appear in two nets; that would silently merge them.
  const seen = new Set();
  for (const pins of Object.values(GROUPS)) {
    for (const pin of pins) {
      assert.equal(seen.has(pin), false, `${pin} appears twice`);
      seen.add(pin);
    }
  }
});
