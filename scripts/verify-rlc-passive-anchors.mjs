#!/usr/bin/env node
/** Join archived R1/C1/L1 anchors to archived label observations; no SVG parsing or execution. */
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readBounded, readUniqueJson } from './bounded-read.mjs';

const root = new URL('../docs/evidence/rlc-backends/', import.meta.url);
const cases = [
  { kind: 'resistor', id: 'R1', anchors: 'terminal_anchors', nets: ['VIN', 'VOUT'] },
  { kind: 'capacitor', id: 'C1', anchors: 'terminal_anchors', nets: ['VOUT', 'GND'] },
  { kind: 'inductor', id: 'L1', anchors: 'lead_anchor_endpoints', nets: ['VOUT', 'GND'] },
];
const backends = ['circuitikz', 'schemdraw'];
// The legacy CircuiTikZ receipt omits the parent x/y. These are the
// net-label text origins in this exact dvisvgm artifact, not a library default.
const circuitikzText = Object.freeze({
  artifactSha256: 'a831818a2acc6d3416cb07500fafb0f9117c0835d7884acef056f4d298a21a1c',
  x: -20.604526,
  y: -45.709601,
  baselineBelowLead: 3.404,
  roundingTolerance: 0.002,
});
const close = (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 1e-9;
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
function fail(reason) {
  throw Object.assign(new Error(reason), { code: 'RLC_PASSIVE_BINDING_INVALID' });
}
function point(value) {
  if (
    !Array.isArray(value) ||
    value.length !== 2 ||
    !value.every(
      (coordinate) =>
        typeof coordinate === 'string' &&
        /^-?\d+(?:\.\d+)?$/u.test(coordinate) &&
        Number.isFinite(Number(coordinate)),
    )
  )
    fail('invalid-anchor');
  return value.map(Number);
}

export function checkPassiveAnchors({ backend, artifactSha256, geometry, labels }) {
  if (!backends.includes(backend) || !/^[0-9a-f]{64}$/u.test(artifactSha256 ?? ''))
    fail('invalid-artifact');
  if (
    labels?.artifact_sha256 !== artifactSha256 ||
    labels.schema_version !== 'schematic-label-observations/1.0' ||
    !Array.isArray(labels.terminals)
  )
    fail('label-receipt-mismatch');
  if (backend === 'circuitikz' && artifactSha256 !== circuitikzText.artifactSha256)
    fail('unknown-text-origin');
  const axes = [];
  const symbols = cases.map(({ kind, id, anchors, nets }) => {
    const record = geometry?.[kind];
    const shape = record?.[backend];
    if (
      record?.schema !== `rlc-${kind}-geometry/1.0` ||
      record.scope !== 'archived-SVG-user-units-no-standards-verdict' ||
      record.symbol !== id ||
      shape?.artifact_sha256 !== artifactSha256
    )
      fail('geometry-receipt-mismatch');
    if (!Array.isArray(shape[anchors]) || shape[anchors].length !== 2) fail('invalid-anchor');
    const [[left, ly], [right, ry]] = shape[anchors].map(point);
    if (left >= right || !close(ly, ry)) fail('invalid-anchor-order');
    if (axes.some((y) => close(y, ly))) fail('duplicate-geometry-row');
    axes.push(ly);
    const found = labels.terminals.filter((terminal) => terminal?.component_id === id);
    if (found.length !== 2) fail('unexpected-terminal-count');
    const pins = nets.map((net, i) => {
      const match = found.filter((terminal) => terminal.terminal_id === String(i + 1));
      if (match.length !== 1 || match[0].net_label !== net) fail('terminal-label-mismatch');
      return match[0];
    });
    if (backend === 'schemdraw') {
      if (
        !Array.isArray(labels.dots) ||
        !pins.every(
          ({ dot_x, dot_y }, i) =>
            close(dot_x, i === 0 ? left : right) &&
            close(dot_y, i === 0 ? ly : ry) &&
            labels.dots.filter((dot) => close(dot?.x, dot_x) && close(dot?.y, dot_y)).length === 1,
        )
      )
        fail('dot-anchor-mismatch');
      if (
        !pins.every(
          ({ label_x, label_y, dot_x, dot_y }, i) =>
            Number.isFinite(label_x) &&
            (i === 0 ? label_x < dot_x : label_x > dot_x) &&
            close(label_y, dot_y - 14),
        )
      )
        fail('label-placement-mismatch');
    } else {
      // Compare lead anchors to translated *text* anchors in the same SVG
      // coordinate space. This neither measures the text bounds nor traces wires.
      const [a, b] = pins;
      const { x, y, baselineBelowLead, roundingTolerance } = circuitikzText;
      if (
        !Number.isFinite(a.net_x) ||
        !Number.isFinite(b.net_x) ||
        !(x + a.net_x < left && right < x + b.net_x) ||
        !close(a.net_y, b.net_y)
      )
        fail('label-slot-mismatch');
      if (
        !Array.isArray(labels.net) ||
        !pins.every(
          ({ net_label, net_x, net_y }) =>
            labels.net.filter(
              (entry) =>
                entry?.text === net_label && close(entry.tx, net_x) && close(entry.ty, net_y),
            ).length === 1,
        )
      )
        fail('unbound-text-row');
      if (Math.abs(y + a.net_y - ly - baselineBelowLead) > roundingTolerance)
        fail('label-axis-offset-mismatch');
    }
    return { designator: id, left_net: pins[0].net_label, right_net: pins[1].net_label };
  });

  return {
    backend,
    artifact_sha256: artifactSha256,
    symbols,
    anchor_check:
      backend === 'schemdraw' ? 'observed-dot-centres' : 'fixed-row-offset-and-label-side',
  };
}

export function verifyArchive() {
  const metadata = (name) => readUniqueJson(new URL(name, root), 64 * 1024, 'RLC observations');
  const geometry = Object.fromEntries(
    cases.map(({ kind }) => [kind, metadata(`${kind}-geometry.json`)]),
  );
  return {
    schema_version: 'rlc-passive-anchor-binding/1.0',
    scope: 'archived-supplied-passive-anchors-and-labels-only',
    runtime_release: false,
    artifacts: backends.map((backend) => {
      const artifact = `${backend}.diagram.svg`;
      const bytes = readBounded(new URL(artifact, root), 4 * 1024 * 1024, 'archived SVG');
      return {
        artifact,
        artifact_bytes: bytes.length,
        ...checkPassiveAnchors({
          backend,
          geometry,
          artifactSha256: digest(bytes),
          labels: metadata(`${backend}.readback.json`),
        }),
      };
    }),
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.length !== 2) fail('usage');
    process.stdout.write(`${JSON.stringify(verifyArchive(), null, 2)}\n`);
  } catch {
    process.stderr.write('RLC_PASSIVE_BINDING_INVALID\n');
    process.exitCode = 1;
  }
}
