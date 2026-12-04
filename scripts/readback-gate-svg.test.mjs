import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { evidenceFor, measure, pathPoints, readGates } from './readback-gate-svg.mjs';

// These documents are hand-written to resemble neither backend; they test the reader only.
const gate = (x, y, kind) =>
  kind === 'rect'
    ? `<path d="M ${x} ${y} H ${x + 30} V ${y + 25} H ${x} Z" fill="none"/>`
    : `<path d="M ${x} ${y} H ${x + 20} C ${x + 40} ${y + 5} ${x + 40} ${y + 20} ${x + 20} ${y + 25} H ${x} Z" fill="white"/>`;
const dot = (x, y) => `<circle cx="${x}" cy="${y}" r="2.7"/>`;
const label = (x, y, text, anchor = 'end') =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}">${text}</text>`;
const rotate = (body) => body.replaceAll(' ', ',');

const NOTE = 'Reference ground (SPICE node 0): N2';
const fixture = ({ curved = true, unders = true } = {}) => `<?xml version='1.0'?>
<svg xmlns="http://www.w3.org/2000/svg">
<defs><font id="f"><glyph d="M0 0H1Z"/></font></defs>
<style type="text/css"><![CDATA[text {font-size: 9px}]]></style>
${gate(50, 80, curved ? 'and' : 'rect')}
${dot(48, 90)}${dot(48, 105)}${dot(curved ? 96 : 86, 97)}
${label(43, 92, unders ? 'A: N1_A' : 'A: N1A')}
${label(43, 107, 'B: N2')}
${label(curved ? 101 : 91, 99, 'Y: N3', 'start')}
${label(55, 70, 'U1 AND', 'start')}
${label(10, 200, NOTE, 'start')}
</svg>`;

test('path points follow absolute commands, control points included', () => {
  const { points, closed } = pathPoints('M 1,1 H 5 V 4 C 6,7 8,9 10,11 Z');
  assert.equal(closed, true);
  assert.deepEqual(points.slice(0, 3), [
    [1, 1],
    [5, 1],
    [5, 4],
  ]);
  assert.deepEqual(points.at(-2), [10, 11]);
  const commas = pathPoints(rotate('M 0 0 L 2 2 L 4 0'));
  assert.equal(commas.points.length, 3);
});

test('retains the relative mode of repeated coordinate groups', () => {
  const result = pathPoints('M 10 20 l 5 0 0 2 v 3 -1 h -5 z');
  assert.deepEqual(result, {
    points: [
      [10, 20],
      [15, 20],
      [15, 22],
      [15, 25],
      [15, 24],
      [10, 24],
      [10, 20],
    ],
    closed: true,
  });
  const implicit = pathPoints('m 2 3 1 2 3 4 z');
  assert.deepEqual(implicit, {
    points: [
      [2, 3],
      [3, 5],
      [6, 9],
      [2, 3],
    ],
    closed: true,
  });
});

test('does not use partial geometry from unsupported or unfinished paths', () => {
  const invalid = { points: [], closed: false };
  assert.deepEqual(pathPoints('M 0 0 H 20 V 20 H 0 A 10 10 0 0 1 20 20 Z'), invalid);
  assert.deepEqual(pathPoints('M 0 0 H 20 V 20 H 0 L 10 Z'), invalid);
  assert.deepEqual(pathPoints('M 0 0 H 20 V 20 H !0 Z'), invalid);
});

test('measures bodies, dots and rows from a synthetic document', () => {
  const { labels, rows, dots, shapes } = measure(fixture());
  assert.equal(shapes.length, 1);
  assert.equal(dots.length, 3);
  assert.ok(labels.some(({ text }) => text === 'U1 AND'));
  assert.ok(rows.some(({ text }) => text.includes(NOTE)));
});

test('pin dots with two plausible bodies do not acquire an owner by nearest gap', () => {
  const first = fixture();
  const nextGate = (offset) => {
    const x = 135 + offset;
    return `<path d="M ${x} 95 H ${x + 20} C ${x + 40} 100 ${x + 40} 135 ${x + 20} 140 H ${x} Z" fill="white"/>
      ${dot(x - 5, 112)}${dot(x - 5, 127)}${dot(x + 46, 119)}
      ${label(x - 11, 114, 'A: N4')}${label(x - 11, 129, 'B: N5')}
      ${label(x + 51, 121, 'Y: N6', 'start')}${label(x + 5, 86, 'U2 AND', 'start')}`;
  };
  const separate = first.replace('</svg>', `${nextGate(80)}</svg>`);
  const crowded = first.replace('</svg>', `${nextGate(0)}</svg>`);
  assert.equal(readGates(separate).bodies.length, 2);
  assert.doesNotThrow(() => evidenceFor({ svg: separate, source: 'x', backend: 'schemdraw' }));
  assert.throws(() => evidenceFor({ svg: crowded, source: 'x', backend: 'schemdraw' }), {
    code: 'READBACK_INCOMPLETE',
    message: /ambiguous-pin-owner/u,
  });
});

test('reads pin groups and marks from a curved body', () => {
  const result = readGates(fixture());
  assert.deepEqual(result.problems, []);
  assert.equal(result.groundNet, 'N2');
  assert.deepEqual(result.bodies[0].pins.map(({ pin, side }) => `${pin}:${side}`).sort(), [
    'A:left',
    'B:left',
    'Y:right',
  ]);
  assert.equal(result.bodies[0].curved, true);
});

test('a rectangular body keeps its internal mark, a curved one has no body mark', () => {
  const rect = fixture({ curved: false })
    .replace('U1 AND', 'U1 OR')
    .replace('<path', '<text x="60" y="95">≥1</text><path');
  const read = readGates(rect);
  assert.equal(read.bodies[0].curved, false);
  assert.deepEqual(read.marks, [{ mark: '≥1', inside: ['U1'] }]);
  assert.deepEqual(readGates(fixture()).marks, []);
});

test('rejects absent, swapped, duplicate or misplaced marks on the fixed gate candidates', () => {
  const rect = fixture({ curved: false });
  const addMark = (svg, ...marks) => svg.replace('</svg>', `${marks.join('')}\n</svg>`);
  const amp = label(60, 95, '&amp;');
  for (const [svg, message] of [
    [rect, /wrong-gate-mark:U1/],
    [addMark(rect, label(60, 95, '≥1')), /wrong-gate-mark:U1/],
    [addMark(rect, amp, label(60, 100, '&amp;')), /wrong-gate-mark:U1/],
    [addMark(rect, label(90, 95, '&amp;')), /unassociated-gate-mark/],
    [addMark(fixture(), amp), /unexpected-distinctive-gate-mark:U1/],
  ]) {
    assert.throws(() => evidenceFor({ svg, source: 'x', backend: 'circuitikz' }), {
      code: 'READBACK_INCOMPLETE',
      message,
    });
  }
  assert.doesNotThrow(() =>
    evidenceFor({ svg: addMark(rect, amp), source: 'x', backend: 'circuitikz' }),
  );
});

test('right-to-left gate drawing lies outside the frozen left-to-right evidence scope', () => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg">
${gate(50, 80, 'rect')}${label(60, 95, '&amp;')}${label(55, 70, 'U1 AND')}
${dot(48, 97)}${label(43, 99, 'Y: N3')}
${dot(86, 90)}${label(91, 92, 'A: N1_A', 'start')}
${dot(86, 105)}${label(91, 107, 'B: N2', 'start')}
${label(10, 200, NOTE, 'start')}
</svg>`;
  const result = readGates(svg);
  assert.deepEqual(result.bodies[0].pins, [
    { pin: 'A', net: 'N1_A', side: 'right' },
    { pin: 'Y', net: 'N3', side: 'left' },
    { pin: 'B', net: 'N2', side: 'right' },
  ]);
  assert.deepEqual(result.problems, ['inputs-not-A,B:U1', 'output-not-Y:U1']);
  assert.throws(() => evidenceFor({ svg, source: 'x', backend: 'circuitikz' }), {
    code: 'READBACK_INCOMPLETE',
  });
});

test('unsupported SVG transforms cannot turn a mirrored drawing into left-to-right evidence', () => {
  const wrap = (transform) =>
    fixture().replace('</style>', `</style><g ${transform}>`).replace('</svg>', '</g></svg>');
  for (const transform of [
    'transform="matrix(-1 0 0 1 150 0)"',
    'transform = "scale(-1, 1)"',
    'transform="matrix(1 0 0 1 0 0) rotate(90)"',
    'transform="matrix(1 0 0 1 0 0)" transform="scale(-1,1)"',
  ]) {
    assert.throws(() => evidenceFor({ svg: wrap(transform), source: 'x', backend: 'circuitikz' }), {
      code: 'READBACK_INCOMPLETE',
      message: /unsupported-transform/u,
    });
  }
  const shifted = readGates(wrap('transform = "matrix(1 0 0 1 100 -20)"'));
  const baseline = readGates(fixture());
  assert.deepEqual(shifted.problems, []);
  assert.deepEqual(shifted.observations, baseline.observations);
  assert.equal(shifted.bodies[0].rect.x, baseline.bodies[0].rect.x + 100);
  assert.equal(shifted.bodies[0].rect.y, baseline.bodies[0].rect.y - 20);
});

test('refuses evidence when a pin is unlabelled or the ground note is missing', () => {
  const missingPin = fixture().replace(label(43, 107, 'B: N2'), '');
  assert.throws(() => evidenceFor({ svg: missingPin, source: 'x', backend: 'circuitikz' }), {
    code: 'READBACK_INCOMPLETE',
  });
  const noNote = fixture().replace(label(10, 200, NOTE, 'start'), '');
  assert.throws(() => evidenceFor({ svg: noNote, source: 'x', backend: 'schemdraw' }), {
    code: 'READBACK_INCOMPLETE',
  });
  assert.throws(() => evidenceFor({ svg: fixture(), source: 'x', backend: 'other' }), {
    code: 'UNKNOWN_BACKEND',
  });
});

test('unused definitions and CDATA cannot supply a node-zero note, pin label or function mark', () => {
  const note = label(10, 200, NOTE, 'start');
  const pin = label(43, 107, 'B: N2');
  const mark = label(60, 95, '&amp;');
  const rect = fixture({ curved: false }).replace('</svg>', `${mark}</svg>`);
  for (const [svg, text, reason] of [
    [fixture(), note, /no-reference-ground-note/u],
    [fixture(), pin, /unlabelled-pin/u],
    [rect, mark, /wrong-gate-mark:U1/u],
  ]) {
    for (const hidden of [
      `<defs id="unused">${text}</defs>`,
      `<defs id="outer"><defs />${text}<defs id="nested">${text}</defs></defs>`,
      `<symbol id="unused">${text}</symbol>`,
      `<![CDATA[${text}]]>`,
    ]) {
      assert.ok(svg.includes(text));
      assert.throws(
        () => evidenceFor({ svg: svg.replace(text, hidden), source: 'x', backend: 'circuitikz' }),
        {
          code: 'READBACK_INCOMPLETE',
          message: reason,
        },
      );
    }
  }
  const decoy = `<defs id="dup-label">${label(43, 105, 'B: OTHER')}${note}</defs>`;
  const observed = readGates(fixture().replace('</svg>', `${decoy}</svg>`));
  assert.deepEqual(observed, readGates(fixture()));
  for (const unfinished of ['<defs id="open">', '<defs><symbol></defs>']) {
    const svg = fixture().replace('</svg>', `${unfinished}</svg>`);
    assert.throws(() => evidenceFor({ svg, source: 'x', backend: 'circuitikz' }), {
      code: 'READBACK_INCOMPLETE',
      message: /invalid-definition-scope/u,
    });
  }
});

test('explicit SVG visibility controls cannot make hidden gate evidence count as visible', () => {
  const svg = fixture();
  const pin = label(43, 107, 'B: N2');
  const note = label(10, 200, NOTE, 'start');
  for (const altered of [
    svg.replace(pin, pin.replace('<text ', '<text display="none" ')),
    svg.replace(note, `<g visibility="hidden">${note}</g>`),
    svg.replace(pin, `<g style="fill:#000; OPACITY : 0">${pin}</g>`),
    svg.replace('<svg ', '<svg opacity="0" '),
  ]) {
    assert.notEqual(altered, svg);
    assert.throws(() => evidenceFor({ svg: altered, source: 'x', backend: 'circuitikz' }), {
      code: 'READBACK_INCOMPLETE',
      message: /unsupported-visibility/u,
    });
  }
  // The archive parser already ignores uninstantiated definitions entirely.
  const decoy = `<defs><g visibility="hidden">${pin}</g></defs>`;
  assert.deepEqual(readGates(svg.replace('</svg>', `${decoy}</svg>`)), readGates(svg));
});

test('fixed gate readback rejects non-drawing parents and unsupported stylesheet rules', () => {
  const svg = fixture();
  const pin = label(43, 107, 'B: N2');
  const note = label(10, 200, NOTE, 'start');
  for (const [altered, message] of [
    [svg.replace(pin, `<desc>${pin}</desc>`), /unsupported-drawing-structure/u],
    [svg.replace(pin, `<svg width="1" height="1">${pin}</svg>`), /unsupported-drawing-structure/u],
    [svg.replace(note, `<clipPath id="clip">${note}</clipPath>`), /unsupported-drawing-structure/u],
    [svg.replace(note, `<g xmlns="">${note}</g>`), /unsupported-drawing-structure/u],
    [svg.replace('font-size: 9px', 'display:none'), /unsupported-stylesheet/u],
    [
      svg.replace('</svg>', '<defs><style><![CDATA[text {opacity:0}]]></style></defs></svg>'),
      /unsupported-stylesheet/u,
    ],
  ]) {
    assert.notEqual(altered, svg);
    assert.throws(() => evidenceFor({ svg: altered, source: 'x', backend: 'circuitikz' }), {
      code: 'READBACK_INCOMPLETE',
      message,
    });
  }
  assert.deepEqual(readGates(svg.replace(pin, `<g>${pin}</g>`)), readGates(svg));
});

test('conflicting captions or nearby pin labels cannot silently define the receipt', () => {
  const svg = fixture();
  const after = (marker, extra) => svg.replace(marker, `${marker}\n${extra}`);
  for (const [altered, problem] of [
    [
      after(label(55, 70, 'U1 AND', 'start'), label(55, 67, 'U1 OR', 'start')),
      /ambiguous-body-caption/u,
    ],
    [after(label(43, 92, 'A: N1_A'), label(43, 87, 'A: N2')), /ambiguous-pin-label/u],
    [after(label(43, 92, 'A: N1_A'), label(43, 87, 'A: N1_A')), /ambiguous-pin-label/u],
  ]) {
    assert.notEqual(altered, svg);
    assert.throws(() => evidenceFor({ svg: altered, source: 'x', backend: 'circuitikz' }), {
      code: 'READBACK_INCOMPLETE',
      message: problem,
    });
  }
});

test('evidence binds the supplied source and artifact bytes', () => {
  const svg = fixture();
  const evidence = evidenceFor({ svg, source: 'source text', backend: 'circuitikz' });
  assert.equal(evidence.schema_version, 'schematic-readback/1.0');
  assert.equal(evidence.backend, 'circuitikz');
  assert.equal(evidence.source_sha256, createHash('sha256').update('source text').digest('hex'));
  assert.equal(evidence.artifact_sha256, createHash('sha256').update(svg).digest('hex'));
  assert.equal(evidence.groups.length, 3);
  assert.deepEqual(
    evidence.groups.filter((group) => group.referenceGround),
    [{ terminals: [['U1', 'B']], referenceGround: true }],
  );
});

test('rejects conflicting, repeated or unresolved node-zero notes', () => {
  const note = label(10, 200, NOTE, 'start');
  for (const [replacement, reason] of [
    [note + label(10, 215, NOTE.replace('N2', 'N3')), 'multiple-reference-ground-notes'],
    [note + label(130, 200, NOTE), 'multiple-reference-ground-notes'],
    [note + label(10, 215, NOTE), 'multiple-reference-ground-notes'],
    [note.replace('N2', 'UNKNOWN'), 'reference-ground-net-not-observed'],
    [note.replace('0):', '1):'), 'invalid-reference-ground-note'],
  ]) {
    const svg = fixture().replace(note, replacement);
    const observed = readGates(svg);
    assert.equal(observed.groundNet, null);
    assert.ok(observed.problems.includes(reason), observed.problems.join(','));
    assert.throws(() => evidenceFor({ svg, source: 'x', backend: 'circuitikz' }), {
      code: 'READBACK_INCOMPLETE',
    });
  }
});

for (const [candidate, backend, suffix] of [
  ['circuitikz-default', 'circuitikz', 'tex'],
  ['circuitikz-rectangular', 'circuitikz', 'tex'],
  ['schemdraw-default', 'schemdraw', 'py'],
]) {
  test(`${candidate} archived SVG reproduces the full grouping and shape readback`, () => {
    const root = new URL(`../docs/evidence/mixed-gates-source/${candidate}/`, import.meta.url);
    const read = (name) => readFileSync(new URL(name, root), 'utf8');
    const svg = read('diagram.svg');
    const source = read(`diagram.${suffix}`);
    assert.deepEqual(evidenceFor({ svg, source, backend }), JSON.parse(read('evidence.json')));
    const actual = readGates(svg);
    const archived = JSON.parse(read('shapes.json'));
    assert.deepEqual(actual, archived);
  });
}

test('an underscore restores a net name only when it adjoins both glyph runs', () => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg"><text x="10" y="9">A:<tspan x="20">IN</tspan></text>
<rect x="30" y="8.6" width="3" height="0.4"/><text x="33" y="9">PUT</text></svg>`;
  assert.deepEqual(
    measure(svg).labels.map(({ text }) => text),
    ['A:IN_PUT'],
  );
  for (const changed of [
    svg.replace('x="33"', 'x="333"'),
    svg.replace('y="8.6"', 'y="9.5"'),
    svg.replace('x="10"', 'x="-50"').replace('x="20"', 'x="-40"'),
  ]) {
    assert.throws(() => measure(changed), {
      code: 'READBACK_INCOMPLETE',
      message: /detached-underscore/u,
    });
  }
});

test('a detached suffix cannot preserve an archived CircuiTikZ net receipt', () => {
  const svg = readFileSync(
    new URL('../docs/evidence/mixed-gates-source/circuitikz-default/diagram.svg', import.meta.url),
    'utf8',
  );
  const changed = svg.replace("x='41.401078'", "x='241.401078'");
  assert.notEqual(changed, svg);
  assert.throws(() => evidenceFor({ svg: changed, source: 'x', backend: 'circuitikz' }), {
    code: 'READBACK_INCOMPLETE',
    message: /detached-underscore/u,
  });
});
