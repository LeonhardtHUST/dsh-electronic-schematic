import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { exportSpice, topologyFingerprint } from '../../src/core/index.js';
import { renderSchematic } from '../../src/render/index.js';

const fixture = () =>
  JSON.parse(
    readFileSync(new URL('../fixtures/rlc-series-parallel.ir.json', import.meta.url), 'utf8'),
  );

test('a simulator reference uses a text-only legend, without asserting physical earthing', () => {
  const ir = fixture();
  // Keep a net named GND, but explicitly designate a different reference.
  delete ir.nets.GND.spice_ground;
  ir.nets.VOUT.spice_ground = true;
  const before = structuredClone(ir);
  const netlist = exportSpice(ir);
  const preview = renderSchematic(ir, { backend: 'svg', preset: 'default' });
  const marker = /<g data-reference-ground="([^"]*)">([^]*?)<\/g>/u.exec(preview.svg);
  assert.ok(marker, 'SVG carries a reference legend');
  assert.equal(marker[1], 'Reference ground (SPICE node 0): VOUT');
  assert.match(marker[2], /^<text\b[^>]*>Reference ground \(SPICE node 0\): VOUT<\/text>$/u);
  for (const backend of ['circuitikz', 'schemdraw']) {
    const result = renderSchematic(ir, { backend, preset: 'default' });
    assert.equal(result.svg, preview.svg);
    assert.match(result.source, /Reference ground \(SPICE node 0\): VOUT/u);
  }
  assert.equal(preview.report.electrical_netlist_unchanged, true);
  assert.equal(preview.report.topology_fingerprint, topologyFingerprint(ir));
  assert.deepEqual(ir, before);
  assert.equal(exportSpice(ir), netlist);
  assert.match(netlist, /^C1 0 GND /m);
});

test('a net named GND without a simulator reference has no reference legend', () => {
  const ir = fixture();
  delete ir.nets.GND.spice_ground;
  const result = renderSchematic(ir, { backend: 'svg', preset: 'default' });
  assert.doesNotMatch(result.svg, /data-reference-ground/u);
  assert.match(result.svg, />GND<\/text>/u);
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
