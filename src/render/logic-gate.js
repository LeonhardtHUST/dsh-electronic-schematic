import { has } from '../core/data.js';
import { resolvePower } from '../core/policies.js';
import { text, xml } from './escape.js';

const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const empty = (value) => value === undefined || (record(value) && Object.keys(value).length === 0);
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
