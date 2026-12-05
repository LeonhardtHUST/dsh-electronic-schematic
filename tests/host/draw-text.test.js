import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createOperations } from '../../src/host/operations.js';

const text = readFileSync(new URL('../fixtures/rlc-series-parallel.txt', import.meta.url), 'utf8');
const request = { action: 'draw_text', options: { text } };
const workbench = (config) =>
  createOperations({ ctx: {}, active: new Set(), readConfig: () => config ?? {} });

test('draw_text keeps one editable IR across backends and honors a configured strict preset', async () => {
  const { operate } = workbench({ backend: 'schemdraw' });
  const preview = await operate(request);
  assert.equal(preview.ok, true, preview.error?.message);
  assert.equal(preview.data.format, 'svg');
  assert.equal(preview.data.report.preset, 'default');
  assert.equal(preview.data.ir.nets.GND.spice_ground, true);
  assert.equal(preview.data.ir.components[0].terminals[1], 'VIN');
  for (const [backend, format] of [
    ['circuitikz', 'tex'],
    ['schemdraw', 'py'],
  ]) {
    const source = await operate({ action: 'draw_text', options: { text, backend } });
    assert.equal(source.ok, true, source.error?.message);
    assert.equal(source.data.format, format);
    assert.equal(source.data.report.source_execution, 'not-executed');
    assert.deepEqual(source.data.ir, preview.data.ir);
    assert.equal(source.data.report.topology_fingerprint, preview.data.report.topology_fingerprint);
    assert.equal(source.data.job.configHash, preview.data.job.configHash);
  }
  // The configured preset is an operator decision: explicit text authoring is
  // not a channel for producing unverified output under a strict profile.
  for (const preset of ['gbt-strict', 'iec-standard']) {
    const refused = await workbench({ preset }).operate(request);
    assert.equal(refused.ok, false, preset);
    assert.equal(refused.error.code, 'SYMBOL_UNVERIFIED', preset);
  }
});

test('draw_text refuses free-form prompts, attachments, source execution and unsupported text', async () => {
  const { operate } = workbench();
  for (const [raw, env, code] of [
    [{ ...request, prompt: 'PRIVATE_TEST_LINE' }, {}, 'INVALID_REQUEST'],
    [{ ...request, ir: {} }, {}, 'INVALID_REQUEST'],
    [{ ...request, options: { ...request.options, execute: true } }, {}, 'INVALID_REQUEST'],
    [{ ...request, options: { ...request.options, backend: 'auto' } }, {}, 'INVALID_REQUEST'],
    [request, { attachments: [{ type: 'image' }] }, 'INVALID_REQUEST'],
    [{ ...request, options: { text: 'PRIVATE_TEST_LINE' } }, {}, 'PASSIVE_TEXT_UNSUPPORTED'],
    [{ action: 'draw_text' }, {}, 'PASSIVE_TEXT_UNSUPPORTED'],
  ]) {
    const reply = await operate(raw, env);
    assert.equal(reply.ok, false);
    assert.equal(reply.error.code, code);
    assert.ok(!JSON.stringify(reply).includes('PRIVATE_TEST_LINE'));
    assert.equal(Object.hasOwn(reply, 'data'), false);
  }
  assert.equal(
    (await workbench({ enabled: false }).operate(request)).error.code,
    'SCHEMATIC_DISABLED',
  );
});
