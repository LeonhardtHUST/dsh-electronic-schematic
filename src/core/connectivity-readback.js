import { assertSafeData } from './data.js';
import { validateIRLifecycle } from './ir-lifecycle.js';

function fail(code, message) {
  throw Object.assign(new Error(message), { code });
}

function isId(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function terminalGroups(ir) {
  const report = validateIRLifecycle(ir);
  const unresolved = () =>
    fail('READBACK_UNRESOLVED', 'IR must have determinate terminal connections');
  if (report.topology.ambiguous_crossings.length || ir.uncertainties?.length) unresolved();
  const groups = new Map();
  for (const component of ir.components) {
    if (component.pins_unobserved?.length) unresolved();
    const pins = new Map();
    for (const table of [
      component.terminals,
      component.power_terminals,
      component.power_unit_connections,
    ]) {
      if (table === undefined) continue;
      if (!table || typeof table !== 'object' || Array.isArray(table)) unresolved();
      for (const [pin, net] of Object.entries(table)) {
        if (!isId(component.id) || !isId(pin) || !isId(net) || !Object.hasOwn(ir.nets, net))
          unresolved();
        pins.set(pin, net); // validateIRLifecycle has already rejected conflicting assignments.
      }
    }
    if (!pins.size) unresolved();
    for (const [pin, net] of pins) {
      if (!groups.has(net))
        groups.set(net, { terminals: [], referenceGround: ir.nets[net].spice_ground === true });
      groups.get(net).terminals.push([component.id, pin]);
    }
  }
  // A reference ground without an identified terminal is outside this comparison contract.
  if (
    !groups.size ||
    Object.entries(ir.nets).some(([net, meta]) => meta.spice_ground === true && !groups.has(net))
  )
    unresolved();
  return [...groups.values()];
}

function partition(groups) {
  const invalid = () =>
    fail(
      'READBACK_INVALID',
      'Readback must contain nonempty groups of unique terminal pairs and boolean referenceGround',
    );
  if (!Array.isArray(groups)) invalid();
  const terminals = new Map();
  const byKey = new Map();
  for (const group of groups) {
    if (
      !group ||
      typeof group !== 'object' ||
      Array.isArray(group) ||
      !Object.hasOwn(group, 'terminals') ||
      !Object.hasOwn(group, 'referenceGround') ||
      !Array.isArray(group.terminals) ||
      !group.terminals.length ||
      typeof group.referenceGround !== 'boolean' ||
      Object.keys(group).length !== 2
    )
      invalid();
    const members = [];
    for (const pair of group.terminals) {
      if (
        !Array.isArray(pair) ||
        pair.length !== 2 ||
        !pair.every(isId) ||
        Object.keys(pair).length !== 2
      )
        invalid();
      const key = JSON.stringify(pair);
      if (terminals.has(key)) invalid();
      terminals.set(key, [...pair]);
      members.push(key);
    }
    const keys = members.sort();
    const key = JSON.stringify([group.referenceGround, keys]);
    byKey.set(key, {
      terminals: keys.map((id) => terminals.get(id)),
      referenceGround: group.referenceGround,
    });
  }
  return { terminals, byKey };
}

function difference(left, right) {
  return [...left.keys()]
    .filter((key) => !right.has(key))
    .sort()
    .map((key) => left.get(key));
}

/** Compare declared IR connectivity with independently extracted terminal groups.
 * This function does not read geometry, attest evidence, or compare component values.
 */
export function compareTerminalReadback(ir, observedGroups) {
  const expected = partition(terminalGroups(ir));
  try {
    assertSafeData(observedGroups);
  } catch {
    fail('READBACK_INVALID', 'Readback must contain JSON data');
  }
  const observed = partition(observedGroups);
  const missingGroups = difference(expected.byKey, observed.byKey);
  const extraGroups = difference(observed.byKey, expected.byKey);
  return {
    matches: missingGroups.length === 0 && extraGroups.length === 0,
    missingTerminals: difference(expected.terminals, observed.terminals),
    extraTerminals: difference(observed.terminals, expected.terminals),
    missingGroups,
    extraGroups,
  };
}
