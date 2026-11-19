import { has } from './data.js';

// TI SBASAY5A section 4, RUM numbered pins; REFIO is called VREF in this IR.
// This checks declared roles and connectivity, not reference mode or ratings.
const roles = Object.freeze({
  1: 'AGND',
  2: 'VREF',
  3: 'REFGND',
  4: 'REFCAP',
  14: 'DVDD',
  15: 'DGND',
  16: 'AVDD',
});
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

export function checkAds8681wRoles(component, nets) {
  if (!record(component) || component.type !== 'mixed_signal.adc' || component.value !== 'ADS8681W')
    return [];
  const findings = [];
  const id = typeof component.id === 'string' ? component.id : 'ADS8681W';
  const add = (code, message, suffix, severity = 'error') =>
    findings.push({
      code,
      severity,
      message: `${id}: ${message}`,
      target: `${id}.${suffix}`,
    });
  const declared = component.terminal_roles;
  if (!record(declared)) {
    add(
      'ADC_PIN_ROLE',
      'terminal_roles must be a mapping of the seven fixed pin roles',
      'terminal_roles',
    );
  } else {
    for (const [pin, role] of Object.entries(roles)) {
      if (!has(declared, pin) || declared[pin] !== role)
        add('ADC_PIN_ROLE', `pin ${pin} must declare role ${role}`, `terminal_roles.${pin}`);
    }
    for (const pin of Object.keys(declared)) {
      if (!has(roles, pin))
        add('ADC_PIN_ROLE', `unexpected role declaration for pin ${pin}`, `terminal_roles.${pin}`);
    }
  }
  const mapped = new Map();
  for (const pin of Object.keys(roles)) {
    const tableName = ['2', '4'].includes(pin) ? 'terminals' : 'power_terminals';
    const table = component[tableName];
    const otherTables = ['terminals', 'power_terminals', 'power_unit_connections'].filter(
      (name) => name !== tableName,
    );
    const net = record(table) && has(table, pin) ? table[pin] : undefined;
    if (
      otherTables.some((name) => record(component[name]) && has(component[name], pin)) ||
      typeof net !== 'string' ||
      !net.trim() ||
      !record(nets) ||
      !has(nets, net)
    ) {
      add(
        'ADC_PIN_MAPPING',
        `pin ${pin} (${roles[pin]}) must map a declared network only in ${tableName}`,
        `${tableName}.${pin}`,
      );
    } else mapped.set(pin, net);
  }
  const conflicts = (a, b) => mapped.has(a) && mapped.has(b) && mapped.get(a) === mapped.get(b);
  for (const supply of ['14', '16']) {
    for (const ground of ['1', '3', '15']) {
      if (conflicts(supply, ground))
        add(
          'ADC_ROLE_CONFLICT',
          `${roles[supply]} supply and ${roles[ground]} return share a network`,
          `power_terminals.${supply}`,
        );
    }
  }
  for (const reference of ['2', '4']) {
    for (const ground of ['1', '3', '15']) {
      if (conflicts(reference, ground))
        add(
          'ADC_ROLE_CONFLICT',
          `${roles[reference]} and ${roles[ground]} return share a network`,
          `terminals.${reference}`,
        );
    }
    for (const supply of ['14', '16']) {
      if (conflicts(reference, supply))
        add(
          'ADC_REFERENCE_SHARES_SUPPLY',
          `${roles[reference]} shares a supply network with ${roles[supply]}; reference mode and voltages are not validated`,
          `terminals.${reference}`,
          'warning',
        );
    }
  }
  if (conflicts('2', '4'))
    add(
      'ADC_ROLE_CONFLICT',
      'REFIO (VREF) and REFCAP must remain distinct networks',
      'terminals.4',
    );
  if (mapped.has('1') && mapped.has('3') && !conflicts('1', '3'))
    add(
      'ADC_ROLE_CONFLICT',
      'REFGND must connect to the same network as AGND',
      'power_terminals.3',
    );
  return findings;
}
