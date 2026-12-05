import {
  resolvePreset,
  resolvePower,
  crossingGlyph,
  validateIRLifecycle,
  topologyFingerprint,
} from '../core/index.js';
import { requireRecord, has } from '../core/data.js';
import { canonicalLogicType, LOGIC_GATE_TYPES } from '../core/logic-styles.js';
import { text, xml, tex, py } from './escape.js';
import { assertRenderVerification } from './verification.js';
import { prepareQuadNand, quadNandSvgRows } from './quad-nand.js';
import { prepareLm393, lm393SvgRows } from './lm393.js';
import { prepareAds8681w, ads8681wSvgRows, ads8681wVisibleDomains } from './ads8681w.js';
import {
  prepareLogicGate,
  logicInstanceOverrides,
  logicGateSvg,
  logicGateTex,
  logicGatePython,
  logicPythonText,
} from './logic-gate.js';
import { planPullupOmissions } from './pullup-presentation.js';
import { auditRecordIds } from './audit-records.js';

const SUPPORTED = new Map([
  ['passive.resistor', 'R'],
  ['passive.capacitor', 'C'],
  ['passive.inductor', 'L'],
  ['energy.dc_voltage_source', 'V'],
  ['energy.dc_current_source', 'I'],
]);
// Exact type/class pairs observed in image-derived IR. These are presentation
// aliases only, not proof of a device model or canonical IR classification.
const PREVIEW_CLASS_ALIASES = new Map([
  ['passive.resistor', 'resistor'],
  ['passive.inductor', 'inductor'],
  ['passive.capacitor', 'non_polarized_capacitor'],
  ['energy.dc_voltage_source', 'ideal_dc_voltage_source'],
]);
const WARNING =
  'Limited candidate symbols only; glyph-level standards audit required. No IEEE/IEC/GB/T certification is claimed.';
const COLORS = { line: '#253447', muted: '#526174', accent: '#b45309' };
const IEC_LOCAL_REFERENCE = 'IEC 60617:2025-06-03 snapshot';
// Original drawings compared with the built-in candidate only. This is not an
// approval list, and must never be used to describe a mechanical library glyph.
const SVG_REFERENCES = new Map([
  ['V', { symbol_identifier: 'S00206', gbt: 'GB/T 4728.2-2018' }],
  ['R', { symbol_identifier: 'S00555', gbt: 'GB/T 4728.4-2018' }],
  ['C', { symbol_identifier: 'S00567', gbt: 'GB/T 4728.4-2018' }],
  ['L', { symbol_identifier: 'S00583', gbt: 'GB/T 4728.4-2018' }],
]);

const RECTANGULAR_GATE_REFERENCES = new Map([
  ['logic_basic.and', { symbol_identifier: 'S01567', gbt: 'GB/T 4728.12-2022' }],
  ['logic_basic.or', { symbol_identifier: 'S01566', gbt: 'GB/T 4728.12-2022' }],
]);

function renderedSymbolOrigin(row, backend) {
  if (backend !== 'svg') return row.origin;
  const reference =
    row.kind === 'logic-gate' && row.logic_shape === 'rectangular'
      ? RECTANGULAR_GATE_REFERENCES.get(row.component.type)
      : SVG_REFERENCES.get(row.kind);
  if (!reference) return row.origin;
  const { system, standard: selected_standard } = row.origin;
  const standard =
    system === 'GB/T' ? reference.gbt : system === 'IEC' ? IEC_LOCAL_REFERENCE : null;
  if (!standard) return row.origin;
  return {
    ...row.origin,
    ...(standard !== selected_standard ? { selected_standard } : {}),
    standard,
    symbol_identifier: reference.symbol_identifier,
  };
}
function unsupported(message) {
  const error = new Error(message);
  error.code = 'RENDER_UNSUPPORTED';
  return error;
}
function line(x1, y1, x2, y2, extra = '') {
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" ${extra}/>`;
}
function label(x, y, value, extra = '') {
  return `<text x="${x}" y="${y}" ${extra}>${xml(value)}</text>`;
}
function symbolSvg(kind, system, y, switchState) {
  const x1 = 290,
    x2 = 410;
  const leads = line(200, y, x1, y) + line(x2, y, 500, y);
  if (kind === 'switch') {
    const bladeY = switchState === 'open' ? y - 25 : y;
    return (
      leads +
      line(294, y, 406, bladeY) +
      `<circle cx="290" cy="${y}" r="4" fill="white"/><circle cx="410" cy="${y}" r="4" fill="white"/>`
    );
  }
  if (kind === 'R') {
    const body =
      system === 'IEEE'
        ? `<path d="M290 ${y} l10 -12 20 24 20 -24 20 24 20 -24 20 24 10 -12"/>`
        : `<rect x="290" y="${y - 12}" width="120" height="24" fill="white"/>`;
    return leads + body;
  }
  if (kind === 'C')
    return (
      line(200, y, 342, y) +
      line(358, y, 500, y) +
      line(342, y - 24, 342, y + 24) +
      line(358, y - 24, 358, y + 24)
    );
  if (kind === 'L')
    // GB/T 4728.4 S00583 shape class is 半圆 (S00585 is 半圆,直线): four r=15 semicircles across 120 units.
    return (
      leads +
      `<path d="M290 ${y} a15 15 0 0 1 30 0 a15 15 0 0 1 30 0 a15 15 0 0 1 30 0 a15 15 0 0 1 30 0"/>`
    );
  if (kind === 'V') {
    const circle = `<circle cx="350" cy="${y}" r="32" fill="white"/>`;
    // S00206 in GB/T 4728.2 and the IEC 60617:2025-06-03 snapshot has an
    // axial diameter. Keep our own polarity annotations off that stroke.
    const axial = system === 'GB/T' || system === 'IEC';
    const polarityY = axial ? y - 14 : y;
    return (
      (axial
        ? circle + line(200, y, 500, y)
        : line(200, y, 318, y) + line(382, y, 500, y) + circle) +
      line(332, polarityY - 7, 332, polarityY + 7) +
      line(325, polarityY, 339, polarityY) +
      line(362, polarityY, 376, polarityY)
    );
  }
  if (kind === 'I')
    return (
      line(200, y, 318, y) +
      line(382, y, 500, y) +
      `<circle cx="350" cy="${y}" r="32" fill="white"/>` +
      // S00205's transverse stroke is not a direction arrow. The generic
      // preview does not claim a current-direction convention.
      line(350, y - 32, 350, y + 32)
    );
  throw new Error(`unsupported SVG symbol ${kind}`);
}
// Logical pins only: this is a generic preview, not a package pinout.
const OPAMP_SIGNAL_PINS = ['IN_PLUS', 'IN_MINUS', 'OUT'];
const OPAMP_POWER_PINS = ['V_PLUS', 'V_MINUS'];

// Independently drawn triangular candidate: base 90 and depth 90*sqrt(3)/2.
// The S01782 reference drawing is not evidence for this outer contour.
const OPAMP_BASE = 90;
const OPAMP_DEPTH = Math.round(((OPAMP_BASE * Math.sqrt(3)) / 2) * 100) / 100;
/** Half-height of the triangle at `x` from the base, so stubs meet the outline exactly. */
const opampEdgeOffset = (x) =>
  Math.round((OPAMP_BASE / 2) * (1 - (x - 290) / OPAMP_DEPTH) * 100) / 100;

function opampSvg(row, y) {
  const top = y - 45;
  const bottom = y + 45;
  const shown = row.power_presentation.display;
  const caption = 'fill="#253447" stroke="none" font-size="13"';
  const pin = (name, net, x1, y1, x2, y2, tx, ty, align) =>
    `<g data-pin="${name}" data-net="${xml(net)}">${line(x1, y1, x2, y2)}<circle cx="${x1}" cy="${y1}" r="4" fill="white"/>${label(tx, ty, net, `${caption} text-anchor="${align}"`)}</g>`;
  let content = `<g data-component="${xml(row.component.id)}" fill="none" stroke="${COLORS.line}" stroke-width="2">`;
  content += `<path d="M290 ${top} V${bottom} L${290 + OPAMP_DEPTH} ${y} Z" fill="white"/>`;
  content += label(304, y - 13, '+', caption) + label(304, y + 23, '−', caption);
  content += pin('IN_PLUS', row.terminals.IN_PLUS, 200, y - 18, 290, y - 18, 190, y - 13, 'end');
  content += pin('IN_MINUS', row.terminals.IN_MINUS, 200, y + 18, 290, y + 18, 190, y + 23, 'end');
  content += pin('OUT', row.terminals.OUT, 500, y, 290 + OPAMP_DEPTH, y, 510, y + 5, 'start');
  if (shown.supply_pins === 'show') {
    content += pin(
      'V_PLUS',
      row.power_terminals.V_PLUS,
      330,
      y - 63,
      330,
      y - opampEdgeOffset(330),
      330,
      y - 73,
      'middle',
    );
    content += pin(
      'V_MINUS',
      row.power_terminals.V_MINUS,
      330,
      y + 63,
      330,
      y + opampEdgeOffset(330),
      330,
      y + 82,
      'middle',
    );
  } else if (shown.hidden_power_annotation === 'show') {
    content += label(
      350,
      y + 64,
      'Supply pins hidden (connections retained in IR)',
      `${caption} text-anchor="middle"`,
    );
  }
  content += label(427, y - 38, row.component.id, `${caption} font-weight="700"`);
  if (row.value) content += label(427, y - 20, row.value, caption);
  return `${content}</g>`;
}

function crossingSvg(cross, index, y, preset, compatibility) {
  const x = 350,
    markY = y + index * 84;
  // The observed geometry decides how many arms leave the junction: a T touch is
  // one conductor ending on another, while an X crossing is two through conductors.
  // This is a fixed-side legend, not a reconstruction of the source wire direction.
  const geometry = cross.geometry ?? 'X';
  const depictArms = geometry === 'T' || geometry === 'X';
  const unresolved = cross.resolution === 'ambiguous';
  const glyph =
    unresolved || !depictArms
      ? null
      : crossingGlyph(preset, cross.resolution === 'connected', {
          geometry,
          historical_override: compatibility === 'standard' ? null : compatibility,
        });
  // Explicit other/collinear observations cannot be represented as X or T.
  let drawing = '';
  if (depictArms) {
    drawing = line(x - 45, markY, x + 45, markY);
    // A disconnected T already fails closed in crossingGlyph.
    drawing +=
      geometry === 'T'
        ? line(x, markY, x, markY + 30)
        : glyph?.glyph === 'jump_bridge'
          ? `<path d="M${x} ${markY - 30} V${markY - 10} Q${x + 20} ${markY} ${x} ${markY + 10} V${markY + 30}"/>`
          : line(x, markY - 30, x, markY + 30);
  }
  if (glyph?.glyph === 'junction_dot')
    drawing += `<circle cx="${x}" cy="${markY}" r="5" fill="${COLORS.line}"/>`;
  if (unresolved)
    drawing +=
      `<circle cx="${x}" cy="${markY}" r="15" fill="white" stroke="${COLORS.accent}" stroke-dasharray="3 3"/>` +
      label(
        x,
        markY + 6,
        '?',
        'text-anchor="middle" fill="#b45309" stroke="none" font-weight="700"',
      );
  const description = depictArms
    ? (glyph?.glyph ?? 'UNRESOLVED')
    : `${unresolved ? 'UNRESOLVED' : 'GEOMETRY NOT DEPICTED'}: ${geometry}`;
  return `<g aria-label="${xml(`${cross.id}: ${cross.resolution}`)}">${drawing}${label(24, markY - 4, `${cross.id}: ${cross.resolution}`, 'stroke="none"')}${label(24, markY + 17, `${cross.wire_a} / ${cross.wire_b}`, 'stroke="none" font-size="12"')}${label(420, markY + 5, description, 'stroke="none" font-size="12"')}</g>`;
}
function omittedPullupSvg(branch, y) {
  const style = 'fill="#253447" font-size="13"';
  return (
    `<g data-omitted-pullup="${xml(branch.resistor_id)}">` +
    label(
      24,
      y - 20,
      'External pull-up hidden (retained in IR)',
      'font-size="13" font-weight="700"',
    ) +
    label(24, y, 'Resistor:', style) +
    label(118, y, branch.resistor_id, style) +
    label(24, y + 18, 'Output net:', style) +
    label(118, y + 18, branch.output_net, style) +
    label(24, y + 36, 'Pull-up rail:', style) +
    label(118, y + 36, branch.rail_net, style) +
    '</g>'
  );
}
function svgDocument(
  ir,
  rows,
  crossings,
  preset,
  compatibility,
  warnings,
  omitted,
  referenceLegend,
) {
  const hasOpamp = rows.some((row) => row.kind === 'opamp');
  const visualRows = rows.flatMap((row) => {
    const branch = omitted.get(row.component.id);
    if (branch) return [(y) => omittedPullupSvg(branch, y)];
    if (row.kind === 'quad-nand') return quadNandSvgRows(row);
    if (row.kind === 'lm393') return lm393SvgRows(row);
    if (row.kind === 'ads8681w') return ads8681wSvgRows(row);
    if (row.kind === 'logic-gate') return [(y) => logicGateSvg(row, y)];
    return [row];
  });
  const rowStart = hasOpamp ? 206 : 166,
    rowHeight = hasOpamp ? 168 : 118,
    crossStart = rowStart + visualRows.length * rowHeight + 45;
  const height = crossStart + crossings.length * 84 + 58;
  const title = `${ir.document_id} — ${preset}`;
  let content =
    label(24, 34, title, 'font-size="19" font-weight="700"') +
    label(
      24,
      61,
      `Status: ${ir.read_status}. Same net labels denote electrical connections.`,
      'font-size="12"',
    ) +
    label(
      24,
      82,
      'Candidate symbols; not standards certification or an image reconstruction.',
      'font-size="12"',
    );
  if (warnings.some((w) => w.includes('UNRESOLVED')))
    content += label(
      24,
      108,
      'UNRESOLVED CONNECTIVITY — provisional view; do not use as a netlist.',
      'fill="#b45309" font-size="12" font-weight="700"',
    );
  for (const [index, row] of visualRows.entries()) {
    const y = rowStart + index * rowHeight;
    if (typeof row === 'function') {
      content += row(y);
      continue;
    }
    if (row.kind === 'opamp') {
      content += opampSvg(row, y);
      continue;
    }
    if (row.kind === 'terminal-observation') {
      const net = row.terminals['1'];
      content += `<g data-component="${xml(row.component.id)}" data-terminal-observation="1" data-net-1="${xml(net)}" fill="none" stroke="${COLORS.line}" stroke-width="2">`;
      content += line(200, y, 342, y) + `<circle cx="350" cy="${y}" r="8" fill="white"/>`;
      content += label(190, y + 5, net, 'text-anchor="end" fill="#253447" stroke="none"');
      content += label(
        350,
        y - 26,
        row.component.id,
        'text-anchor="middle" stroke="none" fill="#253447"',
      );
      content += label(
        350,
        y + 28,
        'Terminal candidate — identity unconfirmed',
        'text-anchor="middle" font-size="12" stroke="none" fill="#526174"',
      );
      content += '</g>';
      continue;
    }
    const [leftPin, rightPin] = row.svgPins ?? ['1', '2'];
    const leftNet = row.terminals[leftPin],
      rightNet = row.terminals[rightPin];
    const pinAttributes = row.svgPins ? ' data-pin-1="+" data-pin-2="-"' : '';
    const switchAttribute = row.kind === 'switch' ? ` data-switch-state="${row.switch_state}"` : '';
    content += `<g data-component="${xml(row.component.id)}" data-net-1="${xml(leftNet)}" data-net-2="${xml(rightNet)}"${pinAttributes}${switchAttribute} fill="none" stroke="${COLORS.line}" stroke-width="2">`;
    content += symbolSvg(row.kind, row.origin.system, y, row.switch_state);
    content += `<circle cx="200" cy="${y}" r="4" fill="white"/><circle cx="500" cy="${y}" r="4" fill="white"/>`;
    content += label(
      190,
      y + 5,
      leftNet,
      'text-anchor="end" fill="#253447" stroke="none" font-size="13"',
    );
    content += label(510, y + 5, rightNet, 'fill="#253447" stroke="none" font-size="13"');
    content += label(
      350,
      y - 42,
      row.component.id,
      'text-anchor="middle" fill="#253447" stroke="none" font-weight="700"',
    );
    content += label(
      350,
      y + 53,
      row.kind === 'switch'
        ? `Stated position: ${row.switch_state}${row.value ? ` — ${row.value}` : ''}`
        : row.value,
      'text-anchor="middle" fill="#526174" stroke="none" font-size="12"',
    );
    content += '</g>';
  }
  if (referenceLegend) {
    // A simulator reference does not establish an earth connection.
    content += `<g data-reference-ground="${xml(referenceLegend)}">`;
    content += label(24, height - 32, referenceLegend, 'font-size="12" fill="#526174"');
    content += '</g>';
  }
  if (crossings.length) {
    content += label(
      24,
      crossStart - 40,
      'Source crossing evidence (separate from the net-labelled layout)',
      'font-size="12" font-weight="700"',
    );
    content += `<g fill="none" stroke="${COLORS.line}" stroke-width="2">${crossings.map((c, i) => crossingSvg(c, i, crossStart, preset, compatibility)).join('')}</g>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="${height}" viewBox="0 0 760 ${height}" role="img" aria-labelledby="schematic-title schematic-desc"><title id="schematic-title">${xml(title)}</title><desc id="schematic-desc">${xml(warnings.join(' '))}</desc><rect width="760" height="${height}" fill="white"/><g font-family="sans-serif" fill="${COLORS.line}">${content}</g></svg>`;
}
function texOpamp(row, index, y) {
  // CircuiTikZ names anchors by electrical role, even when the inputs are flipped.
  const name = `oa${index}`;
  const caption = tex(`${row.component.id}${row.value ? `: ${row.value}` : ''}`);
  const lines = [
    `\\draw (2,${y}) node[op amp, noinv input up](${name}) {};`,
    `\\node[right] at (3,${y + 0.55}) {${caption}};`,
  ];
  const lead = (anchor, offset, position, net) =>
    `\\draw (${name}.${anchor}) -- ++(${offset}) node[${position}]{${tex(net)}};`;
  lines.push(
    lead('+', '-0.6,0', 'left', row.terminals.IN_PLUS),
    lead('-', '-0.6,0', 'left', row.terminals.IN_MINUS),
    lead('out', '0.6,0', 'right', row.terminals.OUT),
  );
  const display = row.power_presentation.display;
  if (display.supply_pins === 'show') {
    lines.push(
      lead('up', '0,0.55', 'above', row.power_terminals.V_PLUS),
      lead('down', '0,-0.55', 'below', row.power_terminals.V_MINUS),
    );
  } else if (display.hidden_power_annotation === 'show') {
    lines.push(
      `\\node[below] at (2,${y - 1.35}) {Supply pins hidden (connections retained in IR)};`,
    );
  }
  return lines;
}

function referenceGroundLegend(rows, nets, warnings, omitted) {
  const references = Object.keys(nets).filter((net) => nets[net].spice_ground === true);
  if (references.length > 1) {
    warnings.push('Multiple explicit reference grounds; no SPICE node 0 legend was generated.');
    return null;
  }
  const [net] = references;
  if (net === undefined) return null;
  const visible = rows.some((row) => {
    const { ground_references, supply_pins } = row.power_presentation.display;
    if (ground_references !== 'show' || omitted.has(row.component.id)) return false;
    if (row.kind === 'ads8681w')
      return ads8681wVisibleDomains(row).some(([, pins]) =>
        pins.some((pin) => (row.terminals[pin] ?? row.power_terminals[pin]) === net),
      );
    // A separate package power unit can be drawn even when gate supply pins
    // are hidden. A presentation request alone does not describe visibility.
    const supplyVisible = row.supply_pins_rendered ?? supply_pins === 'show';
    return (
      Object.values(row.terminals).includes(net) ||
      (supplyVisible &&
        Object.values(row.power_unit_connections ?? row.power_terminals ?? {}).includes(net))
    );
  });
  if (!visible) return null;
  // Validate the complete legend before SVG can shorten it. Its text names
  // an electrical net, unlike the deliberately clipped warning summary.
  try {
    return text(`Reference ground (SPICE node 0): ${net}`);
  } catch (error) {
    throw unsupported(`SPICE node 0 legend: ${error.message}`);
  }
}

function texSource(rows, referenceLegend) {
  const pitch = rows.some(({ kind }) => kind === 'opamp') ? 4 : 2.4;
  const lines = [
    '% Candidate schematic only; not standards certification.',
    '% Repeated net labels represent the same electrical net. No source execution occurs in this plugin.',
    '\\documentclass[tikz,border=8pt]{standalone}',
    '\\usepackage{circuitikz}',
    '\\begin{document}',
    '\\begin{circuitikz}',
  ];
  for (const [index, row] of rows.entries()) {
    const y = -index * pitch;
    if (row.kind === 'opamp') {
      lines.push(...texOpamp(row, index, y));
      continue;
    }
    if (row.kind === 'logic-gate') {
      lines.push(...logicGateTex(row, index, y));
      continue;
    }
    const style = row.origin.system === 'IEEE' ? 'american resistors' : 'european resistors';
    const primitive = { R: 'R', C: 'C', L: 'L', V: 'V', I: 'I' }[row.kind];
    const caption = tex(`${row.component.id}${row.value ? `: ${row.value}` : ''}`);
    lines.push(
      `\\draw[${style}] (0,${y}) node[left]{${tex(row.terminals['1'])}} to[${primitive},l={${caption}},*-*] (4,${y}) node[right]{${tex(row.terminals['2'])}};`,
    );
    // A CircuiTikZ bipole expands its own path; the historical inline `pos`
    // nodes both landed on its right. Anchor annotations to the row instead.
    if (row.kind === 'V')
      lines.push(
        `\\node[below,font=\\small] at (1,${y}) {$+$};`,
        `\\node[below,font=\\small] at (3,${y}) {$-$};`,
      );
  }
  if (referenceLegend)
    lines.push(`\\node[anchor=west] at (0,${-rows.length * pitch}) {${tex(referenceLegend)}};`);
  lines.push('\\end{circuitikz}', '\\end{document}');
  return `${lines.join('\n')}\n`;
}
function pythonOpamp(row, index, y, quote) {
  // Schemdraw 0.23: in2 is non-inverting, in1 is inverting; vd/vs are supply anchors.
  const opamp = `opamp_${index}`;
  const caption = quote(`${row.component.id}${row.value ? `: ${row.value}` : ''}`);
  const lines = [
    `    ${opamp} = elm.Opamp(sign=True, leads=True).at((0, ${y})).right().label(${caption})`,
    `    drawing += ${opamp}`,
    `    drawing += elm.Dot().at(${opamp}.in2).label(${quote(row.terminals.IN_PLUS)}, loc='left')`,
    `    drawing += elm.Dot().at(${opamp}.in1).label(${quote(row.terminals.IN_MINUS)}, loc='left')`,
    `    drawing += elm.Dot().at(${opamp}.out).label(${quote(row.terminals.OUT)}, loc='right')`,
  ];
  if (row.power_presentation.display.supply_pins === 'show') {
    for (const [pin, anchor, direction, loc, variable] of [
      ['V_PLUS', 'vd', 'up', 'top', `supply_plus_${index}`],
      ['V_MINUS', 'vs', 'down', 'bottom', `supply_minus_${index}`],
    ]) {
      lines.push(
        `    ${variable} = elm.Line().at(${opamp}.${anchor}).${direction}().length(0.55)`,
        `    drawing += ${variable}`,
        `    drawing += elm.Dot().at(${variable}.end).label(${quote(row.power_terminals[pin])}, loc='${loc}')`,
      );
    }
  } else if (row.power_presentation.display.hidden_power_annotation === 'show') {
    lines.push(
      `    drawing += elm.Label().at((1.5, ${y - 1.4})).label('Supply pins hidden (connections retained in IR)')`,
    );
  }
  return lines;
}

function pythonSource(rows, referenceLegend) {
  const pitch = rows.some(({ kind }) => kind === 'opamp') ? 4 : 2.4;
  const hasLogic = rows.some(({ kind }) => kind === 'logic-gate');
  const quote = hasLogic ? logicPythonText : py;
  const lines = [
    '# Candidate schematic only; not standards certification.',
    '# Repeated net labels represent the same electrical net.',
    '# Generated source only. The plugin never runs Python or a renderer.',
    '# Execution requires an independent authorized runner; the plugin itself never runs this file.',
    'import schemdraw',
    'import schemdraw.elements as elm',
    ...(hasLogic
      ? [
          'import schemdraw.logic as logic',
          'from schemdraw.backends import svg as svg_backend',
          '',
          "svg_backend.config.text = 'text'",
        ]
      : []),
    '',
    "with schemdraw.Drawing(canvas='svg', file='diagram.svg', show=False, margin=1) as drawing:",
  ];
  for (const [index, row] of rows.entries()) {
    const y = -index * pitch;
    if (row.kind === 'opamp') {
      lines.push(...pythonOpamp(row, index, y, quote));
      continue;
    }
    if (row.kind === 'logic-gate') {
      lines.push(...logicGatePython(row, index, y));
      continue;
    }
    const primitive = {
      R: row.origin.system === 'IEEE' ? 'ResistorIEEE' : 'ResistorIEC',
      C: 'Capacitor',
      L: 'Inductor',
      V: 'SourceV',
      I: 'SourceI',
    }[row.kind];
    lines.push(
      `    drawing += elm.Dot().at((0, ${y})).label(${quote(row.terminals['1'])}, loc='left')`,
    );
    // Schemdraw draws SourceV with + at the far end; reverse it so the
    // positive terminal is terminal 1 (left), matching the IR/SPICE order.
    const polarity = row.kind === 'V' ? '.reverse()' : '';
    lines.push(
      `    drawing += elm.${primitive}().at((0, ${y})).right().length(4)${polarity}.label(${quote(`${row.component.id}${row.value ? `: ${row.value}` : ''}`)})`,
    );
    lines.push(`    drawing += elm.Dot().label(${quote(row.terminals['2'])}, loc='right')`);
  }
  if (referenceLegend)
    lines.push(
      `    drawing += elm.Label().at((0, ${-rows.length * pitch})).label(${quote(referenceLegend)}, loc='right')`,
    );
  return `${lines.join('\n')}\n`;
}
export function renderSchematic(ir, options = {}) {
  requireRecord(options, 'render options');
  const irRequest =
    ir.render_request && typeof ir.render_request === 'object' && !Array.isArray(ir.render_request)
      ? ir.render_request
      : {};
  const {
    preset = irRequest.preset ?? 'default',
    backend: requested = irRequest.backend ?? 'svg',
    powerPresentation = {},
    component_overrides = {},
    category_overrides = {},
    symbol_instance_overrides,
  } = options;
  const backend = requested === 'auto' ? 'svg' : requested;
  if (!['svg', 'circuitikz', 'schemdraw'].includes(backend))
    throw unsupported(`unsupported render backend: ${backend}`);
  const analysis = validateIRLifecycle(ir);
  if (!ir.components.length) throw new Error('unsupported empty circuit');
  if (ir.components.length > 100 || analysis.crossings.length > 100)
    throw unsupported('unsupported render size: maximum 100 components and crossings');
  const profile = assertRenderVerification(ir, preset);
  const instanceStyles =
    symbol_instance_overrides === undefined
      ? null
      : logicInstanceOverrides(ir.components, symbol_instance_overrides);
  const compatibility = ir.render_request?.crossing_compatibility ?? 'standard';
  // Enforce strict/legacy policy even when this particular layout has no crossing.
  if (compatibility !== 'standard')
    crossingGlyph(preset, true, { historical_override: compatibility });
  const uncertain =
    analysis.topology.ambiguous_crossings.length ||
    ir.uncertainties?.length ||
    ir.components.some((c) => c.pins_unobserved?.length);
  if (uncertain && backend !== 'svg')
    throw unsupported('unresolved crossings or uncertainties block render source export');
  requireRecord(powerPresentation, 'power presentation');
  const warnings = [
    WARNING,
    'Net-labelled component-row layout preserves semantic terminal assignments; source image geometry is not reconstructed.',
  ];
  // Category overrides can apply to other components in a mixed drawing.
  // A type override, in contrast, explicitly requests a variant for this row.
  const rejectGenericTypeOverride = (component) => {
    if (has(component_overrides, component.type))
      throw unsupported(`${component.id}: generic symbol does not support a type override`);
  };
  const rows = ir.components.map((component) => {
    const packagePreview =
      backend !== 'svg'
        ? null
        : component.type === 'logic_basic.nand' && component.value === 'SN74HC00N'
          ? prepareQuadNand
          : component.type === 'analog.comparator' && component.value === 'LM393P'
            ? prepareLm393
            : component.type === 'mixed_signal.adc' && component.value === 'ADS8681W'
              ? prepareAds8681w
              : null;
    if (packagePreview) {
      rejectGenericTypeOverride(component);
      return {
        ...packagePreview(component, ir, powerPresentation),
        origin: {
          element: component.type,
          system: null,
          standard: null,
          style: 'generic-unregistered',
          audit: 'not-registered',
          compliance: profile.compliance,
          claim_strict_compliance: false,
          requires_standards_audit: true,
        },
      };
    }
    const logicAlias = canonicalLogicType(component.type);
    if (LOGIC_GATE_TYPES.includes(logicAlias)) {
      if (
        backend !== 'svg' &&
        !['verified', 'author-confirmed', 'born-digital'].includes(ir.read_status)
      )
        throw unsupported(
          'conceptual logic source export requires confirmed or born-digital connectivity',
        );
      const instanceStyle = instanceStyles?.get(component.id);
      const origin = resolvePreset(preset, {
        element: logicAlias,
        component_overrides: instanceStyle
          ? { ...component_overrides, [logicAlias]: instanceStyle }
          : component_overrides,
        category_overrides,
      });
      // The Reader may emit the short logic.* alias; normalize only the
      // preview row so the IR and report retain the observed type.
      return {
        ...prepareLogicGate(
          logicAlias === component.type ? component : { ...component, type: logicAlias },
          ir,
          origin,
          powerPresentation,
        ),
        ...(instanceStyle ? { symbol_override_scope: 'instance' } : {}),
      };
    }
    const opamp = component.type === 'analog.opamp';
    const switchPreview = backend === 'svg' && component.type === 'switch_control.spst';
    const terminalPreview =
      backend === 'svg' &&
      ['draft', 'provisional'].includes(ir.read_status) &&
      component.type === 'connector.terminal';
    if (
      terminalPreview &&
      (component.pins_unobserved?.length ||
        component.required_supply_pins?.length ||
        component.power_terminals !== undefined ||
        component.power_unit_connections !== undefined ||
        component.package_id !== undefined ||
        component.spice_value !== undefined ||
        component.model !== undefined)
    )
      throw unsupported(
        `${component.id}: terminal preview requires one observed pin without package power or a device model`,
      );
    if (
      switchPreview &&
      (!['open', 'closed'].includes(component.state) ||
        (component.device_class !== undefined && component.device_class !== 'switch') ||
        component.pins_unobserved?.length ||
        component.required_supply_pins?.length ||
        component.power_terminals !== undefined ||
        component.power_unit_connections !== undefined ||
        component.package_id !== undefined ||
        component.spice_value !== undefined ||
        component.model !== undefined)
    ) {
      throw unsupported(
        `${component.id}: switch preview requires an explicit open/closed state and two observed terminals without package power or a device model`,
      );
    }
    if (!opamp && !switchPreview && !terminalPreview && !SUPPORTED.has(component.type))
      throw unsupported(
        `unsupported render component/model: ${component.id} type=${component.type}`,
      );
    const hasConnectedPins = (table, pins) =>
      table &&
      Object.keys(table).length === pins.length &&
      pins.every((pin) => has(table, pin) && typeof table[pin] === 'string' && table[pin].trim());
    // Reader may transcribe literal polarity keys. Change only where they are
    // drawn, not the terminal IDs in the report, IR, or any export contract.
    const polarityPins = ['+', '-'];
    const svgPins =
      backend === 'svg' &&
      component.type === 'energy.dc_voltage_source' &&
      hasConnectedPins(component.terminals, polarityPins)
        ? polarityPins
        : null;
    const signalPins =
      svgPins ?? (opamp ? OPAMP_SIGNAL_PINS : terminalPreview ? ['1'] : ['1', '2']);
    if (!hasConnectedPins(component.terminals, signalPins))
      throw unsupported(
        `${component.id}: renderer requires exactly connected terminals ${signalPins.join(', ')}`,
      );
    if (opamp && !hasConnectedPins(component.power_terminals, OPAMP_POWER_PINS))
      throw unsupported(
        `${component.id}: renderer requires exactly connected supply terminals V_PLUS, V_MINUS`,
      );
    if (
      (!opamp && Object.keys(component.power_terminals ?? {}).length) ||
      Object.keys(component.power_unit_connections ?? {}).length ||
      Object.keys(component.model ?? {}).length
    )
      throw unsupported(`${component.id}: unsupported renderer power terminals or model`);
    const requiredSupplyPins = component.required_supply_pins ?? [];
    if (
      opamp &&
      ((component.device_class !== undefined &&
        component.device_class !== 'independently_powered_ic') ||
        !Array.isArray(requiredSupplyPins) ||
        requiredSupplyPins.some((pin) => !OPAMP_POWER_PINS.includes(pin)))
    )
      throw unsupported(`${component.id}: unsupported op amp supply configuration`);
    text(component.id);
    for (const net of Object.values(component.terminals)) text(net);
    if (opamp) for (const net of Object.values(component.power_terminals)) text(net);
    const generic =
      opamp || switchPreview || terminalPreview || component.type === 'energy.dc_current_source';
    if (generic) rejectGenericTypeOverride(component);
    const origin = generic
      ? {
          element: component.type,
          system: null,
          standard: null,
          style: 'generic-unregistered',
          audit: 'not-registered',
          compliance: profile.compliance,
          claim_strict_compliance: false,
          requires_standards_audit: true,
        }
      : resolvePreset(preset, {
          element: component.type,
          component_overrides,
          category_overrides,
        });
    // The three backends choose these passive shapes by family, not by
    // arbitrary style metadata. Never return a different drawing from the
    // one the report says was requested.
    if (component.type.startsWith('passive.') && origin.style !== 'default') {
      const compatibleStyle =
        component.type === 'passive.resistor'
          ? origin.system === 'IEEE'
            ? 'zigzag'
            : 'rectangular'
          : null;
      if (origin.style !== compatibleStyle)
        throw unsupported(`${component.id}: unsupported passive symbol style for ${origin.system}`);
    }
    if (component.type === 'energy.dc_voltage_source' && origin.style !== 'default')
      throw unsupported(
        `${component.id}: unsupported voltage-source symbol style for ${origin.system}`,
      );
    const previewClassAlias =
      backend === 'svg' &&
      ['draft', 'provisional'].includes(ir.read_status) &&
      PREVIEW_CLASS_ALIASES.get(component.type) === component.device_class;
    const power_presentation = resolvePower({
      ...powerPresentation,
      device_class:
        (previewClassAlias || switchPreview ? undefined : component.device_class) ??
        (opamp
          ? 'independently_powered_ic'
          : component.type.startsWith('passive.')
            ? 'passive'
            : 'supply_isolation_special'),
      device_kind: component.device_kind ?? (opamp ? 'opamp' : null),
    });
    if (
      opamp &&
      power_presentation.diagram_context === 'engineering_schematic' &&
      power_presentation.display.supply_pins === 'hide'
    )
      throw unsupported(
        `${component.id}: cannot hide supply pins in an engineering schematic without a separate power unit`,
      );
    return {
      component,
      terminals: { ...component.terminals },
      ...(svgPins ? { svgPins } : {}),
      ...(opamp ? { power_terminals: { ...component.power_terminals } } : {}),
      kind: opamp
        ? 'opamp'
        : switchPreview
          ? 'switch'
          : terminalPreview
            ? 'terminal-observation'
            : SUPPORTED.get(component.type),
      ...(switchPreview ? { switch_state: component.state } : {}),
      origin,
      power_presentation,
      value: text(component.value ?? component.spice_value ?? ''),
    };
  });
  const omitted = planPullupOmissions(rows, { readStatus: ir.read_status, uncertain });
  for (const row of rows) {
    if (row.kind === 'logic-gate')
      warnings.push(
        `${row.component.id}: conceptual two-input logic gate candidate only; no package, power, timing, or full-device validation.`,
      );
    if (row.kind === 'ads8681w')
      warnings.push(
        `${row.component.id}: candidate ADS8681W numbered-pin domain preview; exposed thermal pad EP is not modeled. No standards, voltage, reference-mode, layout, or application-design validation. Other power presentation controls are policy metadata, not implemented geometry.`,
        ...row.adc_warnings,
      );
    if (row.kind === 'lm393')
      warnings.push(
        `${row.component.id}: candidate LM393P preview; external resistors are retained in the IR. No standards or electrical ratings claim.`,
      );
    if (row.kind === 'quad-nand')
      warnings.push(
        `${row.component.id}: candidate NAND preview with one shared power pair; no standards compliance claim.`,
      );
    if (row.kind === 'opamp')
      warnings.push(
        `${row.component.id}: generic op amp preview; no standards mapping or compliance claim.`,
      );
    if (row.kind === 'switch')
      warnings.push(
        `${row.component.id}: generic SPST candidate depicts only the stated ${row.switch_state} position. No switching behavior, mechanical linkage, or standards mapping is verified; terminal-net assignments are unchanged.`,
      );
    if (row.kind === 'terminal-observation')
      warnings.push(
        `${row.component.id}: single observed terminal as a placeholder. Its device identity and conductivity are not verified.`,
      );
    if (row.component.type === 'energy.dc_current_source')
      warnings.push(
        `${row.component.id}: generic-unregistered current-source glyph; no standards mapping or compliance claim. The SVG transverse stroke is not a direction indicator.`,
      );
    if (row.kind === 'V' && row.origin.system === 'IEC')
      warnings.push(
        `${row.component.id}: the SVG candidate uses S00206 from the ${IEC_LOCAL_REFERENCE}; the selected ${row.origin.standard} and polarity annotation have not been verified.`,
      );
  }
  if (uncertain)
    warnings.push(
      'UNRESOLVED connectivity or observations: this is a provisional semantic view, not a verified electrical netlist.',
    );
  if (!['verified', 'author-confirmed', 'born-digital'].includes(ir.read_status))
    warnings.push(
      `Connectivity status is ${ir.read_status}; verify source evidence before engineering use.`,
    );
  for (const row of rows) warnings.push(...row.power_presentation.warnings);
  // One computation for every backend: the SVG preview also marks SPICE node 0.
  const referenceLegend = referenceGroundLegend(rows, ir.nets, warnings, omitted);
  const report = {
    limited: true,
    preset,
    backend,
    compliance: profile.compliance,
    claim_strict_compliance: false,
    requires_standards_audit: true,
    electrical_netlist_unchanged: true,
    topology_fingerprint: topologyFingerprint(ir),
    topology_fingerprint_scope: 'labelled-IR-not-render-roundtrip-or-net-renaming-isomorphism',
    source_execution: 'not-executed',
    layout: 'net-labelled-component-rows',
    read_status: ir.read_status,
    unresolved_crossings: [...analysis.topology.ambiguous_crossings],
    components: rows.map((row) => ({
      id: row.component.id,
      type: row.component.type,
      terminals: row.terminals,
      ...(row.kind === 'logic-gate' ? { logic_shape: row.logic_shape } : {}),
      ...(row.symbol_override_scope ? { symbol_override_scope: row.symbol_override_scope } : {}),
      ...(row.kind === 'switch' ? { switch_state: row.switch_state } : {}),
      ...(row.power_terminals ? { power_terminals: row.power_terminals } : {}),
      ...(row.kind === 'ads8681w'
        ? {
            terminal_roles: row.terminal_roles,
            supply_pins_rendered: row.supply_pins_rendered,
            reference_voltage_pins_rendered: row.reference_voltage_pins_rendered,
          }
        : {}),
      ...(row.package_units
        ? { package_units: row.package_units, supply_pins_rendered: row.supply_pins_rendered }
        : {}),
      ...(row.power_unit_connections ? { power_unit_connections: row.power_unit_connections } : {}),
      // Cite the SVG glyph's actual reference, not the category registry or
      // the unexamined mechanical backend artwork.
      symbol_origin: renderedSymbolOrigin(row, backend),
      ...(auditRecordIds(row.component.type)
        ? { audit_records: auditRecordIds(row.component.type) }
        : {}),
      power_presentation: row.power_presentation,
    })),
    crossings: analysis.crossings.map((cross) => ({
      id: cross.id,
      resolution: cross.resolution,
      // Consumers must be able to tell that an observed geometry was not drawn,
      // and whether a decision rests on direct marks, a hint, or human review.
      ...(cross.geometry === undefined ? {} : { geometry: cross.geometry }),
      ...(cross.evidence_strength === undefined
        ? {}
        : { evidence_strength: cross.evidence_strength }),
      ...(cross.dot === undefined ? {} : { dot: cross.dot }),
      ...(cross.bridge === undefined ? {} : { bridge: cross.bridge }),
      ...(cross.user_confirmation ? { user_confirmed: true } : {}),
    })),
    ...(omitted.size ? { omitted_pullups: [...omitted.values()] } : {}),
  };
  const svg = svgDocument(
    ir,
    rows,
    analysis.crossings,
    preset,
    compatibility,
    warnings,
    omitted,
    referenceLegend,
  );
  if (backend === 'svg') return { svg, format: 'svg', report, warnings };
  return {
    svg,
    source:
      backend === 'circuitikz'
        ? texSource(rows, referenceLegend)
        : pythonSource(rows, referenceLegend),
    format: backend === 'circuitikz' ? 'tex' : 'py',
    report,
    warnings,
  };
}
