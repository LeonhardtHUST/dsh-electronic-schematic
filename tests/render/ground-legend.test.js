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

test('earth and return names do not merge or select node zero across outputs', () => {
  const ir = fixture();
  ir.nets = { VIN: {}, VOUT: {}, PE: {}, FE: {}, GND: {} };
  ir.components[0].terminals['2'] = 'PE';
  ir.components[2].terminals['2'] = 'FE';
  const before = structuredClone(ir);
  assert.throws(() => exportSpice(ir), /require exactly one explicit SPICE reference ground/u);
  const names = ['PE', 'FE', 'GND'];
  for (const backend of ['svg', 'circuitikz', 'schemdraw']) {
    const result = renderSchematic(ir, { backend });
    assert.doesNotMatch(result.svg, /data-reference-ground/u);
    for (const [i, id] of ['V1', 'L1', 'C1'].entries())
      assert.equal(result.report.components.find((row) => row.id === id)?.terminals['2'], names[i]);
    for (const net of names) assert.ok(result.svg.includes(`>${net}</text>`));
    if (result.source) assert.doesNotMatch(result.source, /SPICE node 0/u);
  }
  assert.deepEqual(ir, before);

  ir.nets.VOUT.spice_ground = true;
  const netlist = exportSpice(ir);
  assert.match(netlist, /^V1 VIN PE DC 10$/mu);
  assert.match(netlist, /^L1 0 FE 10m$/mu);
  assert.match(netlist, /^C1 0 GND 100n$/mu);
  for (const backend of ['svg', 'circuitikz', 'schemdraw']) {
    const result = renderSchematic(ir, { backend });
    assert.match(result.svg, /data-reference-ground="Reference ground \(SPICE node 0\): VOUT"/u);
    assert.equal(result.report.topology_fingerprint, topologyFingerprint(ir));
  }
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

test('all backends reject an overlong composite reference legend instead of abbreviating its net', () => {
  const prefix = 'Reference ground (SPICE node 0): ';
  const nameAtLimit = 'X'.repeat(499 - prefix.length) + 'Z';
  for (const suffix of ['', '2']) {
    const net = nameAtLimit + suffix;
    const ir = fixture();
    ir.nets[net] = ir.nets.GND;
    delete ir.nets.GND;
    for (const component of ir.components) {
      if (component.terminals['2'] === 'GND') component.terminals['2'] = net;
    }
    const before = structuredClone(ir);
    for (const backend of ['svg', 'circuitikz', 'schemdraw']) {
      if (!suffix) {
        const result = renderSchematic(ir, { backend });
        assert.ok(result.svg.includes(`data-reference-ground="${prefix}${net}"`));
        assert.ok(result.svg.includes(`>${prefix}${net}</text>`));
        if (result.source) assert.ok(result.source.includes(prefix + net));
      } else {
        assert.throws(() => renderSchematic(ir, { backend }), {
          code: 'RENDER_UNSUPPORTED',
          message: /SPICE node 0 legend.*maximum 500/u,
        });
        const hidden = renderSchematic(ir, {
          backend,
          powerPresentation: { user_settings: { ground_references: 'hide' } },
        });
        assert.doesNotMatch(hidden.svg, /data-reference-ground/u);
        assert.ok(hidden.svg.includes(`>${net}</text>`));
      }
    }
    assert.deepEqual(ir, before);
  }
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
