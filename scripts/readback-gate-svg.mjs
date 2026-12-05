#!/usr/bin/env node
/**
 * Geometric readback of an actual gate SVG into `schematic-readback/1.0` observations.
 *
 * It measures pin dots, closed bodies, captions and label lines in the supplied
 * document. Labels are source-authored text; what this tool establishes is where the
 * renderer actually placed each label relative to a pin dot and its body. Passive
 * pin numbers are read from left/right position, not from any number printed on the
 * drawing. It is not a standards check, an execution proof, or a general netlist tool.
 */
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TextDecoder } from 'node:util';

import { readBounded } from './bounded-read.mjs';
import { mixedGateDrawingMarkup } from './mixed-gate-svg-drawing.mjs';

const MAX_BYTES = 4 * 1024 * 1024;
const BACKENDS = new Set(['circuitikz', 'schemdraw']);
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const fail = (code, message = code) => {
  throw Object.assign(new Error(message), { code });
};
const attr = (attrs, name) => {
  const found = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:'([^']*)'|"([^"]*)")`, 'u').exec(attrs);
  return found ? (found[1] ?? found[2]) : undefined;
};
const num = (attrs, name) => {
  const value = attr(attrs, name);
  return value === undefined ? 0 : Number(value);
};
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const compact = (value) => value.replace(/[ \t]{1,}/gu, ' ').trim();
const tight = (value) => value.replace(/[ \t]{1,}/gu, '');

function decode(value) {
  return value
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&amp;', '&');
}

const ARITY = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, Z: 0 };

/** Absolute points of one path, control points included, plus whether it is closed. */
export function pathPoints(d) {
  const points = [];
  let current = [0, 0];
  let start = [0, 0];
  let index = 0;
  const invalid = () => ({ points: [], closed: false });
  const tokens = [...d.matchAll(/([A-Za-z])|([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)/gu)];
  let end = 0;
  for (const token of tokens) {
    if (!/^[\s,]*$/u.test(d.slice(end, token.index))) return invalid();
    end = token.index + token[0].length;
  }
  if (!/^[\s,]*$/u.test(d.slice(end))) return invalid();
  if (!['M', 'm'].includes(tokens[0]?.[1])) return invalid();
  let command = null;
  let relative = false;
  let closed = false;
  while (index < tokens.length) {
    const letter = tokens[index][1];
    if (letter) {
      command = letter.toUpperCase();
      relative = letter === letter.toLowerCase();
      index += 1;
      if (command === 'Z') {
        current = [...start];
        points.push(current);
        closed = true;
        command = null;
        continue;
      }
    }
    const arity = ARITY[command];
    if (!arity) return invalid();
    const values = [];
    for (let i = 0; i < arity; i += 1) {
      const raw = tokens[index + i]?.[2];
      const value = Number(raw);
      if (!Number.isFinite(value)) return invalid();
      values.push(value);
    }
    index += arity;
    const base = relative ? current : [0, 0];
    const at = (i) => [base[0] + values[i], base[1] + values[i + 1]];
    if (command === 'M' || command === 'L' || command === 'T') {
      current = at(0);
      if (command === 'M') {
        start = [...current];
        command = 'L'; // Subsequent coordinate pairs in the same move are implicit lines.
      }
      points.push(current);
    } else if (command === 'H') {
      current = [base[0] + values[0], current[1]];
      points.push(current);
    } else if (command === 'V') {
      current = [current[0], base[1] + values[0]];
      points.push(current);
    } else {
      for (let i = 0; i < values.length; i += 2) {
        const point = at(i);
        points.push(point);
        current = point;
      }
    }
  }
  return points.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y))
    ? { points, closed }
    : invalid();
}

function boxOf(points) {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

// A polyline may approximate a curved gate (as Schemdraw does). Only four
// axis-aligned sides and four different corners establish a rectangle here.
function rectangularPath(d, points) {
  if (!/^M[LHV\d\s.,-]+Z$/u.test(d.trim()) || points.length !== 5) return false;
  if (new Set(points.slice(0, 4).map(([x, y]) => `${x},${y}`)).size !== 4) return false;
  return points.slice(0, 4).every(([x, y], i) => {
    const [nextX, nextY] = points[(i + 1) % 4];
    return (x === nextX) !== (y === nextY);
  });
}

const translation =
  /^matrix\(\s*1\s+0\s+0\s+1\s+([-+]?(?:\d+\.?\d*|\.\d+))\s+([-+]?(?:\d+\.?\d*|\.\d+))\s*\)$/u;

function translationOffset(attrs) {
  const count = [...attrs.matchAll(/(?:^|\s)transform\s*=/gu)].length;
  if (!count) return [0, 0];
  const offset =
    count === 1 &&
    translation
      .exec(attr(attrs, 'transform')?.trim() ?? '')
      ?.slice(1)
      .map(Number);
  if (!offset || !offset.every(Number.isFinite))
    fail('READBACK_INCOMPLETE', 'unsupported-transform');
  return offset;
}

/** Positioned labels, pin dots and closed bodies of one SVG document. */
export function measure(svg) {
  const drawing = mixedGateDrawingMarkup(svg, (message) => fail('READBACK_INCOMPLETE', message));
  const texts = [];
  const rules = [];
  const dots = [];
  const shapes = [];
  const stack = [{ dx: 0, dy: 0, x: 0, y: 0 }];
  for (const match of drawing.matchAll(/<(\/?)(\w+)([^>]*?)(\/?)>|([^<]+)/gu)) {
    const [, closing, tag, attrs, selfClosing, text] = match;
    const top = stack.at(-1);
    if (text !== undefined) {
      if (text.trim() !== '') texts.push({ x: top.x, y: top.y, text: decode(text) });
      continue;
    }
    if (closing === '/') {
      if (tag === 'text' || tag === 'tspan' || tag === 'g') stack.pop();
      continue;
    }
    // Frozen samples do not require inline visibility modifiers. Fail closed
    // rather than assuming their text/geometry is painted or evaluating CSS.
    if (
      /(?:^|\s)(?:display|visibility|opacity|fill-opacity|stroke-opacity|clip-path|mask|filter)\s*=/u.test(
        attrs,
      ) ||
      (attr(attrs, 'style') !== undefined &&
        (!['path', 'circle', 'ellipse', 'rect'].includes(tag) ||
          /(?:^|;)\s*(?:display|visibility|opacity|fill-opacity|stroke-opacity|clip-path|mask|filter)\s*:/iu.test(
            attr(attrs, 'style'),
          )))
    )
      fail('READBACK_INCOMPLETE', 'unsupported-visibility');
    // Never measure a visually transformed drawing using untransformed coordinates.
    const [dx, dy] = translationOffset(attrs);
    const at = { dx: top.dx + dx, dy: top.dy + dy };
    if (!Number.isFinite(at.dx) || !Number.isFinite(at.dy))
      fail('READBACK_INCOMPLETE', 'unsupported-transform');
    if (selfClosing === '/' && ['g', 'text', 'tspan'].includes(tag)) continue;
    if (tag === 'g') {
      stack.push({ ...at, x: top.x, y: top.y });
      continue;
    }
    if (tag === 'text') {
      stack.push({ ...at, x: num(attrs, 'x') + at.dx, y: num(attrs, 'y') + at.dy });
      continue;
    }
    if (tag === 'tspan') {
      const lineShift = /(?:^|\s)dy=(?:'|")(-?[\d.]+)/u.exec(attrs);
      stack.push({
        ...at,
        x: num(attrs, 'x') + at.dx,
        y: top.y + dy + (lineShift ? Number(lineShift[1]) : 0),
      });
      continue;
    }
    if (tag === 'rect') {
      const x = num(attrs, 'x') + at.dx;
      const y = num(attrs, 'y') + at.dy;
      const w = num(attrs, 'width');
      const h = num(attrs, 'height');
      if (h > 0 && h <= 0.8 && w > 0.5 && w <= 6)
        rules.push({ x: x + w / 2, y, left: x, right: x + w, baseline: y + h });
      else if (h >= 8 && w >= 10 && h <= 80 && w <= 200)
        shapes.push({ x, y, w, h, curved: false, rectangular: true, filled: false });
      continue;
    }
    if (tag === 'circle' || tag === 'ellipse') {
      const rx = num(attrs, tag === 'circle' ? 'r' : 'rx');
      const cx = num(attrs, 'cx') + at.dx;
      const cy = num(attrs, 'cy') + at.dy;
      if (rx > 0.8 && rx <= 4.5) dots.push({ x: cx, y: cy });
      else if (rx > 4.5)
        shapes.push({
          x: cx - rx,
          y: cy - num(attrs, tag === 'circle' ? 'r' : 'ry') + at.dy,
          w: 2 * rx,
          h: 2 * rx,
          curved: false,
        });
      continue;
    }
    if (tag === 'path') {
      const d = attr(attrs, 'd') ?? '';
      const { points, closed } = pathPoints(d);
      // Schemdraw fills gate bodies as open outlines, so closure cannot be required;
      // separate wire stubs share one bounding box, so multi-subpath paths are not bodies.
      const subpaths = (d.match(/[Mm]/gu) ?? []).length;
      if (points.length < 4) continue;
      const box = boxOf(points.map(([x, y]) => [x + at.dx, y + at.dy]));
      // A wide passive body may combine its leads; narrow multi-stub groups may not.
      if (!closed && subpaths !== 1 && box.w < 40) continue;
      const style = `${attrs}`;
      const filled = /fill:(?!none)/u.test(style) || /(?:^|\s)fill=(?:'|")(?!none)/u.test(style);
      if (box.w <= 4.6 && box.h <= 4.6 && box.w >= 1.2)
        dots.push({ x: box.x + box.w / 2, y: box.y + box.h / 2 });
      else if (box.w >= 10 && box.w <= 200 && box.h >= 8 && box.h <= 80)
        shapes.push({
          ...box,
          curved: /[CSQ]/u.test(d),
          rectangular: rectangularPath(d, points),
          filled,
        });
      continue;
    }
    if (selfClosing !== '/') stack.push({ ...at, x: top.x, y: top.y });
  }
  const lines = groupLines(texts, rules);
  return {
    labels: lines.labels,
    rows: lines.rows,
    dots: dedupe(dots),
    shapes: dedupeShapes(shapes).sort((a, b) => a.y - b.y),
  };
}

/** Visual rows: full row text for notes, and chunks for individual labels. */
function groupLines(texts, rules) {
  const rows = [];
  const all = [
    ...texts.map((run) => ({ ...run, kind: 'text' })),
    ...rules.map((rule) => ({ ...rule, kind: 'rule' })),
  ];
  for (const item of all) {
    const row = rows.find(({ y }) => Math.abs(y - item.y) <= 1.6);
    if (row) {
      row.items.push(item);
      row.y = Math.min(row.y, item.y);
    } else rows.push({ y: item.y, items: [item] });
  }
  const labels = [];
  const fullRows = [];
  for (const row of rows) {
    const ordered = row.items.sort((a, b) => a.x - b.x);
    for (const [i, rule] of ordered.entries()) {
      if (rule.kind !== 'rule') continue;
      const before = ordered[i - 1];
      const after = ordered[i + 1];
      // In the frozen dvisvgm artifact, the rule ends at the suffix's x and
      // its lower edge sits on the shared baseline. The prefix anchor can
      // be up to one word away; this is not a font advance measurement.
      if (
        before?.kind !== 'text' ||
        after?.kind !== 'text' ||
        before.x >= rule.left ||
        rule.left - before.x > 40 ||
        Math.abs(after.x - rule.right) > 0.01 ||
        Math.abs(before.y - rule.baseline) > 0.01 ||
        Math.abs(after.y - rule.baseline) > 0.01
      )
        fail('READBACK_INCOMPLETE', 'detached-underscore');
    }
    const textOf = (items) =>
      compact(items.map((item) => (item.kind === 'rule' ? '_' : item.text)).join('')).trim();
    fullRows.push({ x: ordered[0].x, y: row.y, text: textOf(ordered) });
    let chunk = [ordered[0]];
    const flush = () => {
      const text = textOf(chunk);
      if (text !== '') labels.push({ x: chunk[0].x, y: row.y, text });
    };
    for (let i = 1; i < ordered.length; i += 1) {
      const gap = Math.abs(ordered[i].x - ordered[i - 1].x);
      // Underscore rules glue the glyph runs around them regardless of spacing.
      const glue = ordered[i].kind === 'rule' || ordered[i - 1].kind === 'rule';
      // Otherwise runs of one label sit closer than this; adjacent labels do not.
      if (!glue && gap > 25) {
        flush();
        chunk = [ordered[i]];
      } else chunk.push(ordered[i]);
    }
    if (chunk.length) flush();
  }
  return {
    labels: labels.sort((a, b) => a.y - b.y || a.x - b.x),
    rows: fullRows.sort((a, b) => a.y - b.y || a.x - b.x),
  };
}

function dedupe(points) {
  const out = [];
  for (const point of points)
    if (
      !out.some((other) => Math.abs(other.x - point.x) < 0.6 && Math.abs(other.y - point.y) < 0.6)
    )
      out.push(point);
  return out.sort((a, b) => a.y - b.y || a.x - b.x);
}

function dedupeShapes(shapes) {
  const out = [];
  for (const shape of shapes) {
    if (out.some((other) => Math.abs(other.x - shape.x) < 0.6 && Math.abs(other.y - shape.y) < 0.6))
      continue;
    out.push(shape);
  }
  return out;
}

const PIN = /^([ABY]):[ ]*(\S+)$/u;
const CAPTION = /^([A-Za-z][\w-]{0,11}?)(AND|OR)$/u;
const PASSIVE = /^([A-Za-z][\w-]{0,11}?):/u;
const GROUND_NOTE = /^Referenceground\(SPICEnode0\):(\S+)$/u;

/** Associate labels, dots and bodies by proximity in the fixed layout; no stroke tracing. */
function inspectGates(svg) {
  const { labels, rows, dots, shapes } = measure(svg);
  const free = labels.map((line) => ({ ...line, used: false }));
  const bodies = shapes.map((shape) => ({ ...shape, kind: 'unknown', id: null, pins: [] }));
  const problems = [];
  for (const body of bodies) {
    const above = free.filter(
      (line) =>
        line.y < body.y + 3 &&
        line.y > body.y - 14 &&
        line.x > body.x - 8 &&
        line.x < body.x + body.w,
    );
    const captions = above.filter(
      ({ text }) => CAPTION.test(tight(text)) || PASSIVE.test(tight(text)),
    );
    if (captions.length > 1 || captions[0]?.used) {
      problems.push('ambiguous-body-caption');
      continue;
    }
    if (!captions.length) continue;
    const [caption] = captions;
    const gate = CAPTION.exec(tight(caption.text));
    if (gate) {
      const [, id, operation] = gate;
      body.kind = 'gate';
      body.id = id;
      body.operation = operation;
    } else {
      body.kind = 'passive';
      body.id = PASSIVE.exec(tight(caption.text))[1];
    }
    caption.used = true;
  }
  for (const dot of dots) {
    const touching = bodies
      .map((body) => {
        const vertical = dot.y > body.y - 1.5 && dot.y < body.y + body.h + 1.5;
        const left = dot.x < body.x + 1 ? body.x - dot.x : Number.POSITIVE_INFINITY;
        const right =
          dot.x > body.x + body.w - 1 ? dot.x - (body.x + body.w) : Number.POSITIVE_INFINITY;
        return {
          body,
          vertical,
          gap: Math.min(left, right),
          side: left <= right ? 'left' : 'right',
        };
      })
      .filter(({ vertical, gap }) => vertical && gap < 50);
    if (touching.length === 0) continue;
    if (touching.length !== 1) {
      problems.push('ambiguous-pin-owner');
      continue;
    }
    const [{ body, side }] = touching;
    const nearby = free.filter(
      (line) => Math.abs(line.y - dot.y) <= 4.2 && (line.x < dot.x ? 'left' : 'right') === side,
    );
    const matches =
      body.kind === 'gate'
        ? nearby.filter(({ text }) => PIN.test(tight(text)))
        : body.kind === 'passive'
          ? nearby.filter(({ text }) => !PIN.test(tight(text)) && /^\S+$/u.test(tight(text)))
          : [];
    if (matches.length > 1 || matches[0]?.used) {
      problems.push(`ambiguous-pin-label:${body.id ?? '?'}`);
      continue;
    }
    if (!matches.length) {
      problems.push(`unlabelled-pin:${body.id ?? '?'}:${body.kind}`);
      continue;
    }
    const [line] = matches;
    line.used = true;
    if (body.kind === 'gate') {
      const [, pin, net] = PIN.exec(tight(line.text));
      body.pins.push({ pin, net, side });
    } else {
      // Left/right position is the only numbering evidence a passive drawing offers here.
      body.pins.push({ pin: side === 'left' ? '1' : '2', net: tight(line.text), side });
    }
  }
  for (const body of bodies) {
    if (body.kind === 'unknown') problems.push(`unidentified-shape:${round(body.h)}`);
    if (body.kind !== 'gate') continue;
    const inputs = body.pins
      .filter(({ side }) => side === 'left')
      .map(({ pin }) => pin)
      .sort();
    const outputs = body.pins.filter(({ side }) => side === 'right').map(({ pin }) => pin);
    if (inputs.join(',') !== 'A,B') problems.push(`inputs-not-A,B:${body.id}`);
    if (outputs.join(',') !== 'Y') problems.push(`output-not-Y:${body.id}`);
    if (body.pins.length !== 3) problems.push(`pin-count:${body.id}`);
  }
  const groups = new Map();
  for (const body of bodies) {
    if (body.id === null) continue;
    for (const pin of body.pins) {
      if (!groups.has(pin.net)) groups.set(pin.net, []);
      groups.get(pin.net).push([body.id, pin.pin]);
    }
  }
  // Use whole rows because the archive may split a legend across SVG text runs.
  const noteRows = rows
    .map((row) => tight(row.text))
    .filter((text) => text.includes('Referenceground'));
  const notes = noteRows.flatMap((text) => text.match(/Referenceground/gu));
  const candidate = notes.length === 1 ? GROUND_NOTE.exec(noteRows[0])?.[1] : null;
  let groundNet = null;
  if (!notes.length) problems.push('no-reference-ground-note');
  else if (notes.length > 1) problems.push('multiple-reference-ground-notes');
  else if (!candidate) problems.push('invalid-reference-ground-note');
  else if (!groups.has(candidate)) problems.push('reference-ground-net-not-observed');
  else groundNet = candidate;
  const observations = [...groups.entries()]
    .map(([net, terminals]) => ({
      terminals: terminals.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1])),
      referenceGround: net === groundNet,
      net,
    }))
    .sort(
      (a, b) =>
        a.terminals[0][0].localeCompare(b.terminals[0][0]) ||
        a.terminals[0][1].localeCompare(b.terminals[0][1]),
    );
  const marks = free
    .filter((line) => !line.used && /^[&≥1]+$/u.test(tight(line.text)))
    .map((line) => {
      const inside = bodies.filter(
        (body) =>
          body.kind === 'gate' &&
          line.x > body.x &&
          line.x < body.x + body.w &&
          line.y > body.y &&
          line.y < body.y + body.h,
      );
      return { mark: tight(line.text), inside: inside.map((body) => body.id) };
    });
  // Check the frozen candidates, not all symbols allowed by a standard. This
  // uses text anchor positions rather than visual bounds of the printed glyphs.
  if (marks.some(({ inside }) => inside.length !== 1)) problems.push('unassociated-gate-mark');
  for (const body of bodies.filter(({ kind }) => kind === 'gate')) {
    const observed = marks.filter(({ inside }) => inside.length === 1 && inside[0] === body.id);
    if (!body.rectangular) {
      if (observed.length) problems.push(`unexpected-distinctive-gate-mark:${body.id}`);
    } else {
      const expected = body.operation === 'AND' ? '&' : '≥1';
      if (observed.length !== 1 || observed[0].mark !== expected)
        problems.push(`wrong-gate-mark:${body.id}`);
    }
  }
  return {
    bodies: bodies.map(({ id, kind, operation, curved, x, y, w, h, pins }) => ({
      id,
      kind,
      ...(operation === undefined ? {} : { operation }),
      curved,
      rect: { x: round(x), y: round(y), w: round(w), h: round(h) },
      pins: pins.map(({ pin, net, side }) => ({ pin, net, side })),
    })),
    observations,
    marks,
    groundNet,
    problems,
  };
}

/** Fixed-layout terminal and shape observations, without the caption operation. */
export function readGates(svg) {
  const { bodies, ...rest } = inspectGates(svg);
  return {
    ...rest,
    bodies: bodies.map(({ operation: _operation, ...body }) => body),
  };
}

/** Caption operations of the fixed gate candidates; never a logic evaluation. */
export function readGateOperations(svg) {
  const { bodies, problems } = inspectGates(svg);
  return {
    problems,
    gates: bodies
      .filter(({ kind, operation }) => kind === 'gate' && operation !== undefined)
      .map(({ id, operation }) => ({ component_id: id, operation })),
  };
}

const round = (value) => Math.round(value * 100) / 100;

export function evidenceFor({ svg, source, backend }) {
  if (!BACKENDS.has(backend)) fail('UNKNOWN_BACKEND');
  const read = readGates(svg);
  if (read.problems.length) fail('READBACK_INCOMPLETE', read.problems.join(','));
  return {
    schema_version: 'schematic-readback/1.0',
    backend,
    source_sha256: sha256(Buffer.from(source, 'utf8')),
    artifact_sha256: sha256(Buffer.from(svg, 'utf8')),
    groups: read.observations.map(({ terminals, referenceGround }) => ({
      terminals,
      referenceGround,
    })),
  };
}

if (process.argv[1] && resolve(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    const args = process.argv.slice(2);
    const options = {};
    for (let i = 0; i < args.length; i += 2) {
      if (
        !['--svg', '--source', '--backend', '--diagnostics'].includes(args[i]) ||
        args[i + 1] === undefined
      )
        fail('USAGE', 'usage: readback-gate-svg.mjs --backend <name> --source <file> --svg <file>');
      options[args[i].slice(2)] = args[i + 1];
    }
    const source = utf8.decode(readBounded(options.source, MAX_BYTES, 'source'));
    const svg = utf8.decode(readBounded(options.svg, MAX_BYTES, 'SVG'));
    const result = options.diagnostics
      ? readGates(svg)
      : evidenceFor({ svg, source, backend: options.backend });
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    if (result.problems?.length) process.exitCode = 2;
  } catch (error) {
    process.stderr.write(`readback-gate-svg: ${error?.code ?? 'INVALID_INPUT'}\n`);
    process.exitCode = 1;
  }
}
