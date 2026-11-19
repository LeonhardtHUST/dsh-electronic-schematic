import { has } from '../core/data.js';
import { resolvePower } from '../core/policies.js';
import { text, xml } from './escape.js';

// TI SN74HC00, Table 5-1, package N (PDIP-14). Do not use an IR-provided
// role-to-pin mapping unless it agrees with this specific package.
const UNITS = {
  A: { A: '1', B: '2', Y: '3' },
  B: { A: '4', B: '5', Y: '6' },
  C: { A: '9', B: '10', Y: '8' },
  D: { A: '12', B: '13', Y: '11' },
};
const SIGNALS = Object.values(UNITS).flatMap(Object.values);
const SUPPLIES = ['7', '14'];
const record = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const exactKeys = (x, keys) =>
  record(x) && Object.keys(x).length === keys.length && keys.every((k) => has(x, k));
const empty = (x) => x === undefined || (record(x) && Object.keys(x).length === 0);

export function prepareQuadNand(component, ir, powerPresentation) {
  const reject = (message) => {
    throw Object.assign(new Error(`${component.id}: ${message}`), { code: 'RENDER_UNSUPPORTED' });
  };
  const mapped = (table, pins) =>
    exactKeys(table, pins) &&
    pins.every((pin) => {
      const net = table[pin];
      return typeof net === 'string' && net.trim() && has(ir.nets, net);
    });
  const { package_units, power_unit_connections, required_supply_pins, terminals } = component;
  if (
    component.device_class !== 'independently_powered_ic' ||
    component.device_kind !== 'logic_gate_ic' ||
    !empty(component.power_terminals) ||
    !empty(component.model)
  ) {
    reject('unsupported SN74HC00N power or model configuration');
  }
  if (
    !exactKeys(package_units, Object.keys(UNITS)) ||
    Object.entries(UNITS).some(
      ([unit, pins]) =>
        !exactKeys(package_units[unit], Object.keys(pins)) ||
        Object.entries(pins).some(([role, pin]) => package_units[unit][role] !== pin),
    )
  )
    reject('SN74HC00N requires the documented PDIP-14 pin map for units A–D');
  if (!mapped(terminals, SIGNALS)) reject('SN74HC00N requires all 12 connected signal pins');
  if (
    !mapped(power_unit_connections, SUPPLIES) ||
    power_unit_connections['7'] === power_unit_connections['14'] ||
    !Array.isArray(required_supply_pins) ||
    required_supply_pins.length !== 2 ||
    !SUPPLIES.every((pin) => required_supply_pins.includes(pin))
  ) {
    reject('SN74HC00N requires distinct connected supply pins 7 and 14');
  }
  for (const net of [...Object.values(terminals), ...Object.values(power_unit_connections)])
    text(net);
  text(component.id);
  const power_presentation = resolvePower({
    ...powerPresentation,
    device_class: component.device_class,
    device_kind: component.device_kind,
  });
  const { supply_pins, shared_power_unit } = power_presentation.display;
  const engineering = power_presentation.diagram_context === 'engineering_schematic';
  if (engineering && supply_pins === 'hide' && shared_power_unit !== 'separate')
    reject(
      'an engineering schematic requires a visible separate supply unit when supply pins are hidden on gates',
    );
  return {
    component,
    kind: 'quad-nand',
    terminals: { ...terminals },
    package_units: structuredClone(package_units),
    power_unit_connections: { ...power_unit_connections },
    power_presentation,
    supply_pins_rendered: supply_pins === 'show' || engineering,
  };
}

function pinSvg(pin, net, x, y, from, tx, alignment, physicalLabel) {
  return `<g data-pin="${pin}" data-net="${xml(net)}"><line x1="${from}" y1="${y}" x2="${x}" y2="${y}"/><circle cx="${x}" cy="${y}" r="3" fill="white"/><text x="${tx}" y="${y + 4}" text-anchor="${alignment}" fill="#253447" stroke="none" font-size="13">${xml(net)}</text><text x="${(x + from) / 2}" y="${y - 5}" text-anchor="middle" fill="#526174" stroke="none" font-size="11">${physicalLabel}</text></g>`;
}

export function quadNandSvgRows(row) {
  const id = xml(row.component.id);
  const group = (attributes, children) =>
    `<g data-component="${id}" ${attributes} fill="none" stroke="#253447" stroke-width="2">${children}</g>`;
  const caption = (x, y, value) =>
    `<text x="${x}" y="${y}" fill="#253447" stroke="none" font-size="13">${value}</text>`;
  const power = (mode, y) => {
    const { power_unit_connections: nets } = row;
    return group(
      `data-package-power="${mode}"`,
      `<rect x="290" y="${y - 26}" width="120" height="52" fill="white"/>` +
        caption(302, y - 8, `${id} shared supply`) +
        pinSvg('14', nets['14'], 200, y, 290, 190, 'end', '14 VCC') +
        pinSvg('7', nets['7'], 500, y, 410, 510, 'start', '7 GND'),
    );
  };
  const { shared_power_unit, hidden_power_annotation } = row.power_presentation.display;
  const rows = Object.entries(UNITS).map(([unit, pins]) => (y) => {
    const input = (role, dy) =>
      pinSvg(
        pins[role],
        row.terminals[pins[role]],
        200,
        y + dy,
        290,
        190,
        'end',
        `${pins[role]} ${role}`,
      );
    return group(
      `data-unit="${unit}"`,
      `<path d="M290 ${y - 30} H345 A30 30 0 0 1 345 ${y + 30} H290 Z" fill="white"/>` +
        `<circle cx="381" cy="${y}" r="6" fill="white"/>` +
        caption(427, y - 28, `${id}.${unit} SN74HC00N`) +
        input('A', -14) +
        input('B', 14) +
        pinSvg(pins.Y, row.terminals[pins.Y], 500, y, 387, 510, 'start', `${pins.Y} Y`),
    );
  });
  if (row.supply_pins_rendered) {
    const powerRow = (y) => power(shared_power_unit, y);
    if (shared_power_unit === 'inline') rows.unshift(powerRow);
    else rows.push(powerRow);
  } else if (hidden_power_annotation === 'show') {
    rows.push((y) => caption(270, y, `${id}: Supply pins hidden (connections retained in IR)`));
  }
  return rows;
}
