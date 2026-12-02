import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const receipt = JSON.parse(readFileSync(new URL('receipt.json', import.meta.url), 'utf8'));
assert.equal(receipt.scope, 'transcribed-settled-host-observations');
assert.equal(receipt.completed, true);
assert.equal(receipt.calls.length, 8);
const drawing = receipt.calls.filter(({ action }) => ['draw_text', 'render'].includes(action));
assert.deepEqual(drawing, [
  { action: 'draw_text', backend: 'svg', ok: true, bytes: 9700 },
  { action: 'draw_text', backend: 'svg', ok: false, code: 'PASSIVE_TEXT_UNSUPPORTED', bytes: 118 },
  { action: 'render', backend: 'circuitikz', ok: true, bytes: 9782 },
  { action: 'render', backend: 'schemdraw', ok: true, bytes: 10251 },
]);
assert.equal(receipt.matched_route_attempts, 7);
assert.equal(receipt.attempts_with_heavy_tool, 6);
assert.deepEqual(receipt.final_host_tools, ['schematic_status', 'schematic_activate']);
assert.equal(receipt.artifacts_archived, false);
console.log(JSON.stringify({ scope: 'transcribed-receipt-consistency-only', consistent: true }));
