import { has } from '../core/data.js';
import { resolvePower } from '../core/policies.js';
import { text, xml } from './escape.js';

// TI SLCS005AH §4, PDIP-8. Validate supplied roles against the fixed pin table.
const UNITS = {
  A: { IN_PLUS: '3', IN_MINUS: '2', OUT: '1' },
  B: { IN_PLUS: '5', IN_MINUS: '6', OUT: '7' },
};
const SIGNALS = Object.values(UNITS).flatMap(Object.values);
const POWER = ['4', '8'];
const record = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const exactKeys = (v, keys) =>
  record(v) && Object.keys(v).length === keys.length && keys.every((key) => has(v, key));
const empty = (v) => v === undefined || exactKeys(v, []);

export function prepareLm393(component, ir, powerPresentation) {
  const reject = (message) => {
    throw Object.assign(new Error(`${component.id}: ${message}`), { code: 'RENDER_UNSUPPORTED' });
  };
  const mapped = (table, pins) =>
    exactKeys(table, pins) &&
    pins.every((pin) => {
      const net = table[pin];
      return typeof net === 'string' && net.trim() && has(ir.nets, net);
    });
  const { package_units, terminals, power_terminals, required_supply_pins } = component;
  if (
    component.device_class !== 'independently_powered_ic' ||
    component.device_kind !== 'oc_comparator' ||
    !empty(component.power_unit_connections) ||
    !empty(component.model)
  ) {
    reject('unsupported LM393P power or model configuration');
  }
  if (
    !exactKeys(package_units, Object.keys(UNITS)) ||
    Object.entries(UNITS).some(
      ([unit, pins]) =>
        !exactKeys(package_units[unit], Object.keys(pins)) ||
        Object.entries(pins).some(([role, pin]) => package_units[unit][role] !== pin),
    )
  )
    reject('LM393P requires the documented PDIP-8 pin map for units A and B');
  if (!mapped(terminals, SIGNALS)) reject('LM393P requires all six connected signal pins');
  if (
    !mapped(power_terminals, POWER) ||
    power_terminals['4'] === power_terminals['8'] ||
    !Array.isArray(required_supply_pins) ||
    required_supply_pins.length !== 2 ||
    !POWER.every((pin) => required_supply_pins.includes(pin))
  ) {
    reject('LM393P requires distinct connected supply pins 4 and 8');
  }
  text(component.id);
  for (const net of [...Object.values(terminals), ...Object.values(power_terminals)]) text(net);
  const power_presentation = resolvePower({
    ...powerPresentation,
    device_class: component.device_class,
    device_kind: component.device_kind,
  });
  const { supply_pins, shared_power_unit, external_pullups } = power_presentation.display;
  // The existing IR does not reliably identify which passive elements are external pull-ups.
  // Neither hide an arbitrary resistor nor silently ignore an explicit hide request.
  if (external_pullups === 'hide-with-note')
    reject('cannot hide external pull-ups without an explicit supported resistor role');
  const engineering = power_presentation.diagram_context === 'engineering_schematic';
  if (engineering && supply_pins === 'hide' && shared_power_unit !== 'separate')
    reject(
      'an engineering schematic requires a visible separate supply unit when supply pins are hidden',
    );
  return {
    component,
    kind: 'lm393',
    terminals: { ...terminals },
    power_terminals: { ...power_terminals },
    package_units: structuredClone(package_units),
    power_presentation,
    supply_pins_rendered: supply_pins === 'show' || engineering,
  };
}

export function lm393SvgRows(row) {
  const id = xml(row.component.id);
  const caption = (x, y, value, anchor = 'start') =>
    `<text x="${x}" y="${y}" text-anchor="${anchor}" fill="#253447" stroke="none" font-size="13">${value}</text>`;
  const group = (attribute, children) =>
    `<g data-component="${id}" ${attribute} fill="none" stroke="#253447" stroke-width="2">${children}</g>`;
  const pinSvg = (pin, net, y, inner, outer, tx, anchor, role) => {
    const safeNet = xml(net);
    return `<g data-pin="${pin}" data-net="${safeNet}"><line x1="${inner}" y1="${y}" x2="${outer}" y2="${y}"/><circle cx="${outer}" cy="${y}" r="3" fill="white"/>${caption(tx, y + 4, safeNet, anchor)}${caption((inner + outer) / 2, y - 5, `${pin} ${role}`, 'middle')}</g>`;
  };
  const rows = Object.entries(UNITS).map(([unit, pins]) => (y) => {
    const { IN_PLUS: plus, IN_MINUS: minus, OUT: out } = pins;
    return group(
      `data-unit="${unit}"`,
      `<path d="M290 ${y - 37} V${y + 37} L410 ${y} Z" fill="white"/>` +
        caption(305, y - 11, '+') +
        caption(305, y + 20, '−') +
        caption(356, y + 4, 'OC') +
        caption(427, y - 28, `${id}.${unit} LM393P`) +
        pinSvg(plus, row.terminals[plus], y - 15, 290, 200, 190, 'end', 'IN+') +
        pinSvg(minus, row.terminals[minus], y + 15, 290, 200, 190, 'end', 'IN−') +
        pinSvg(out, row.terminals[out], y, 410, 500, 510, 'start', 'OUT'),
    );
  });
  const { shared_power_unit, hidden_power_annotation } = row.power_presentation.display;
  if (row.supply_pins_rendered) {
    const supply = (y) =>
      group(
        `data-package-power="${shared_power_unit}"`,
        `<rect x="290" y="${y - 24}" width="120" height="48" fill="white"/>` +
          caption(300, y + 4, `${id} shared supply`) +
          pinSvg('8', row.power_terminals['8'], y, 290, 200, 190, 'end', 'VCC') +
          pinSvg('4', row.power_terminals['4'], y, 410, 500, 510, 'start', 'GND'),
      );
    if (shared_power_unit === 'inline') rows.unshift(supply);
    else rows.push(supply);
  } else if (hidden_power_annotation === 'show') {
    rows.push((y) => caption(24, y, `${id}: Supply pins hidden (connections retained in IR)`));
  }
  return rows;
}
