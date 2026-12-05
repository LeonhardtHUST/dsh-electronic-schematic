import { has, requireRecord } from '../core/data.js';
import { canonicalLogicType, LOGIC_GATE_TYPES, LOGIC_STYLES } from '../core/logic-styles.js';
import { resolvePower } from '../core/policies.js';
import { text, xml, tex, py } from './escape.js';

const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const empty = (value) => value === undefined || (record(value) && Object.keys(value).length === 0);

/** Resolve a render-only override against the validated IR, never device observations. */
export function logicInstanceOverrides(components, input) {
  const reject = () => {
    throw Object.assign(
      new Error(
        'symbol instance overrides require an exact AND/OR reference and complete candidate style',
      ),
      { code: 'RENDER_INSTANCE_OVERRIDE_INVALID' },
    );
  };
  try {
    requireRecord(input, 'symbol_instance_overrides');
  } catch {
    reject();
  }
  const allowed = new Set(
    components
      .filter(({ type }) => LOGIC_GATE_TYPES.includes(canonicalLogicType(type)))
      .map(({ id }) => id),
  );
  const override = new Map();
  const fields = ['system', 'standard', 'style'];
  for (const [id, style] of Object.entries(input)) {
    if (!allowed.has(id) || !record(style) || Object.keys(style).length !== fields.length) reject();
    const choice = Object.values(LOGIC_STYLES).find((candidate) =>
      fields.every((key) => has(style, key) && style[key] === candidate[key]),
    );
    if (!choice) reject();
    override.set(id, choice);
  }
  return override;
}

export function prepareLogicGate(component, ir, origin, powerPresentation) {
  const reject = () => {
    throw Object.assign(
      new Error(
        `${component.id}: unsupported conceptual logic gate configuration or symbol mapping`,
      ),
      { code: 'RENDER_UNSUPPORTED' },
    );
  };
  const pins = ['A', 'B', 'Y'];
  if (
    !record(component.terminals) ||
    Object.keys(component.terminals).length !== 3 ||
    pins.some(
      (pin) =>
        !has(component.terminals, pin) ||
        typeof component.terminals[pin] !== 'string' ||
        !component.terminals[pin].trim() ||
        !has(ir.nets, component.terminals[pin]),
    )
  )
    reject();
  if (
    (component.device_class !== undefined &&
      !['logic', 'logic_gate'].includes(component.device_class)) ||
    component.package_id !== undefined ||
    component.spice_value !== undefined ||
    (component.value !== undefined && component.value !== null && component.value !== '') ||
    !empty(component.power_terminals) ||
    !empty(component.power_unit_connections) ||
    !empty(component.package_units) ||
    !empty(component.model) ||
    (component.required_supply_pins !== undefined &&
      (!Array.isArray(component.required_supply_pins) || component.required_supply_pins.length)) ||
    (component.pins_unobserved !== undefined &&
      (!Array.isArray(component.pins_unobserved) || component.pins_unobserved.length))
  )
    reject();
  const logic_shape =
    origin.system === 'IEEE'
      ? 'distinctive-shape'
      : ['IEC', 'GB/T'].includes(origin.system)
        ? 'rectangular'
        : null;
  if (!logic_shape || !['default', logic_shape].includes(origin.style)) reject();
  text(component.id);
  for (const net of Object.values(component.terminals)) text(net);
  return {
    component,
    kind: 'logic-gate',
    logic_shape,
    terminals: { ...component.terminals },
    origin,
    power_presentation: resolvePower({
      ...powerPresentation,
      device_class: 'supply_isolation_special',
      device_kind: component.device_kind ?? null,
    }),
  };
}

const SOURCE_PINS = [
  ['A', 'in 1', 'in1', 'left'],
  ['B', 'in 2', 'in2', 'left'],
  ['Y', 'out', 'out', 'right'],
];
const gatePinLabel = (row, pin) => `${pin}: ${row.terminals[pin]}`;
const isAnd = (row) => row.component.type === 'logic_basic.and';

export function logicGateTex(row, index, y) {
  const name = `gate_${index}`;
  const kind = isAnd(row) ? 'and' : 'or';
  // CircuiTikZ 1.6.6 includes the internal mark for European AND/OR nodes.
  const family = row.logic_shape === 'rectangular' ? 'european' : 'ieeestd';
  return [
    `\\node[shape=${family} ${kind} port,number inputs=2] (${name}) at (2,${y}) {};`,
    `\\node[above=3pt] at (${name}.north) {${tex(`${row.component.id} ${kind.toUpperCase()}`)}};`,
    ...SOURCE_PINS.map(
      ([pin, anchor, , loc]) =>
        `\\draw (${name}.${anchor}) node[circ]{} node[${loc}]{${tex(gatePinLabel(row, pin))}};`,
    ),
  ];
}

export function logicPythonText(value) {
  // Schemdraw's text-mode SVG parser treats paired dollar signs as math and
  // parses ampersands as XML markup. Keep labels literal, or refuse them.
  if (value.includes('$')) {
    throw Object.assign(new Error('Schemdraw logic labels containing $ are not supported'), {
      code: 'RENDER_UNSUPPORTED',
    });
  }
  // Schemdraw 0.23 text_tosvg splits Python's logical lines before placing
  // tspans. In the net-labelled layout one label must stay in one row.
  // Other C0 line breaks are already disallowed by py()'s text validation.
  if (/[\n\r\u0085\u2028\u2029]/u.test(value)) {
    throw Object.assign(new Error('Schemdraw logic diagrams require single-line labels'), {
      code: 'RENDER_UNSUPPORTED',
    });
  }
  return py(value.replaceAll('&', '&amp;'));
}

export function logicGatePython(row, index, y) {
  const name = `gate_${index}`;
  const kind = isAnd(row) ? 'And' : 'Or';
  if (row.logic_shape !== 'distinctive-shape')
    throw Object.assign(new Error('Schemdraw rectangular AND/OR mapping is unavailable'), {
      code: 'RENDER_UNSUPPORTED',
    });
  return [
    `    ${name} = logic.${kind}(inputs=2).at((0, ${y})).right().label(${logicPythonText(`${row.component.id} ${kind.toUpperCase()}`)}, loc='top')`,
    `    drawing += ${name}`,
    ...SOURCE_PINS.map(
      ([pin, , anchor, loc]) =>
        `    drawing += elm.Dot().at(${name}.${anchor}).label(${logicPythonText(gatePinLabel(row, pin))}, loc='${loc}', fontsize=9)`,
    ),
  ];
}

export function logicGateSvg(row, y) {
  const id = xml(row.component.id),
    and = row.component.type === 'logic_basic.and';
  const caption = (x, yy, value, anchor = 'start') =>
    `<text x="${x}" y="${yy}" text-anchor="${anchor}" stroke="none" fill="#253447" font-size="13">${value}</text>`;
  const body =
    row.logic_shape === 'rectangular'
      ? `<rect x="290" y="${y - 36}" width="120" height="72" fill="white"/>${caption(350, y + 5, and ? '&amp;' : '≥1', 'middle')}`
      : and
        ? `<path d="M290 ${y - 36} H354 A36 36 0 0 1 354 ${y + 36} H290 Z" fill="white"/>`
        : `<path d="M285 ${y - 36} Q360 ${y - 40} 410 ${y} Q360 ${y + 40} 285 ${y + 36} Q315 ${y} 285 ${y - 36} Z" fill="white"/>`;
  const pin = (name, yy, inner, outer, tx, anchor) => {
    const net = xml(row.terminals[name]);
    return `<g data-pin="${name}" data-net="${net}"><line x1="${inner}" y1="${yy}" x2="${outer}" y2="${yy}"/><circle cx="${outer}" cy="${yy}" r="3" fill="white"/>${caption(tx, yy + 4, `${name}: ${net}`, anchor)}</g>`;
  };
  const inputX = row.logic_shape === 'rectangular' || and ? 290 : 296.25;
  const outputX = row.logic_shape === 'rectangular' || !and ? 410 : 390;
  return `<g data-component="${id}" data-logic-shape="${row.logic_shape}" fill="none" stroke="#253447" stroke-width="2">${caption(350, y - 49, `${id} ${and ? 'AND' : 'OR'}`, 'middle')}${body}${pin('A', y - 18, inputX, 200, 190, 'end')}${pin('B', y + 18, inputX, 200, 190, 'end')}${pin('Y', y, outputX, 500, 510, 'start')}</g>`;
}
