import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { renderSchematic } from '../../src/render/index.js';

const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/opamp-${name}.ir.json`, import.meta.url), 'utf8'));
const archived = (name) =>
  readFileSync(new URL(`../../docs/evidence/opamp-backends/${name}`, import.meta.url));

const options = {
  preset: 'default',
  powerPresentation: {
    diagram_context: 'analog_analysis',
    user_settings: { supply_pins: 'show', hidden_power_annotation: 'show' },
  },
};

test('current op-amp sources reproduce the four archived show sources byte-for-byte', () => {
  for (const name of ['inverting', 'noninverting']) {
    const ir = fixture(name);
    for (const [backend, file] of [
      ['circuitikz', `circuitikz-${name}-show.tex`],
      ['schemdraw', `schemdraw-${name}-show.py`],
    ]) {
      const source = renderSchematic(ir, { ...options, backend }).source;
      assert.equal(source, archived(file).toString('utf8'), `${backend} ${name}`);
    }
  }
});
