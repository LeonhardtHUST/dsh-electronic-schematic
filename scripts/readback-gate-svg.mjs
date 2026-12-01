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

const MAX_BYTES = 4 * 1024 * 1024;
const BACKENDS = new Set(['circuitikz', 'schemdraw']);
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const fail = (code, message = code) => {
  throw Object.assign(new Error(message), { code });
};
const attr = (attrs, name) => {
  const found = new RegExp(`(?:^|\\s)${name}=(?:'([^']*)'|"([^"]*)")`, 'u').exec(attrs);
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
  const tokens = [...d.matchAll(/([A-Za-z])|(-?\d*\.?\d+)/gu)];
  let command = null;
  while (index < tokens.length) {
    const letter = tokens[index][1];
    if (letter) {
      command = letter.toUpperCase();
      index += 1;
      if (command === 'Z') {
        current = [...start];
        points.push(current);
        continue;
      }
    }
    if (command === null) return { points, closed: false };
    const arity = ARITY[command];
    const values = [];
    for (let i = 0; i < arity; i += 1) {
      const token = tokens[index + i];
      if (!token || token[2] === undefined) return { points, closed: false };
      values.push(Number(token[2]));
    }
    index += arity;
    const relative = letter !== undefined && letter === letter.toLowerCase();
    const base = relative ? current : [0, 0];
    const at = (i) => [base[0] + values[i], base[1] + values[i + 1]];
    if (command === 'M' || command === 'L' || command === 'T') {
      current = at(0);
      if (command === 'M') start = [...current];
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
  return { points, closed: /[Zz]/u.test(d) };
}

function boxOf(points) {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** Positioned labels, pin dots and closed bodies of one SVG document. */
export function measure(svg) {
  // Font programs and CSS blocks carry no drawing geometry and would masquerade as text.
  const drawing = svg
    .replace(/<defs>[\s\S]*?<\/defs>/gu, '')
    .replace(/<style\b[\s\S]*?<\/style>/gu, '')
    .replace(/<\?xml[\s\S]*?\?>/gu, '')
    .replace(/<!--[\s\S]*?-->/gu, '');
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
    const matrix = /transform=(?:'|")matrix\(\s*1\s+0\s+0\s+1\s+(-?[\d.]+)\s+(-?[\d.]+)\s*\)/u.exec(
      attrs,
    );
    const at = {
      dx: top.dx + (matrix ? Number(matrix[1]) : 0),
      dy: top.dy + (matrix ? Number(matrix[2]) : 0),
    };
    if (tag === 'g') {
      stack.push({ ...at, x: top.x, y: top.y });
      continue;
    }
    if (tag === 'text') {
      stack.push({ ...at, x: num(attrs, 'x') + at.dx, y: num(attrs, 'y') + at.dy });
      continue;
    }
    if (tag === 'tspan') {
      const dy = /(?:^|\s)dy=(?:'|")(-?[\d.]+)/u.exec(attrs);
      stack.push({ ...at, x: num(attrs, 'x') + at.dx, y: top.y + (dy ? Number(dy[1]) : 0) });
      continue;
    }
    if (tag === 'rect') {
      const x = num(attrs, 'x') + at.dx;
      const y = num(attrs, 'y') + at.dy;
      const w = num(attrs, 'width');
      const h = num(attrs, 'height');
      if (h > 0 && h <= 0.8 && w > 0.5 && w <= 6) rules.push({ x: x + w / 2, y });
      else if (h >= 8 && w >= 10 && h <= 80 && w <= 200)
        shapes.push({ x, y, w, h, curved: false, filled: false });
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
        shapes.push({ ...box, curved: /[CSQ]/u.test(d), filled });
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

/** Join each pin label to one dot, each dot to the body it touches, and read groups. */
export function readGates(svg) {
  const { labels, rows, dots, shapes } = measure(svg);
  const free = labels.map((line) => ({ ...line, used: false }));
  const bodies = shapes.map((shape) => ({ ...shape, kind: 'unknown', id: null, pins: [] }));
  for (const body of bodies) {
    const above = free.filter(
      (line) =>
        line.y < body.y + 3 &&
        line.y > body.y - 14 &&
        line.x > body.x - 8 &&
        line.x < body.x + body.w,
    );
    const caption = above.find((line) => CAPTION.test(tight(line.text)));
    const passive = above.find((line) => PASSIVE.test(tight(line.text)));
    if (caption) {
      body.kind = 'gate';
      body.id = CAPTION.exec(tight(caption.text))[1];
      caption.used = true;
    } else if (passive) {
      body.kind = 'passive';
      body.id = PASSIVE.exec(tight(passive.text))[1];
      passive.used = true;
    }
  }
  const problems = [];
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
      .filter(({ vertical, gap }) => vertical && gap < 50)
      .sort((a, b) => a.gap - b.gap);
    if (touching.length === 0) continue;
    const { body, side } = touching[0];
    const nearby = free
      .filter((line) => !line.used && Math.abs(line.y - dot.y) <= 4.2)
      .map((line) => ({
        line,
        side: line.x < dot.x ? 'left' : 'right',
        dx: Math.abs(line.x - dot.x),
      }))
      .filter((entry) => entry.side === side && PIN.test(tight(entry.line.text)))
      .sort((a, b) => a.dx - b.dx)[0];
    if (nearby) {
      nearby.line.used = true;
      const [, pin, net] = PIN.exec(tight(nearby.line.text));
      body.pins.push({ pin, net, side });
      continue;
    }
    const plain = free
      .filter((line) => !line.used && Math.abs(line.y - dot.y) <= 4.2)
      .map((line) => ({
        line,
        side: line.x < dot.x ? 'left' : 'right',
        dx: Math.abs(line.x - dot.x),
      }))
      .filter((entry) => entry.side === side && /^\S+$/u.test(tight(entry.line.text)))
      .sort((a, b) => a.dx - b.dx)[0];
    if (!plain || body.kind !== 'passive') {
      problems.push(`unlabelled-pin:${body.id ?? '?'}:${body.kind}`);
      continue;
    }
    plain.line.used = true;
    // Left/right position is the only numbering evidence a passive drawing offers here.
    body.pins.push({ pin: side === 'left' ? '1' : '2', net: tight(plain.line.text), side });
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
  // The reference-ground claim is printed as one sentence; read it from the whole row.
  const note = rows.map((row) => tight(row.text)).find((text) => GROUND_NOTE.test(text));
  if (!note) problems.push('no-reference-ground-note');
  const groundNet = note ? GROUND_NOTE.exec(note)[1] : null;
  const groups = new Map();
  for (const body of bodies) {
    if (body.id === null) continue;
    for (const pin of body.pins) {
      if (!groups.has(pin.net)) groups.set(pin.net, []);
      groups.get(pin.net).push([body.id, pin.pin]);
    }
  }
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
          line.x > body.x - 1 &&
          line.x < body.x + body.w &&
          line.y > body.y - 6 &&
          line.y < body.y + body.h + 2,
      );
      return { mark: tight(line.text), inside: inside.map((body) => body.id).filter(Boolean) };
    });
  return {
    bodies: bodies.map(({ id, kind, curved, x, y, w, h, pins }) => ({
      id,
      kind,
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
