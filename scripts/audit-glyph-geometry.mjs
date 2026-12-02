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

const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../tests/fixtures/${name}`, import.meta.url), 'utf8'));
const round = (value, digits = 4) => Number(value.toFixed(digits));

export function measureGeometry() {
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

  const rlc = renderSchematic(fixture('rlc-series-parallel.ir.json'), {
    backend: 'svg',
    preset: 'default',
  }).svg;
  const resistor = /<rect x="290" y="([\d.]+)" width="(\d+)" height="(\d+)"/u.exec(rlc);
  record(
    'passive.resistor.rect',
    resistor ? Number(resistor[2]) / Number(resistor[3]) : null,
    5,
    '矩形体宽高比（记录为 120×24）',
  );

  const capacitor = /<g data-component="C1"[\s\S]*?<\/g>/u.exec(rlc)?.[0] ?? '';
  const capacitorPlates = [...capacitor.matchAll(/<line x1="(\d+)" y1="[\d.]+" x2="(\d+)" /gu)]
    .filter(([, x1, x2]) => x1 === x2)
    .map(([, x]) => Number(x));
  const plateGap =
    capacitorPlates.length === 2 ? Math.abs(capacitorPlates[1] - capacitorPlates[0]) : null;
  record('passive.capacitor.plates', plateGap, 16, '两极板间距（记录为 16）');

  const inductor = /<path d="M290 [\d.]+ a(\d+) \1 0 0 1 30 0/u.exec(rlc);
  record(
    'passive.inductor.semicircles',
    inductor ? Number(inductor[1]) : null,
    15,
    '半圆半径；记录口径为单弧跨 30、弧高 15',
  );

  const source = /<g data-component="V1"[^>]*>([\s\S]*?)<\/g>/u.exec(rlc)?.[1] ?? '';
  // Use only a stroke painted after the circle so the body fill cannot mask it.
  const sourceAxis =
    /<circle cx="(\d+)" cy="(\d+)" r="(\d+)"[^>]*\/><line x1="(\d+)" y1="\2" x2="(\d+)" y2="\2"/u.exec(
      source,
    );
  const diameter = sourceAxis
    ? Math.min(Number(sourceAxis[1]) + Number(sourceAxis[3]), Number(sourceAxis[5])) -
      Math.max(Number(sourceAxis[1]) - Number(sourceAxis[3]), Number(sourceAxis[4]))
    : null;
  record('power.dc-voltage-source.circle', diameter, 64, '与端子共轴、实际画在圆内的线段长度');

  const opamp = renderSchematic(fixture('opamp-inverting.ir.json'), {
    backend: 'svg',
    preset: 'default',
  }).svg;
  const triangle = /<path d="M290 ([\d.]+) V([\d.]+) L([\d.]+) [\d.]+ Z"/u.exec(opamp);
  const ratio = triangle
    ? (Number(triangle[3]) - 290) / (Number(triangle[2]) - Number(triangle[1]))
    : null;
  record('analog.opamp.triangle', ratio, round(Math.sqrt(3) / 2), '等边三角深度/底 = √3/2');

  // Supply stubs must meet the equilateral outline after the depth changed.
  const supplySvg = renderSchematic(fixture('opamp-inverting.ir.json'), {
    backend: 'svg',
    preset: 'default',
    powerPresentation: {
      diagram_context: 'engineering_schematic',
      user_settings: { supply_pins: 'show', supply_rails: 'show' },
    },
  }).svg;
  const supplyTriangle = /<path d="M290 ([\d.]+) V([\d.]+) L([\d.]+) ([\d.]+) Z"/u.exec(supplySvg);
  const supplyStub =
    /data-pin="V_PLUS"[\s\S]*?<line x1="330" y1="[\d.]+" x2="330" y2="([\d.]+)"/u.exec(supplySvg);
  const supplyGap =
    supplyTriangle && supplyStub
      ? Math.abs(
          Number(supplyTriangle[4]) -
            Number(supplyStub[1]) -
            ((Number(supplyTriangle[2]) - Number(supplyTriangle[1])) / 2) *
              (1 - 40 / (Number(supplyTriangle[3]) - 290)),
        )
      : null;
  record(
    'analog.opamp.supply-stub',
    supplyGap === null ? null : round(supplyGap, 3),
    0,
    '供电引线与轮廓间隙',
    // The outline coordinate is rounded to 0.01 when drawn, so allow that rounding here.
    0.02,
  );

  const groundStart = rlc.indexOf('data-reference-ground=');
  const ground =
    groundStart < 0 ? null : [null, rlc.slice(groundStart, rlc.indexOf('</g>', groundStart))];
  record(
    'power.reference-ground.lines',
    ground ? (ground[1].match(/<line\b/gu) ?? []).length : null,
    4,
    '接地符号线段数（stem + 三条横线）',
  );

  const gate = renderSchematic(fixture('mixed-gates.ir.json'), {
    backend: 'svg',
    preset: 'default',
  }).svg;
  const rectangularGate = renderSchematic(fixture('mixed-gates.ir.json'), {
    backend: 'svg',
    preset: 'custom',
    category_overrides: {
      logic_basic: { system: 'IEC', standard: 'IEC 60617:2026 DB', style: 'rectangular' },
    },
  }).svg;
  const body = /<path d="M290 ([\d.]+) H354 A36 36 0 0 1 354 ([\d.]+) H290 Z"/u.exec(gate);
  record(
    'logic.and.distinctive',
    body ? Math.abs(Number(body[2]) - Number(body[1])) : null,
    72,
    '特征形与门体高（记录为 72）',
  );
  const rectBody = /<rect x="290" y="([\d.]+)" width="120" height="(\d+)"/u.exec(rectangularGate);
  record(
    'logic.and.rectangular',
    rectBody ? Number(rectBody[2]) : null,
    72,
    '矩形门体高（Custom IEC 矩形预设）',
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
  const closed = renderSchematic(switchIr, { backend: 'svg', preset: 'default' }).svg;
  const bladePattern = /<line x1="294" y1="([\d.]+)" x2="406" y2="([\d.]+)"/u;
  const blade = bladePattern.exec(closed);
  const open = renderSchematic(
    { ...switchIr, components: [{ ...switchIr.components[0], state: 'open' }] },
    { backend: 'svg', preset: 'default' },
  ).svg;
  const openBlade = bladePattern.exec(open);
  record(
    'switch.spst.blade',
    blade ? Math.abs(Number(blade[1]) - Number(blade[2])) : null,
    0,
    '闭合刀片两端的垂直差（应为水平直线）',
  );
  record(
    'switch.spst.open-blade',
    openBlade ? Number(openBlade[1]) - Number(openBlade[2]) : null,
    25,
    '开态刀片末端相对枢轴的抬升量（实现值，不是标准间隙）',
  );
  record(
    'switch.spst.terminals',
    (closed.match(/<circle cx="(?:290|410)" cy="[\d.]+" r="4"/gu) ?? []).length,
    2,
    '两个内侧触点圆环计数（半径 4）',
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
