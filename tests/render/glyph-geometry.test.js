import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { auditReport, measureGeometry } from '../../scripts/audit-glyph-geometry.mjs';
import { renderSchematic } from '../../src/render/index.js';

// This pins our own candidate drawing so renderer edits cannot silently drift the
// geometry recorded in docs/standards-audit/glyph-records.yaml. It is not a standard check.
test('built-in preview geometry still matches the recorded candidate values', () => {
  const report = auditReport();
  assert.equal(report.runtime_release, false);
  assert.equal(report.matches, true, JSON.stringify(report.measured.filter((m) => !m.matches)));
  const recorded = new URL('../../docs/standards-audit/geometry-audit.json', import.meta.url);
  assert.deepEqual(report, JSON.parse(readFileSync(recorded, 'utf8')));
  assert.equal(report.measured.length, 18);
  assert.deepEqual(
    report.measured
      .filter(({ id }) => /^switch\.spst\.(?:open-)?blade$/u.test(id))
      .map(({ id, actual }) => [id, actual]),
    [
      ['switch.spst.blade', 0],
      ['switch.spst.open-blade', 25],
    ],
  );
  for (const entry of measureGeometry()) assert.ok(entry.expected !== undefined, entry.id);
});

test('each RLC candidate requires an unambiguous component group', () => {
  const ir = JSON.parse(
    readFileSync(new URL('../fixtures/rlc-series-parallel.ir.json', import.meta.url), 'utf8'),
  );
  const { svg } = renderSchematic(ir, { backend: 'svg', preset: 'default' });
  for (const [designator, id] of [
    ['V1', 'power.dc-voltage-source.circle'],
    ['R1', 'passive.resistor.rect'],
    ['C1', 'passive.capacitor.plates'],
    ['L1', 'passive.inductor.semicircles'],
  ]) {
    const opening = new RegExp(`<g data-component="${designator}"[^>]*>`, 'u');
    const original = opening.exec(svg)?.[0];
    assert.ok(original);
    // The extra group deliberately has no valid geometry. Finding an earlier
    // valid occurrence of the same ID must not hide the duplicate.
    const ambiguous = svg.replace(/<\/svg>/u, `${original}<rect width="1" height="1"/></g></svg>`);
    const measured = measureGeometry({ rlcSvg: ambiguous });
    assert.equal(measured.find((item) => item.id === id).matches, false, designator);
    assert.equal(measured.find((item) => item.id === 'logic.and.rectangular').matches, true);
  }
});

test('candidate geometry refuses to measure pre-transform coordinates', () => {
  const ir = JSON.parse(
    readFileSync(new URL('../fixtures/rlc-series-parallel.ir.json', import.meta.url), 'utf8'),
  );
  const { svg } = renderSchematic(ir, { backend: 'svg', preset: 'default' });
  const measure = (rlcSvg) => measureGeometry({ rlcSvg });
  assert.equal(measure(svg).find(({ id }) => id === 'passive.resistor.rect').matches, true);
  for (const changed of [
    svg.replace(/<svg\b/u, '<svg transform="scale(2 1)"'),
    svg.replace(
      '<g data-component="R1"',
      '<g data-component="R1" transform=\'matrix(-1 0 0 1 700 0)\'',
    ),
    svg.replace(/(<g data-component="R1"[^>]*>.*?)<line\b/u, '$1<line transform="translate(3 0)"'),
  ]) {
    assert.ok(changed !== svg);
    const checked = measure(changed);
    assert.equal(checked.find(({ id }) => id === 'passive.resistor.rect').matches, false);
    assert.equal(checked.find(({ id }) => id === 'logic.and.rectangular').matches, true);
  }
});

test('junction audit requires one solid dot at both the T touch and the X intersection', () => {
  const ir = JSON.parse(
    readFileSync(
      new URL('../fixtures/connected-junction-preview.ir.json', import.meta.url),
      'utf8',
    ),
  );
  const { svg } = renderSchematic(ir, { backend: 'svg', preset: 'default' });
  const t = /<g aria-label="x-t: connected">.*?<\/g>/u.exec(svg)?.[0];
  const x = /<g aria-label="x-x: connected">.*?<\/g>/u.exec(svg)?.[0];
  assert.ok(t && x);
  const reading = (junctionSvg) =>
    measureGeometry({ junctionSvg }).find(({ id }) => id === 'connection.junction-dot');
  assert.equal(reading(svg)?.actual, 5);
  for (const [original, changed] of [
    [t, t.replace('fill="#253447"', 'fill="white"')],
    [t, t.replace('cx="350"', 'cx="351"')],
    [t, t.replace('x1="350" y1="329"', 'x1="350" y1="330"')],
    [t, t.replace('x1="350" y1="329"', 'x1="350" y1="299"')],
    [x, x.replace('x1="350" y1="383"', 'x1="350" y1="413"')],
    [x, x.replace('r="5"', 'r="4"')],
    [x, x.replace(/<circle[^>]*\/>/u, '')],
    [x, x.replace('</g>', '<circle cx="350" cy="413" r="5" fill="#253447"/></g>')],
  ]) {
    assert.notEqual(changed, original);
    assert.equal(reading(svg.replace(original, changed)).matches, false);
  }
});

test('ADS8681W audit binds all numbered terminal marks to their own lead and domain', () => {
  const ir = JSON.parse(
    readFileSync(new URL('../fixtures/ads8681w-domains.ir.json', import.meta.url), 'utf8'),
  );
  const { svg } = renderSchematic(ir, {
    backend: 'svg',
    powerPresentation: {
      diagram_context: 'engineering_schematic',
      user_settings: { supply_pins: 'show', reference_voltage_pins: 'show' },
    },
  });
  const pin = /<g data-pin="5"[^>]*>[\s\S]*?<\/g>/u.exec(svg)?.[0];
  const other = /<g data-pin="6"[^>]*>[\s\S]*?<\/g>/u.exec(svg)?.[0];
  assert.ok(pin && other);
  const point = (group) => /<circle cx="(\d+)" cy="(\d+)"/u.exec(group).slice(1).map(Number);
  const [ox, oy] = point(other);
  const [px, py] = point(pin);
  assert.notDeepEqual([ox, oy], [px, py]);
  const overlap = pin.replace(
    / (c?[xy]|[xy][12])="(\d+)"/gu,
    (_, attr, value) => ` ${attr}="${Number(value) + (attr.includes('x') ? ox - px : oy - py)}"`,
  );
  const pin3 = /<g data-pin="3"[^>]*>[\s\S]*?<\/g>/u.exec(svg)?.[0];
  const pin2 = /<g data-pin="2"[^>]*>[\s\S]*?<\/g>/u.exec(svg)?.[0];
  assert.ok(pin3 && pin2);
  const reading = (adcSvg) =>
    measureGeometry({ adcSvg }).find(({ id }) => id === 'device.ads8681w.adc');
  assert.equal(reading(svg)?.actual, 16);
  for (const changed of [
    svg.replace(pin3, pin3.replace('>3 REFGND<', '>3 AGND<')),
    svg.replace(pin2, pin2.replace('>2 REFIO / VREF<', '>2 VREF<')),
    svg.replace(
      pin,
      pin.replace('data-net="AIN_P"', 'data-net="AIN_M"').replace('>AIN_P<', '>AIN_M<'),
    ),
    svg.replace(pin, pin.replace('cx="35"', 'cx="36"')),
    svg.replace(pin, pin.replace('x2="200"', 'x2="199"')),
    svg.replace(pin, pin.replace('>5 AIN_P<', '>6 AIN_P<')),
    svg.replace(pin, pin.replace('>AIN_P<', '>AIN_M<')),
    svg.replace('data-adc-domain="analog"', 'data-adc-domain="digital"'),
    svg.replace(pin, overlap),
    svg.replace(pin, pin + pin),
    svg.replace(pin, ''),
  ]) {
    assert.notEqual(changed, svg);
    assert.equal(reading(changed).matches, false);
  }
});

test('LM393P audit reads sign, output qualifier, pin contacts and shared supply independently', () => {
  const ir = JSON.parse(
    readFileSync(new URL('../fixtures/lm393p-pullups.ir.json', import.meta.url), 'utf8'),
  );
  const { svg } = renderSchematic(ir, {
    backend: 'svg',
    preset: 'default',
    powerPresentation: {
      diagram_context: 'engineering_schematic',
      user_settings: { supply_pins: 'show' },
    },
  });
  const measured = (comparatorSvg) =>
    measureGeometry({ comparatorSvg }).find(({ id }) => id === 'device.lm393p.comparator');
  assert.equal(measured(svg)?.actual, 8);
  const unit = /<g data-component="U1" data-unit="A"[^>]*>[\s\S]*?(?=<g data-component=)/u.exec(
    svg,
  )?.[0];
  assert.ok(unit);
  for (const mutated of [
    svg.replace(unit, unit.replace('>+<', '>−<')),
    svg.replace(unit, unit.replace('>OC<', '>PP<')),
    svg.replace(
      unit,
      unit.replace('</text>', '</text><text x="300" y="300" text-anchor="start">+</text>'),
    ),
    svg.replace(unit, unit.replace('x1="290"', 'x1="289"')),
    svg.replace(unit, unit.replace('cx="500"', 'cx="499"')),
    svg.replace(unit, unit.replace('>3 IN+<', '>3 IN−<')),
    svg.replace(unit, unit.replaceAll('IN_A', 'REF_A')),
    svg.replace('>8 VCC<', '>4 GND<'),
    svg.replace(/(<g data-component="U1" data-unit=")B"/u, '$1A"'),
  ]) {
    assert.notEqual(mutated, svg);
    assert.equal(measured(mutated).matches, false);
  }
});

test('the coil audit does not accept one correct arc in a broken winding', () => {
  const fixture = new URL('../fixtures/rlc-series-parallel.ir.json', import.meta.url);
  const { svg } = renderSchematic(JSON.parse(readFileSync(fixture, 'utf8')), { backend: 'svg' });
  const group = /<g data-component="L1"[^>]*>[\s\S]*?<\/g>/u.exec(svg)?.[0];
  assert.ok(group);
  const arc = 'a15 15 0 0 1 30 0';
  const coil = (rlcSvg) =>
    measureGeometry({ rlcSvg }).find(({ id }) => id === 'passive.inductor.semicircles');
  assert.equal(coil(svg).actual, 15);
  for (const modified of [
    group.replace(`${arc} ${arc}`, `${arc} a14 15 0 0 1 30 0`),
    group.replace(`${arc}"`, '"'),
    group.replace('x1="410"', 'x1="411"'),
    group.replace('cx="500"', 'cx="501"'),
    group.replace('</g>', '<line x1="290" y1="380" x2="410" y2="380"/></g>'),
  ]) {
    assert.notEqual(modified, group, 'mutation must alter the coil');
    const reading = coil(svg.replace(group, modified));
    assert.equal(reading.matches, false);
    assert.equal(reading.actual, null);
  }
});

test('the capacitor audit requires two matched plates and a lead ending on each', () => {
  const fixture = new URL('../fixtures/rlc-series-parallel.ir.json', import.meta.url);
  const { svg } = renderSchematic(JSON.parse(readFileSync(fixture, 'utf8')), { backend: 'svg' });
  const group = /<g data-component="C1"[^>]*>[\s\S]*?<\/g>/u.exec(svg)?.[0];
  assert.ok(group);
  const plates = (rlcSvg) =>
    measureGeometry({ rlcSvg }).find(({ id }) => id === 'passive.capacitor.plates');
  assert.equal(plates(svg).actual, 16);
  for (const modified of [
    group.replace('x2="342"', 'x2="341"'),
    group.replace('x2="342"', 'x2="358"'),
    group.replace('cx="500"', 'cx="501"'),
    group.replace(
      /(<line x1="358" y1="\d+" x2="358" y2=")(\d+)/u,
      (_, left, y) => `${left}${Number(y) + 1}`,
    ),
    group.replace('</g>', '<line x1="342" y1="390" x2="358" y2="390"/></g>'),
    group.replace('</g>', '<text x="335" y="390">+</text></g>'),
    group.replace('>100 nF</text>', '>+</text>'),
    group.replace('</g>', '<path d="M320 410 L375 366 l-9 1 6 7 Z"/></g>'),
    group.replace(
      /(<line x1="(?:342|358)" y1=")(\d+)(" x2="\d+" y2=")(\d+)/gu,
      (_, start, top, end, bottom) => `${start}${Number(top) - 1}${end}${Number(bottom) + 1}`,
    ),
  ]) {
    assert.notEqual(modified, group, 'mutation must alter the capacitor');
    const reading = plates(svg.replace(group, modified));
    assert.equal(reading.matches, false);
    assert.equal(reading.actual, null);
  }
});

test('IEEE zigzag reading requires the full alternating body and both lead contacts', () => {
  const fixture = new URL('../fixtures/rlc-series-parallel.ir.json', import.meta.url);
  const ir = JSON.parse(readFileSync(fixture, 'utf8'));
  const { svg } = renderSchematic(ir, { backend: 'svg', preset: 'ieee-classic' });
  const group = /<g data-component="R1"[^>]*>[\s\S]*?<\/g>/u.exec(svg)?.[0];
  assert.ok(group);
  const reading = (ieeeResistorSvg) =>
    measureGeometry({ ieeeResistorSvg }).find(({ id }) => id === 'passive.resistor.zigzag');
  assert.equal(reading(svg)?.actual, 24);
  for (const mutated of [
    group.replace('20 24 20 -24', '20 0 20 0'),
    group.replace('20 24 20 -24', '20 23 20 -23'),
    group.replace('20 24 10 -12', '20 24 10 -11'),
    group.replace('x1="410"', 'x1="411"'),
    group.replace('cx="200"', 'cx="199"'),
    group.replace('data-component="R1"', 'data-component="R2"'),
  ]) {
    assert.notEqual(mutated, group);
    assert.equal(reading(svg.replace(group, mutated)).matches, false);
  }
  assert.equal(
    reading(renderSchematic(ir, { backend: 'svg', preset: 'default' }).svg).matches,
    false,
  );
});

test('the rectangle audit rejects changed body size, detached leads and the wrong designator', () => {
  const fixture = new URL('../fixtures/rlc-series-parallel.ir.json', import.meta.url);
  const { svg } = renderSchematic(JSON.parse(readFileSync(fixture, 'utf8')), { backend: 'svg' });
  const group = /<g data-component="R1"[^>]*>[\s\S]*?<\/g>/u.exec(svg)?.[0];
  assert.ok(group);
  const reading = (rlcSvg) =>
    measureGeometry({ rlcSvg }).find(({ id }) => id === 'passive.resistor.rect');
  assert.equal(reading(svg).actual, 5);
  for (const mutated of [
    group.replace('x2="290"', 'x2="289"'),
    group.replace('data-component="R1"', 'data-component="R99"'),
    // Shrink both body dimensions equally, then extend the axial leads to meet it.
    // Contact and aspect ratio remain correct, but 60 × 12 isn't this candidate.
    group
      .replace(
        /(<rect x=")290(" y=")(\d+)(" width=")120(" height=")24/u,
        (_, a, b, y, c, d) => `${a}320${b}${Number(y) + 6}${c}60${d}12`,
      )
      .replace('x2="290"', 'x2="320"')
      .replace('x1="410"', 'x1="380"'),
  ]) {
    assert.notEqual(mutated, group);
    assert.equal(reading(svg.replace(group, mutated)).matches, false);
  }
});

test('the voltage-source audit requires the axis and the candidate polarity strokes', () => {
  const fixture = new URL('../fixtures/rlc-series-parallel.ir.json', import.meta.url);
  const { svg } = renderSchematic(JSON.parse(readFileSync(fixture, 'utf8')), { backend: 'svg' });
  const group = /<g data-component="V1"[^>]*>[\s\S]*?<\/g>/u.exec(svg)?.[0];
  assert.ok(group);
  const reading = (rlcSvg) =>
    measureGeometry({ rlcSvg }).find(({ id }) => id === 'power.dc-voltage-source.circle');
  assert.equal(reading(svg).actual, 64);
  const vertical = /<line x1="332" y1="\d+" x2="332" y2="\d+"\s*\/>/u.exec(group)?.[0];
  assert.ok(vertical);
  for (const mutated of [
    group.replace('x1="200"', 'x1="318"'),
    group.replace('x2="500"', 'x2="382"'),
    group.replace(vertical, ''), // With only horizontal strokes, + becomes −.
    group.replace(vertical, vertical.replaceAll('332', '369')), // + appears on the right.
    group.replace('x1="362"', 'x1="361"'),
    group.replace('</g>', '<path d="M330 144 L332 142 L334 144"/></g>'),
  ]) {
    assert.notEqual(mutated, group);
    assert.equal(reading(svg.replace(group, mutated)).matches, false);
  }
});

test('the current source audit reads the perpendicular diameter and both external leads', () => {
  const fixture = new URL('../fixtures/current-source-preview.ir.json', import.meta.url);
  const { svg } = renderSchematic(JSON.parse(readFileSync(fixture, 'utf8')), { backend: 'svg' });
  const group = /<g data-component="I1"[^>]*>[\s\S]*?<\/g>/u.exec(svg)?.[0];
  assert.ok(group);
  const reading = (currentSourceSvg) =>
    measureGeometry({ currentSourceSvg }).find(
      ({ id }) => id === 'energy.dc-current-source.transverse-diameter',
    );
  assert.equal(reading(svg)?.actual, 64);
  for (const mutated of [
    group.replace('x2="318"', 'x2="319"'),
    group.replace('cx="500"', 'cx="501"'),
    group.replace('x2="350"', 'x2="351"'),
    group.replace('y2="198"', 'y2="197"'),
    group.replace('x1="350" y1="134" x2="350" y2="198"', 'x1="318" y1="166" x2="382" y2="166"'),
    group.replace('y2="198"', 'y2="198" marker-end="url(#arrow)"'),
    group.replace('</g>', '<path d="M340 156 L350 146 L360 156"/></g>'),
  ]) {
    assert.notEqual(mutated, group);
    const result = reading(svg.replace(group, mutated));
    assert.equal(result.actual, null, result.note);
    assert.equal(result.matches, false);
  }
});

test('the op-amp supply audit measures each stub against its own edge and anchor', () => {
  const fixture = new URL('../fixtures/opamp-inverting.ir.json', import.meta.url);
  const { svg } = renderSchematic(JSON.parse(readFileSync(fixture, 'utf8')), {
    backend: 'svg',
    preset: 'default',
    powerPresentation: {
      diagram_context: 'engineering_schematic',
      user_settings: { supply_pins: 'show' },
    },
  });
  const reading = (opampSupplySvg) =>
    measureGeometry({ opampSupplySvg }).find(({ id }) => id === 'analog.opamp.supply-stub');
  assert.equal(reading(svg).matches, true);
  for (const pin of ['V_PLUS', 'V_MINUS']) {
    const group = new RegExp(`<g data-pin="${pin}"[^>]*>[\\s\\S]*?</g>`, 'u').exec(svg)?.[0];
    assert.ok(group);
    for (const mutated of [
      group.replace(/y2="([\d.]+)"/u, (_, y) => `y2="${Number(y) + 1}"`),
      group.replace('cx="330"', 'cx="331"'),
      '',
    ]) {
      assert.notEqual(mutated, group);
      assert.equal(reading(svg.replace(group, mutated)).matches, false, pin);
    }
  }
});

test('a rectangular gate reading cannot borrow the other gate body or its marker', () => {
  const fixture = new URL('../fixtures/mixed-gates.ir.json', import.meta.url);
  const ir = JSON.parse(readFileSync(fixture, 'utf8'));
  const options = {
    backend: 'svg',
    preset: 'custom',
    category_overrides: {
      logic_basic: { system: 'IEC', standard: 'IEC 60617:2026 DB', style: 'rectangular' },
    },
  };
  const collect = (rectangularGateSvg) =>
    measureGeometry({ rectangularGateSvg })
      .filter(({ id }) => /^logic\.(?:and|or)\.rectangular$/u.test(id))
      .map(({ actual, matches }) => [actual, matches]);
  const { svg } = renderSchematic(ir, options);
  const mixed = renderSchematic(ir, {
    ...options,
    symbol_instance_overrides: {
      U1: { system: 'IEEE', standard: 'IEEE/ANSI 91/91a-1991', style: 'distinctive-shape' },
    },
  });
  assert.deepEqual(collect(svg), [
    [72, true],
    [72, true],
  ]);
  assert.deepEqual(collect(mixed.svg), [
    [null, false],
    [72, true],
  ]);
  assert.deepEqual(collect(svg.replace('>≥1</text>', '>&amp;</text>')), [
    [72, true],
    [null, false],
  ]);
});

test('distinctive OR readback binds the curved outline to all three terminal leads', () => {
  const fixture = new URL('../fixtures/mixed-gates.ir.json', import.meta.url);
  const { svg } = renderSchematic(JSON.parse(readFileSync(fixture, 'utf8')), { backend: 'svg' });
  const group = /<g data-component="U2"[^>]*>([\s\S]*?)(?=<g data-component=|<\/svg>)/u.exec(
    svg,
  )?.[0];
  assert.ok(group);
  const collect = (distinctiveGateSvg) =>
    measureGeometry({ distinctiveGateSvg }).find(({ id }) => id === 'logic.or.distinctive');
  assert.equal(collect(svg)?.actual, 15);
  for (const [name, mutated] of [
    ['rear curve moves off both input leads', group.replace('Q315 ', 'Q330 ')],
    [
      'rear recess changes even when both leads still meet it',
      group.replace('Q315 ', 'Q325 ').replaceAll('x1="296.25"', 'x1="300"'),
    ],
    ['front control point moves', group.replace('Q360 ', 'Q361 ')],
    ['input A lead stops before the curve', group.replace('x1="296.25"', 'x1="296"')],
    [
      'input B lead stops before the curve',
      group.replace(/(<g data-pin="B"[^>]*><line )x1="296\.25"/u, '$1x1="296"'),
    ],
    ['output lead stops before the tip', group.replace('x1="410"', 'x1="411"')],
    ['outer pin ring moves off the lead', group.replace('cx="500"', 'cx="501"')],
    [
      'outline belongs to a different gate',
      group.replace('data-component="U2"', 'data-component="U3"'),
    ],
  ]) {
    assert.notEqual(mutated, group, name);
    assert.equal(collect(svg.replace(group, mutated)).matches, false, name);
  }
});

test('distinctive AND and both rectangular gate readings reject detached leads', () => {
  const fixture = new URL('../fixtures/mixed-gates.ir.json', import.meta.url);
  const ir = JSON.parse(readFileSync(fixture, 'utf8'));
  const distinctive = renderSchematic(ir, { backend: 'svg' }).svg;
  const rectangular = renderSchematic(ir, {
    backend: 'svg',
    preset: 'custom',
    category_overrides: {
      logic_basic: { system: 'IEC', standard: 'IEC 60617:2026 DB', style: 'rectangular' },
    },
  }).svg;
  for (const [id, record, svg, input] of [
    ['U1', 'logic.and.distinctive', distinctive, 'distinctiveGateSvg'],
    ['U1', 'logic.and.rectangular', rectangular, 'rectangularGateSvg'],
    ['U2', 'logic.or.rectangular', rectangular, 'rectangularGateSvg'],
  ]) {
    const group = new RegExp(
      `<g data-component="${id}"[^>]*>[\\s\\S]*?(?=<g data-component=|</svg>)`,
      'u',
    ).exec(svg)?.[0];
    const reading = (markup) =>
      measureGeometry({ [input]: markup }).find((entry) => entry.id === record);
    assert.ok(group, id);
    assert.equal(reading(svg).actual, 72, record);
    for (const pin of ['A', 'B', 'Y']) {
      const pattern = new RegExp(`(<g data-pin="${pin}"[^>]*><line x1=")(\\d+)`, 'u');
      const rejected = group.replace(
        pattern,
        (_, start, x) => `${start}${Number(x) + (pin === 'Y' ? 1 : -1)}`,
      );
      assert.notEqual(rejected, group, `${record} ${pin} must be mutated`);
      assert.equal(reading(svg.replace(group, rejected)).matches, false, `${record} ${pin}`);
    }
    const outside = group.replace(/(<g data-pin="Y"[^>]*>[\s\S]*?<\/g>)<\/g>/u, '</g>$1');
    assert.notEqual(outside, group, `${record} Y must move outside the component group`);
    assert.equal(reading(svg.replace(group, outside)).matches, false, `${record} borrowed Y`);
  }
});
