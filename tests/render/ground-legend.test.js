import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { renderSchematic } from '../../src/render/index.js';

const fixture = () =>
  JSON.parse(
    readFileSync(new URL('../fixtures/rlc-series-parallel.ir.json', import.meta.url), 'utf8'),
  );

// The built-in preview is a candidate rendering: this pins what we draw, not standard compliance.
test('the SVG preview marks SPICE node 0 with an earth glyph and the same wording as source backends', () => {
  const ir = fixture();
  const svg = renderSchematic(ir, { backend: 'svg', preset: 'default' });
  const tex = renderSchematic(ir, { backend: 'circuitikz', preset: 'default' });
  const marker = /data-reference-ground="([^"]*)"/u.exec(svg.svg);
  assert.ok(marker, 'SVG carries a reference-ground marker');
  assert.equal(marker[1], 'Reference ground (SPICE node 0): GND');
  assert.match(tex.source, /Reference ground \(SPICE node 0\): GND/u);
  const start = svg.svg.indexOf('data-reference-ground=');
  const glyph = svg.svg.slice(start, svg.svg.indexOf('</g>', start));
  assert.equal((glyph.match(/<line\b/gu) ?? []).length, 4, 'stem plus three plates');
  assert.equal(svg.report.electrical_netlist_unchanged, true);
});

test('two explicit reference grounds keep the legend out and warn instead', () => {
  const ir = fixture();
  ir.nets.VOUT = { ...ir.nets.VOUT, spice_ground: true };
  const result = renderSchematic(ir, { backend: 'svg', preset: 'default' });
  assert.equal(/data-reference-ground/u.test(result.svg), false);
  assert.ok(
    result.warnings.some((warning) => /Multiple explicit reference grounds/u.test(warning)),
  );
});

test('hiding ground references removes the SVG legend', () => {
  const ir = fixture();
  const hidden = renderSchematic(ir, {
    backend: 'svg',
    preset: 'default',
    powerPresentation: {
      diagram_context: 'spice_simulation',
      user_settings: { ground_references: 'hide' },
    },
  });
  assert.equal(/data-reference-ground/u.test(hidden.svg), false);
  const shown = renderSchematic(ir, {
    backend: 'svg',
    preset: 'default',
    powerPresentation: {
      diagram_context: 'spice_simulation',
      user_settings: { ground_references: 'show' },
    },
  });
  assert.match(shown.svg, /data-reference-ground="Reference ground \(SPICE node 0\): GND"/u);
});
