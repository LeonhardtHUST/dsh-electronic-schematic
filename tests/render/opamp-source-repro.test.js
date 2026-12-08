import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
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

// These two tests check the *record* against archived bytes. They do not rerun
// Schemdraw/CircuiTikZ; `rebuilt_sha256` is the recorded claim from the
// 2026-12-06 backend run, and the rebuilt artifacts are not archived.
test('the recorded Schemdraw build record matches the archived op-amp SVG digests', () => {
  const repro = JSON.parse(
    readFileSync(
      new URL('../../docs/evidence/opamp-backends/repro-2026-12-06.json', import.meta.url),
      'utf8',
    ),
  );
  for (const item of repro.schemdraw_cases) {
    const bytes = archived(item.archived_svg);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), item.archived_sha256, item.case);
    assert.equal(item.rebuilt_sha256, item.archived_sha256, item.case);
    assert.equal(item.match, true, item.case);
    assert.equal(
      createHash('sha256').update(archived(item.source)).digest('hex'),
      item.source_sha256,
      item.case,
    );
  }
});

test('the recorded current-build claim matches the archived op-amp SVG digests', () => {
  const repro = JSON.parse(
    readFileSync(
      new URL('../../docs/evidence/opamp-backends/repro-2026-12-06.json', import.meta.url),
      'utf8',
    ),
  );
  for (const item of repro.cases) {
    const bytes = archived(item.archived_svg);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), item.archived_sha256, item.case);
    assert.equal(item.rebuilt_sha256, item.archived_sha256, item.case);
    assert.equal(item.match, true, item.case);
    assert.equal(
      createHash('sha256').update(archived(item.source)).digest('hex'),
      item.source_sha256,
      item.case,
    );
  }
});

test('current op-amp sources regenerate the four archived show sources byte-for-byte', () => {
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
