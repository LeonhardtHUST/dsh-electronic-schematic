import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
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
${label(10, 200, 'Reference ground (SPICE node 0): N9', 'start')}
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

test('measures bodies, dots and rows from a synthetic document', () => {
  const { labels, rows, dots, shapes } = measure(fixture());
  assert.equal(shapes.length, 1);
  assert.equal(dots.length, 3);
  assert.ok(labels.some(({ text }) => text === 'U1 AND'));
  assert.ok(rows.some(({ text }) => text.includes('Reference ground (SPICE node 0): N9')));
});

test('reads pin groups and marks from a curved body', () => {
  const result = readGates(fixture());
  assert.deepEqual(result.problems, []);
  assert.equal(result.groundNet, 'N9');
  assert.deepEqual(result.bodies[0].pins.map(({ pin, side }) => `${pin}:${side}`).sort(), [
    'A:left',
    'B:left',
    'Y:right',
  ]);
  assert.equal(result.bodies[0].curved, true);
});

test('a rectangular body keeps its internal mark, a curved one has no body mark', () => {
  const rect = fixture({ curved: false }).replace('<path', '<text x="60" y="95">≥1</text><path');
  const read = readGates(rect);
  assert.equal(read.bodies[0].curved, false);
  assert.deepEqual(read.marks, [{ mark: '≥1', inside: ['U1'] }]);
  assert.deepEqual(readGates(fixture()).marks, []);
});

test('refuses evidence when a pin is unlabelled or the ground note is missing', () => {
  const missingPin = fixture().replace(label(43, 107, 'B: N2'), '');
  assert.throws(() => evidenceFor({ svg: missingPin, source: 'x', backend: 'circuitikz' }), {
    code: 'READBACK_INCOMPLETE',
  });
  const noNote = fixture().replace(
    label(10, 200, 'Reference ground (SPICE node 0): N9', 'start'),
    '',
  );
  assert.throws(() => evidenceFor({ svg: noNote, source: 'x', backend: 'schemdraw' }), {
    code: 'READBACK_INCOMPLETE',
  });
  assert.throws(() => evidenceFor({ svg: fixture(), source: 'x', backend: 'other' }), {
    code: 'UNKNOWN_BACKEND',
  });
});

test('evidence binds the supplied source and artifact bytes', () => {
  const svg = fixture();
  const evidence = evidenceFor({ svg, source: 'source text', backend: 'circuitikz' });
  assert.equal(evidence.schema_version, 'schematic-readback/1.0');
  assert.equal(evidence.backend, 'circuitikz');
  assert.equal(evidence.source_sha256, createHash('sha256').update('source text').digest('hex'));
  assert.equal(evidence.artifact_sha256, createHash('sha256').update(svg).digest('hex'));
  assert.equal(evidence.groups.length, 3);
  // The printed note names a ground net that no body pin uses, so no group is marked.
  assert.equal(
    evidence.groups.every((group) => group.referenceGround === false),
    true,
  );
});

test('underscore rules restore the printed net name between glyph runs', () => {
  const svg = `<svg><path d="M 0 0 H 20 V 20 H 0 Z"/>
<text x="10" y="9">A:<tspan x="20">IN</tspan></text><rect x="30" y="10" width="3" height="0.4"/>
<text x="40" y="9">PUT</text></svg>`;
  const read = readGates(svg);
  assert.equal(read.bodies.length, 1);
  assert.ok(read.problems.length > 0);
});
