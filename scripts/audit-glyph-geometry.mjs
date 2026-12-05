#!/usr/bin/env node
/**
 * Measure the built-in preview's own geometry and compare it with the recorded
 * candidate geometry. This detects drift in our drawing only; it does not compare
 * against standard figures and cannot release a glyph.
 */
import { readFileSync } from 'node:fs';
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderSchematic } from '../src/render/index.js';
import { archiveDrawingMarkup } from './archive-svg-markup.mjs';

const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../tests/fixtures/${name}`, import.meta.url), 'utf8'));
const round = (value, digits = 4) => Number(value.toFixed(digits));

function readAbsoluteSvg(reader, svg, ...args) {
  // The built-in drawings use absolute coordinates without SVG transforms.
  // A transform on any ancestor or primitive can invalidate those readings.
  // Do not accidentally approve the untranslated coordinates or try to resolve CSS.
  if (typeof svg !== 'string') return null;
  let drawing;
  try {
    drawing = archiveDrawingMarkup(svg);
  } catch {
    return null; // A malformed definition cannot be geometry evidence.
  }
  if (/<[\w:.-]+\b[^>]*\stransform\s*=/u.test(drawing)) return null;
  return reader(drawing, ...args);
}

const lineSegments = (body) =>
  [...body.matchAll(/<line\b[^>]*>/gu)].map(([line]) =>
    /x1="(\d+(?:\.\d+)?)" y1="(\d+(?:\.\d+)?)" x2="(\d+(?:\.\d+)?)" y2="(\d+(?:\.\d+)?)"/u
      .exec(line)
      ?.slice(1)
      .map(Number),
  );

function axialAnchors(body, y) {
  const pins = [...body.matchAll(/<circle cx="(\d+)" cy="(\d+)" r="4" fill="white"\/>/gu)];
  if (pins.length !== 2 || pins.some(([, , cy]) => Number(cy) !== y)) return null;
  return pins.map(([, x]) => Number(x)).sort((a, b) => a - b);
}

function hasAxialLeads(body, leads, left, right, y) {
  if (leads.length !== 2 || leads.some((lead) => !lead)) return false;
  const anchors = axialAnchors(body, y);
  if (!anchors) return false;
  const [start, end] = anchors;
  if (!(start < left && right < end)) return false;
  const hasLead = (from, to) =>
    leads.some(([x1, y1, x2, y2]) => y1 === y && y2 === y && x1 === from && x2 === to);
  return hasLead(start, left) && hasLead(right, end);
}

function resistorRatio(svg) {
  const body = uniqueComponentBody(svg, 'R1');
  const rectangles = [...body.matchAll(/<rect\b[^>]*>/gu)];
  if (rectangles.length !== 1) return null;
  const rect = /<rect x="(\d+)" y="(\d+)" width="(\d+)" height="(\d+)"/u.exec(rectangles[0][0]);
  if (!rect) return null;
  const [left, top, w, h] = rect.slice(1).map(Number);
  // Match the candidate's width and height independently. A ratio match
  // after resizing the body within the same layout is not the same drawing.
  return w === 120 &&
    h === 24 &&
    hasAxialLeads(body, lineSegments(body), left, left + w, top + h / 2)
    ? w / h
    : null;
}

function resistorZigzagHeight(svg) {
  const body = uniqueComponentBody(svg, 'R1');
  const paths = [...body.matchAll(/<path\b[^>]*>/gu)];
  if (paths.length !== 1 || /<(?:rect|polyline|polygon)\b/u.test(body)) return null;
  // This is the built-in candidate's single relative polyline, not a general SVG parser.
  const path = /^<path d="M(\d+) (\d+) l(-?\d+ -?\d+(?: -?\d+ -?\d+){6})"\/>$/u.exec(paths[0][0]);
  if (!path) return null;
  const [, start, axis, steps] = path;
  const y = Number(axis);
  const deltas = steps.trim().split(' ').map(Number);
  const widths = deltas.filter((_, i) => i % 2 === 0);
  const depths = deltas.filter((_, i) => i % 2 === 1);
  const amplitude = -depths[0];
  if (amplitude <= 0 || widths.length !== 7 || depths.length !== 7) return null;
  if (widths.some((width, i) => width !== (i === 0 || i === 6 ? 10 : 20))) return null;
  const expected = [
    -amplitude,
    2 * amplitude,
    -2 * amplitude,
    2 * amplitude,
    -2 * amplitude,
    2 * amplitude,
    -amplitude,
  ];
  if (depths.some((depth, i) => depth !== expected[i])) return null;
  const left = Number(start);
  const right = left + widths.reduce((sum, width) => sum + width, 0);
  return hasAxialLeads(body, lineSegments(body), left, right, y) ? 2 * amplitude : null;
}

function capacitorPlateGap(svg) {
  const body = uniqueComponentBody(svg, 'C1');
  // This is the fixed generic capacitor candidate. A second path (for an
  // adjustment arrow, for example) or a polarity label makes it a different
  // drawing even when the underlying plate spacing has not changed.
  const fragments = /<(?:line|circle)\b[^<>]*\/>|<text\b[^<>]*>([^<>]*)<\/text>/gu;
  if (body.replace(fragments, '').trim() || [...body.matchAll(/<circle\b/gu)].length !== 2)
    return null;
  const labels = [...body.matchAll(fragments)].flatMap(([, value]) =>
    value === undefined ? [] : [value],
  );
  if (
    labels.length !== 4 ||
    !['VOUT', 'GND', 'C1', '100 nF'].every((label) => labels.includes(label))
  )
    return null;
  const lines = lineSegments(body);
  if (lines.length !== 4 || lines.some((line) => !line)) return null;
  const plates = lines.filter(([x1, , x2]) => x1 === x2).sort((a, b) => a[0] - b[0]);
  if (plates.length !== 2) return null;
  const [[left, top, , bottom], [right, rightTop, , rightBottom]] = plates;
  if (left >= right || bottom - top !== 48 || top !== rightTop || bottom !== rightBottom)
    return null;
  const leads = lines.filter(([x1, , x2]) => x1 !== x2);
  return hasAxialLeads(body, leads, left, right, (top + bottom) / 2) ? right - left : null;
}

// The built-in RLC fixture emits one relative arc path and two axial leads.
// Reject unsupported structure rather than reading only the first correct arc.
function coilRadius(svg) {
  const body = uniqueComponentBody(svg, 'L1');
  const paths = [...body.matchAll(/<path\b[^>]*>/gu)];
  if (paths.length !== 1) return null;
  const [start, ...arcCommands] = (/\bd="([^"]+)"/u.exec(paths[0][0])?.[1] ?? '').split(' a');
  const origin = /^M(\d+) (\d+)$/u.exec(start);
  if (!origin || arcCommands.length !== 4) return null;
  const [x, y] = origin.slice(1).map(Number);
  const arcs = arcCommands.map((segment) => /^(\d+) \1 0 0 1 (\d+) 0$/u.exec(segment));
  if (arcs.some((arc) => !arc)) return null;
  const radius = Number(arcs[0][1]);
  if (radius <= 0 || arcs.some(([, r, dx]) => Number(r) !== radius || Number(dx) !== 2 * radius))
    return null;
  const end = x + 2 * radius * arcs.length;
  return hasAxialLeads(body, lineSegments(body), x, end, y) ? radius : null;
}

function voltageAxialDiameter(svg) {
  const body = uniqueComponentBody(svg, 'V1');
  // The center stroke must be painted after the circle, or the fill masks it.
  const axis =
    /<circle cx="(\d+)" cy="(\d+)" r="(\d+)"[^>]*\/><line x1="(\d+)" y1="\2" x2="(\d+)" y2="\2"/u.exec(
      body,
    );
  if (!axis) return null;
  const [cx, y, radius, left, right] = axis.slice(1).map(Number);
  const anchors = axialAnchors(body, y);
  if (
    !anchors ||
    left !== anchors[0] ||
    right !== anchors[1] ||
    left >= cx - radius ||
    right <= cx + radius
  )
    return null;
  // The polarity strokes are annotations of this candidate, not S00206.
  // Keep them on the correct sides of this particular circle and off its axis.
  if (
    /<\/?(?!circle\b|line\b|text\b)[A-Za-z]|\bmarker(?:-start|-mid|-end)?\s*=/u.test(body) ||
    [...body.matchAll(/<circle\b/gu)].length !== 3
  )
    return null;
  const marks = [
    [cx - 18, y - 21, cx - 18, y - 7],
    [cx - 25, y - 14, cx - 11, y - 14],
    [cx + 12, y - 14, cx + 26, y - 14],
  ];
  const [diameter, ...strokes] = lineSegments(body);
  if (
    diameter?.join() !== [left, y, right, y].join() ||
    strokes.length !== marks.length ||
    !marks.every((mark) => strokes.some((stroke) => stroke?.join() === mark.join()))
  )
    return null;
  return 2 * radius;
}

// Fixed current-source preview: no general SVG geometry or standards inference.
function currentTransverseDiameter(svg) {
  const body = uniqueComponentBody(svg, 'I1');
  if (/<\/?(?!circle\b|line\b|text\b)[A-Za-z]|\bmarker(?:-start|-mid|-end)?\s*=/u.test(body))
    return null;
  const circles = [...body.matchAll(/<circle\b[^>]*>/gu)];
  if (circles.length !== 3) return null;
  const shape = /^<circle cx="(\d+)" cy="(\d+)" r="(\d+)" fill="white"\/>$/u.exec(circles[0][0]);
  if (!shape) return null;
  const [cx, y, radius] = shape.slice(1).map(Number);
  const lines = lineSegments(body);
  if (radius <= 4 || lines.length !== 3 || lines.some((line) => !line)) return null;
  const [x1, y1, x2, y2] = lines[2];
  // Require the diameter after the filled body so the stroke remains visible.
  const lastLine = body.lastIndexOf('<line');
  return lastLine > circles[0].index &&
    x1 === cx &&
    x2 === cx &&
    y1 === y - radius &&
    y2 === y + radius &&
    hasAxialLeads(body, lines.slice(0, 2), cx - radius, cx + radius, y)
    ? y2 - y1
    : null;
}

const opampBody = (svg) =>
  /<g data-component="U1"[^>]*>([\s\S]*?)(?=<g data-component=|<\/svg>)/u.exec(svg)?.[1] ?? '';

function triangleIn(body) {
  const shape = /^<path d="M([\d.]+) ([\d.]+) V([\d.]+) L([\d.]+) ([\d.]+) Z"/u.exec(body);
  if (!shape) return null;
  const [base, top, bottom, tip, center] = shape.slice(1).map(Number);
  return top < bottom && center === (top + bottom) / 2 && base < tip
    ? { base, top, bottom, tip, center }
    : null;
}

function opampSupplyGap(svg) {
  const body = opampBody(svg);
  const triangle = triangleIn(body);
  if (!triangle) return null;
  const { base, top, bottom, tip, center } = triangle;
  const gaps = [];
  for (const [pin, edge, direction] of [
    ['V_PLUS', top, -1],
    ['V_MINUS', bottom, 1],
  ]) {
    const groups = [
      ...body.matchAll(new RegExp(`<g data-pin="${pin}"[^>]*>([\\s\\S]*?)</g>`, 'gu')),
    ];
    if (groups.length !== 1) return null;
    const markup = groups[0][1];
    const leads = lineSegments(markup);
    const anchors = [
      ...markup.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)" r="4" fill="white"\/>/gu),
    ];
    if (leads.length !== 1 || !leads[0] || anchors.length !== 1) return null;
    const [x, y1, endX, y2] = leads[0];
    const [anchorX, anchorY] = anchors[0].slice(1).map(Number);
    if (x !== endX || x !== anchorX || y1 !== anchorY || !(base < x && x < tip)) return null;
    const edgeY = center + ((edge - center) * (tip - x)) / (tip - base);
    if ((y1 - edgeY) * direction <= 0) return null;
    gaps.push(Math.abs(y2 - edgeY));
  }
  return Math.max(...gaps);
}

// Use only with fixed, single-group designators. Split packages have their
// own unit/domain-specific readers and must not be grouped by designator alone.
function uniqueComponentBody(svg, id) {
  const groups = [...svg.matchAll(new RegExp(`<g data-component="${id}"[^>]*>`, 'gu'))];
  if (groups.length !== 1) return '';
  // Built-in markup nests a <g> per pin. End at the component's own close tag.
  const rest = svg.slice(groups[0].index + groups[0][0].length);
  let depth = 1;
  for (const tag of rest.matchAll(/<g(?:\s[^>]*)?>|<\/g>/gu)) {
    depth += tag[0] === '</g>' ? -1 : 1;
    if (depth === 0) return rest.slice(0, tag.index);
  }
  return '';
}
const gateBody = (group) => group.split('<g data-pin=')[0];

function rectangularGateHeight(svg, id, marker) {
  const group = uniqueComponentBody(svg, id);
  const body = gateBody(group);
  if (/<path\b/u.test(body)) return null;
  const boxes = [...body.matchAll(/<rect x="(\d+)" y="(\d+)" width="(\d+)" height="(\d+)"/gu)];
  const marks = [...body.matchAll(/<text x="(\d+)" y="(\d+)"[^>]*>(&amp;|≥1)<\/text>/gu)];
  if (boxes.length !== 1 || marks.length !== 1 || marks[0][3] !== marker) return null;
  const [left, top, width, height] = boxes[0].slice(1).map(Number);
  const [x, baseline] = marks[0].slice(1, 3).map(Number);
  if (width !== 120 || !(left < x && x < left + width && top < baseline && baseline < top + height))
    return null;
  return gateLeadsMeetOutline(group, top + height / 2, (pin) => (pin === 'Y' ? left + width : left))
    ? height
    : null;
}

function gateLeadsMeetOutline(group, mid, outlineX) {
  const pins = [...group.matchAll(/<g data-pin="([^"]+)"[^>]*>([\s\S]*?)<\/g>/gu)];
  const pinNames = pins.map(([, pin]) => pin);
  if (pins.length !== 3 || !['A', 'B', 'Y'].every((pin) => pinNames.includes(pin))) return false;
  for (const [, pin, markup] of pins) {
    const leads = lineSegments(markup);
    const rings = [...markup.matchAll(/<circle cx="(\d+)" cy="(\d+)" r="3" fill="white"\/>/gu)];
    if (leads.length !== 1 || !leads[0] || rings.length !== 1) return false;
    const [inner, y, outer, endY] = leads[0];
    const [ringX, ringY] = rings[0].slice(1).map(Number);
    const expectedY = pin === 'A' ? mid - 18 : pin === 'B' ? mid + 18 : mid;
    if (y !== expectedY || endY !== y || ringX !== outer || ringY !== y) return false;
    if (
      Math.abs(inner - outlineX(pin, y)) > 0.001 ||
      (pin === 'Y' ? outer <= inner : outer >= inner)
    )
      return false;
  }
  return true;
}

function distinctiveAndHeight(svg) {
  const group = uniqueComponentBody(svg, 'U1');
  const body = gateBody(group);
  const paths = [...body.matchAll(/<path\b[^>]*>/gu)];
  if (paths.length !== 1 || /<rect\b/u.test(body)) return null;
  const shape = / d="M(\d+) (\d+) H(\d+) A(\d+) \4 0 0 1 \3 (\d+) H\1 Z"/u.exec(paths[0][0]);
  if (!shape) return null;
  const [left, top, cx, radius, bottom] = shape.slice(1).map(Number);
  const height = bottom - top;
  if (cx - left !== 64 || height !== 2 * radius) return null;
  // A 180° right-facing arc on a vertical diameter reaches cx + radius at mid-height.
  return gateLeadsMeetOutline(group, top + height / 2, (pin) => (pin === 'Y' ? cx + radius : left))
    ? height
    : null;
}

// Match this renderer's one closed, three-quadratic OR outline, not a general SVG path.
function distinctiveOrRecess(svg) {
  const group = uniqueComponentBody(svg, 'U2');
  const body = gateBody(group);
  const paths = [...body.matchAll(/<path\b[^>]*>/gu)];
  if (paths.length !== 1 || /<rect\b/u.test(body)) return null;
  const shape =
    /d="M(\d+) (\d+) Q(\d+) (\d+) (\d+) (\d+) Q\3 (\d+) \1 (\d+) Q(\d+) \6 \1 \2 Z"/u.exec(
      paths[0][0],
    );
  if (!shape) return null;
  const [back, top, frontControlX, upperControl, tip, mid, lowerControl, bottom, rearControlX] =
    shape.slice(1).map(Number);
  if (
    top !== mid - 36 ||
    bottom !== mid + 36 ||
    tip - back !== 125 ||
    frontControlX - back !== 75 ||
    upperControl !== mid - 40 ||
    lowerControl !== mid + 40 ||
    !(back < rearControlX && rearControlX < tip)
  )
    return null;

  const reachesOutline = gateLeadsMeetOutline(group, mid, (pin, y) => {
    // On the rear quadratic, the control y is the midpoint, so y(t) is linear.
    const t = (bottom - y) / (bottom - top);
    return pin === 'Y' ? tip : back + 2 * t * (1 - t) * (rearControlX - back);
  });
  return reachesOutline ? (rearControlX - back) / 2 : null;
}

// Fixed preview, not a switch-state classifier or an electrical measurement.
function switchGeometry(svg, state, nets) {
  const groups = [...svg.matchAll(/<g data-component="SW1"([^>]*)>([\s\S]*?)<\/g>/gu)];
  if (groups.length !== 1 || !groups[0][1].includes(` data-switch-state="${state}"`)) return null;
  const [, attributes, body] = groups[0];
  const annotated = [...attributes.matchAll(/\sdata-net-([12])="([^"]*)"/gu)];
  if (
    annotated.length !== 2 ||
    new Set(annotated.map(([, pin]) => pin)).size !== 2 ||
    annotated.some(([, pin, net]) => nets[pin] !== net)
  )
    return null;
  const circles = [...body.matchAll(/<circle\b[^>]*>/gu)];
  const rings = circles.map(([tag]) =>
    /<circle cx="(\d+)" cy="(\d+)" r="4" fill="white"\/>/u.exec(tag)?.slice(1).map(Number),
  );
  if (rings.length !== 4 || rings.some((ring) => !ring)) return null;
  rings.sort((a, b) => a[0] - b[0]);
  const [[start, y], [left], [right], [end]] = rings;
  const radius = 4;
  if (
    !(start < left && right < end) ||
    right - left !== 120 || // Candidate contact-center span, not a standard dimension.
    rings.some((ring) => ring[1] !== y)
  )
    return null;

  // The synthetic fixture supplies the expected names independently of SVG attributes.
  // Require an unambiguous painted label in each outer-terminal row slot.
  const rowLabels = [...body.matchAll(/<text x="(\d+)" y="(\d+)"([^>]*)>([^<]*)<\/text>/gu)].filter(
    ([, , yPos]) => Number(yPos) === y + 5,
  );
  const hasNet = (slot, anchor, net) =>
    rowLabels.some(
      ([, x, , attrs, value]) =>
        Number(x) === slot &&
        (/\stext-anchor="([^"]+)"/u.exec(attrs)?.[1] ?? 'start') === anchor &&
        value === net,
    );
  if (
    rowLabels.length !== 2 ||
    !hasNet(start - 10, 'end', nets[1]) ||
    !hasNet(end + 10, 'start', nets[2])
  )
    return null;

  const lines = lineSegments(body);
  if (lines.length !== 3 || lines.some((line) => !line)) return null;
  const leads = lines.filter(
    ([x1, y1, x2, y2]) =>
      y1 === y && y2 === y && ((x1 === start && x2 === left) || (x1 === right && x2 === end)),
  );
  if (leads.length !== 2 || new Set(leads.map(([x]) => x)).size !== 2) return null;
  const [x1, y1, x2, tip] = lines.find((line) => !leads.includes(line));
  if (x1 !== left + radius || y1 !== y || x2 !== right - radius) return null;
  if (state === 'closed' ? tip !== y : tip >= y - radius) return null;
  return { lift: y - tip, contacts: rings.length - 2 };
}

function junctionDotRadius(svg, geometry) {
  const id = geometry === 'T' ? 'x-t' : 'x-x';
  const groups = [
    ...svg.matchAll(new RegExp(`<g aria-label="${id}: connected">([\\s\\S]*?)</g>`, 'gu')),
  ];
  if (groups.length !== 1) return null;
  const body = groups[0][1];
  const circles = [...body.matchAll(/<circle\b[^>]*>/gu)];
  if (circles.length !== 1 || /<path\b/u.test(body)) return null;
  const dot = /^<circle cx="(\d+)" cy="(\d+)" r="(\d+)" fill="#253447"\/>$/u.exec(circles[0][0]);
  if (!dot) return null;
  const [cx, cy, radius] = dot.slice(1).map(Number);
  const lines = lineSegments(body);
  if (radius <= 0 || lines.length !== 2 || lines.some((line) => !line)) return null;
  const horizontal = lines.some(
    ([x1, y1, x2, y2]) => y1 === cy && y2 === cy && x1 < cx - radius && x2 > cx + radius,
  );
  const vertical = lines.some(
    ([x1, y1, x2, y2]) =>
      x1 === cx &&
      x2 === cx &&
      y2 > cy + radius &&
      (geometry === 'T' ? y1 === cy : y1 < cy - radius),
  );
  return horizontal && vertical ? radius : null;
}

// Numbered-pin rows in the fixed show/show candidate only, not the S01793 symbol.
function adcAnchoredPins(svg, component) {
  const nets = { ...component.terminals, ...component.power_terminals };
  // Literal pin captions that differ from the fixture net label (e.g. pin 3
  // is physically named REFGND, but intentionally shares the fixture's AGND).
  const captions = new Map([
    [2, 'REFIO / VREF'],
    [3, 'REFGND'],
    [9, 'CONVST / CS'],
    [11, 'SDO-0'],
    [12, 'ALARM / SDO-1 / GPO'],
  ]);
  const domains = new Map([
    ['analog', [5, 6]],
    ['digital', [7, 8, 9, 10, 11, 12, 13]],
    ['power', [1, 3, 14, 15, 16]],
    ['reference', [2, 4]],
  ]);
  const rows = [
    ...svg.matchAll(
      /<g data-component="U1" data-adc-domain="(\w+)"[^>]*>((?:(?!<g data-component=)[\s\S])*)/gu,
    ),
  ];
  const seen = new Set();
  const positions = new Set();
  for (const [, domain, body] of rows) {
    const pins = domains.get(domain);
    if (!pins) return null;
    const groups = [
      ...body.matchAll(/<g data-pin="(\d+)" data-net="([^"]+)"[\s]*>([\s\S]*?)<\/g>/gu),
    ];
    if (!groups.length) return null;
    for (const [, number, net, markup] of groups) {
      const pin = Number(number);
      if (number !== String(pin) || !pins.includes(pin) || seen.has(pin) || net !== nets[number])
        return null;
      const lines = lineSegments(markup);
      const anchors = [...markup.matchAll(/<circle\b[^>]*>/gu)];
      if (lines.length !== 1 || !lines[0] || anchors.length !== 1 || /<path\b/u.test(markup))
        return null;
      const [x, y, x2, y2] = lines[0];
      const position = `${x}:${y}`;
      if (
        positions.has(position) ||
        x2 !== x + 165 ||
        y2 !== y ||
        anchors[0][0] !== `<circle cx="${x}" cy="${y}" r="3" fill="white"/>`
      )
        return null;
      const labels = [...markup.matchAll(/<text x="(\d+)" y="(\d+)"[^>]*>([^<]*)<\/text>/gu)];
      if (
        labels.length !== 2 ||
        labels.some(([, tx]) => Number(tx) !== x) ||
        Number(labels[0][2]) !== y - 12 ||
        labels[0][3] !== `${number} ${captions.get(pin) ?? nets[number]}` ||
        Number(labels[1][2]) !== y + 22 ||
        labels[1][3] !== net
      )
        return null;
      seen.add(pin);
      positions.add(position);
    }
  }
  if (seen.size !== [...svg.matchAll(/<g data-pin=/gu)].length) return null;
  return seen.size;
}

// Fixed LM393P show candidate: measure two signal rows and one shared supply row.
function comparatorAnchoredPins(svg, component) {
  const rows = [
    ...svg.matchAll(
      /<g data-component="U1" (?:data-unit="([AB])"|data-package-power="[^"]+")[^>]*>([\s\S]*?)(?=<g data-component=|<\/svg>)/gu,
    ),
  ];
  if (rows.length !== 3) return null;
  const bodies = new Map(rows.map(([, unit, body]) => [unit ?? 'power', body]));
  const labels = (svg) => [
    ...svg.matchAll(/<text x="(\d+)" y="(\d+)" text-anchor="([\w-]+)"[^>]*>([^<]*)<\/text>/gu),
  ];
  const hasLabel = (marks, x, y, anchor, value) => {
    const matches = marks.filter(([, tx, ty]) => Number(tx) === x && Number(ty) === y);
    return matches.length === 1 && matches[0][3] === anchor && matches[0][4] === value;
  };
  const pinCount = (body, slots, nets) => {
    const pins = [...body.matchAll(/<g data-pin="(\d+)" data-net="([^"]+)">([\s\S]*?)<\/g>/gu)];
    if (pins.length !== slots.length || [...body.matchAll(/<g data-pin=/gu)].length !== pins.length)
      return 0;
    return slots.filter(([pin, y, side, role]) => {
      const matches = pins.filter(([, number]) => number === pin);
      if (matches.length !== 1 || matches[0][2] !== nets[pin]) return false;
      const markup = matches[0][3];
      const [inner, outer, tx, anchor] =
        side === 'left' ? [290, 200, 190, 'end'] : [410, 500, 510, 'start'];
      const segments = lineSegments(markup);
      const circles = [...markup.matchAll(/<circle\b[^>]*>/gu)];
      const marks = labels(markup);
      return (
        segments.length === 1 &&
        segments[0]?.join() === [inner, y, outer, y].join() &&
        circles.length === 1 &&
        circles[0][0] === `<circle cx="${outer}" cy="${y}" r="3" fill="white"/>` &&
        marks.length === 2 &&
        hasLabel(marks, tx, y + 4, anchor, nets[pin]) &&
        hasLabel(marks, (inner + outer) / 2, y - 5, 'middle', `${pin} ${role}`)
      );
    }).length;
  };
  let count = 0;
  const axes = new Set();
  for (const unit of ['A', 'B']) {
    const body = bodies.get(unit);
    if (!body) return null;
    const paths = [...body.matchAll(/<path\b[^>]*>/gu)];
    const geometry = /^<path d="M290 (\d+) V(\d+) L410 (\d+) Z" fill="white"\/>$/u.exec(
      paths[0]?.[0] ?? '',
    );
    if (paths.length !== 1 || !geometry) return null;
    const [top, bottom, y] = geometry.slice(1).map(Number);
    const marks = labels(body);
    if (
      y - top !== 37 ||
      bottom - y !== 37 ||
      axes.has(y) ||
      marks.filter(([, , , , label]) => ['+', '−', 'OC'].includes(label)).length !== 3 ||
      !hasLabel(marks, 305, y - 11, 'start', '+') ||
      !hasLabel(marks, 305, y + 20, 'start', '−') ||
      !hasLabel(marks, 356, y + 4, 'start', 'OC') ||
      !hasLabel(marks, 427, y - 28, 'start', `U1.${unit} LM393P`)
    )
      return null;
    axes.add(y);
    const { IN_PLUS, IN_MINUS, OUT } = component.package_units[unit];
    count += pinCount(
      body,
      [
        [IN_PLUS, y - 15, 'left', 'IN+'],
        [IN_MINUS, y + 15, 'left', 'IN−'],
        [OUT, y, 'right', 'OUT'],
      ],
      component.terminals,
    );
  }
  const supply = bodies.get('power');
  const rectangles = [...(supply ?? '').matchAll(/<rect\b[^>]*>/gu)];
  const box = /^<rect x="290" y="(\d+)" width="120" height="48" fill="white"\/>$/u.exec(
    rectangles[0]?.[0] ?? '',
  );
  if (rectangles.length !== 1 || !box) return null;
  const y = Number(box[1]) + 24;
  if (axes.has(y) || !hasLabel(labels(supply), 300, y + 4, 'start', 'U1 shared supply'))
    return null;
  return (
    count +
    pinCount(
      supply,
      [
        ['8', y, 'left', 'VCC'],
        ['4', y, 'right', 'GND'],
      ],
      component.power_terminals,
    )
  );
}

export function measureGeometry({
  rlcSvg,
  ieeeResistorSvg,
  currentSourceSvg,
  opampSupplySvg,
  rectangularGateSvg,
  distinctiveGateSvg,
  switchClosedSvg,
  switchOpenSvg,
  junctionSvg,
  adcSvg,
  comparatorSvg,
} = {}) {
  const measured = [];
  const record = (id, actual, expected, note, tolerance = 0.001) =>
    measured.push({
      id,
      actual: typeof actual === 'number' ? round(actual) : actual,
      expected,
      matches:
        typeof actual === 'number' ? Math.abs(actual - expected) <= tolerance : actual === expected,
      note,
    });

  const rlc =
    rlcSvg ??
    renderSchematic(fixture('rlc-series-parallel.ir.json'), {
      backend: 'svg',
      preset: 'default',
    }).svg;
  record(
    'passive.resistor.rect',
    readAbsoluteSvg(resistorRatio, rlc),
    5,
    'R1 矩形体宽高比（记录为 120×24）；两侧引线从端子圆心接至体框中点',
  );

  const ieeeResistor =
    ieeeResistorSvg ??
    renderSchematic(fixture('rlc-series-parallel.ir.json'), {
      backend: 'svg',
      preset: 'ieee-classic',
    }).svg;
  record(
    'passive.resistor.zigzag',
    readAbsoluteSvg(resistorZigzagHeight, ieeeResistor),
    24,
    'IEEE 预览 R1 七段交替折线（主体跨 120）；两端回到轴线并与引线、端子圆心相接。读数为峰谷高差',
  );

  record(
    'passive.capacitor.plates',
    readAbsoluteSvg(capacitorPlateGap, rlc),
    16,
    '等长平行极板的间距（实现值 16）；两侧同轴引线各止于一片极板的中点',
  );

  record(
    'passive.inductor.semicircles',
    readAbsoluteSvg(coilRadius, rlc),
    15,
    '四个等半径半圆、两侧同轴引线；记录为单弧跨 30、弧高 15',
  );

  record(
    'power.dc-voltage-source.circle',
    readAbsoluteSvg(voltageAxialDiameter, rlc),
    64,
    '轴线从一侧端子圆心穿过主体至另一侧端子圆心；读数仅为圆内直径',
  );

  const currentSource =
    currentSourceSvg ??
    renderSchematic(fixture('current-source-preview.ir.json'), {
      backend: 'svg',
      preset: 'default',
    }).svg;
  record(
    'energy.dc-current-source.transverse-diameter',
    readAbsoluteSvg(currentTransverseDiameter, currentSource),
    64,
    'I1 圆内直径垂直于端子轴，两侧引线止于圆周，不含箭头笔画；读数只锁定内置通用候选',
  );

  const opamp = renderSchematic(fixture('opamp-inverting.ir.json'), {
    backend: 'svg',
    preset: 'default',
  }).svg;
  const triangle = readAbsoluteSvg((svg) => triangleIn(opampBody(svg)), opamp);
  const ratio = triangle ? (triangle.tip - triangle.base) / (triangle.bottom - triangle.top) : null;
  record('analog.opamp.triangle', ratio, round(Math.sqrt(3) / 2), '等边三角深度/底 = √3/2');

  // Supply stubs must meet the equilateral outline after the depth changed.
  const supplySvg =
    opampSupplySvg ??
    renderSchematic(fixture('opamp-inverting.ir.json'), {
      backend: 'svg',
      preset: 'default',
      powerPresentation: {
        diagram_context: 'engineering_schematic',
        user_settings: { supply_pins: 'show', supply_rails: 'show' },
      },
    }).svg;
  const supplyGap = readAbsoluteSvg(opampSupplyGap, supplySvg);
  record(
    'analog.opamp.supply-stub',
    supplyGap === null ? null : round(supplyGap, 3),
    0,
    '两根供电引线须从各自端子圆心起笔；取各自斜边处的最大偏差（允许坐标舍入）',
    // The outline coordinate is rounded to 0.01 when drawn, so allow that rounding here.
    0.02,
  );

  const gate =
    distinctiveGateSvg ??
    renderSchematic(fixture('mixed-gates.ir.json'), {
      backend: 'svg',
      preset: 'default',
    }).svg;
  const rectangularGate =
    rectangularGateSvg ??
    renderSchematic(fixture('mixed-gates.ir.json'), {
      backend: 'svg',
      preset: 'custom',
      category_overrides: {
        logic_basic: { system: 'IEC', standard: 'IEC 60617:2026 DB', style: 'rectangular' },
      },
    }).svg;
  record(
    'logic.and.distinctive',
    readAbsoluteSvg(distinctiveAndHeight, gate),
    72,
    'U1 特征形与门体高；A/B 接平背，Y 接半圆弧中点（实现值）',
  );
  record(
    'logic.or.distinctive',
    readAbsoluteSvg(distinctiveOrRecess, gate),
    15,
    'U2 特征形或门弧背凹进量；三根引线经曲线或尖端接到各自端子（实现值）',
  );
  record(
    'logic.and.rectangular',
    readAbsoluteSvg(rectangularGateHeight, rectangularGate, 'U1', '&amp;'),
    72,
    'U1 与门矩形体高、三引线接点及体内 & 标记（实现值）',
  );
  record(
    'logic.or.rectangular',
    readAbsoluteSvg(rectangularGateHeight, rectangularGate, 'U2', '≥1'),
    72,
    'U2 或门矩形体高、三引线接点及体内 ≥1 标记（实现值）',
  );
  // Switch candidate uses explicit synthetic positions; neither implies a normal-state contact type.
  const switchIr = {
    ir_version: 'schematic-ir/1.0',
    document_id: 'synthetic-spst',
    read_status: 'born-digital',
    source: { kind: 'generated' },
    interpretation: { detected_families: [], crossing_convention: 'unknown' },
    components: [
      {
        id: 'SW1',
        type: 'switch_control.spst',
        device_class: 'switch',
        terminals: { 1: 'GND', 2: 'OUT' },
        state: 'closed',
      },
    ],
    nets: { GND: { spice_ground: true }, OUT: {} },
    observations: { wires: [], crossings: [] },
  };
  const closed =
    switchClosedSvg ?? renderSchematic(switchIr, { backend: 'svg', preset: 'default' }).svg;
  const open =
    switchOpenSvg ??
    renderSchematic(
      { ...switchIr, components: [{ ...switchIr.components[0], state: 'open' }] },
      { backend: 'svg', preset: 'default' },
    ).svg;
  const switchNets = switchIr.components[0].terminals;
  const closedGeometry = readAbsoluteSvg(switchGeometry, closed, 'closed', switchNets);
  const openGeometry = readAbsoluteSvg(switchGeometry, open, 'open', switchNets);
  record(
    'switch.spst.blade',
    closedGeometry?.lift ?? null,
    0,
    'SW1 闭态刀片水平，并接到两侧内圈边缘',
  );
  record(
    'switch.spst.open-blade',
    openGeometry?.lift ?? null,
    25,
    '合成声明开态：SW1 尖端脱离内圈；读数是垂直抬升，不是环面净距或常态判定',
  );
  record(
    'switch.spst.terminals',
    closedGeometry?.contacts ?? null,
    2,
    'SW1 闭态两内圈与外端同轴，分别有引线相接（半径为候选值 4）',
  );

  const junction =
    junctionSvg ??
    renderSchematic(fixture('connected-junction-preview.ir.json'), {
      backend: 'svg',
      preset: 'default',
    }).svg;
  const tRadius = readAbsoluteSvg(junctionDotRadius, junction, 'T');
  const xRadius = readAbsoluteSvg(junctionDotRadius, junction, 'X');
  record(
    'connection.junction-dot',
    tRadius === xRadius ? tRadius : null,
    5,
    'Default 图例的带点 T 与带点 X 各有一个与两轴相接的实心点；共同半径仅为内置实现值',
  );

  const adcIr = fixture('ads8681w-domains.ir.json');
  const adc =
    adcSvg ??
    renderSchematic(adcIr, {
      backend: 'svg',
      powerPresentation: {
        diagram_context: 'engineering_schematic',
        user_settings: { supply_pins: 'show', reference_voltage_pins: 'show' },
      },
    }).svg;
  record(
    'device.ads8681w.adc',
    readAbsoluteSvg(adcAnchoredPins, adc, adcIr.components[0]),
    16,
    'ADS8681W 全显内置预览：四域编号脚各有独立圆心与 165 单位引线；脚名和夹具网标分读，不核功能图元或封装合规',
  );

  const comparatorIr = fixture('lm393p-pullups.ir.json');
  const comparator =
    comparatorSvg ??
    renderSchematic(comparatorIr, {
      backend: 'svg',
      preset: 'default',
      powerPresentation: {
        diagram_context: 'engineering_schematic',
        user_settings: { supply_pins: 'show' },
      },
    }).svg;
  record(
    'device.lm393p.comparator',
    readAbsoluteSvg(comparatorAnchoredPins, comparator, comparatorIr.components[0]),
    8,
    'LM393P 全显内置预览：A/B 两单元的输入符号、OC 注记与六个信号端子，另核两个共享供电端子；不证明输出级或封装合规',
  );

  return measured;
}

export function auditReport() {
  const measured = measureGeometry();
  return {
    schema_version: 'glyph-geometry-audit/1.0',
    scope: 'builtin-preview-candidate-geometry-only',
    runtime_release: false,
    matches: measured.every(({ matches }) => matches),
    measured,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const report = auditReport();
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  process.exitCode = report.matches ? 0 : 2;
}
