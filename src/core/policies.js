import { assertSafeData, has, loadRegistry, requireRecord } from './data.js';

export function resolveProfile(presets, name) {
  assertSafeData(presets);
  const visited = new Set();
  function walk(key) {
    if (visited.has(key)) throw new Error(`cyclic inheritance: ${key}`);
    if (!has(presets.presets, key)) throw new Error(`unknown preset: ${key}`);
    visited.add(key);
    const current = structuredClone(presets.presets[key]);
    if (!has(current, 'extends')) return current;
    const parent = walk(current.extends);
    delete current.extends;
    return {
      ...parent,
      ...current,
      categories: { ...parent.categories, ...current.categories },
      components: { ...parent.components, ...current.components },
    };
  }
  return walk(name);
}
export function selectSymbol(
  standards,
  presets,
  preset,
  element,
  { component_overrides = {}, category_overrides = {} } = {},
) {
  assertSafeData({ standards, presets, component_overrides, category_overrides });
  if (typeof element !== 'string' || !/^[a-z_]+\.[a-z_0-9]+$/.test(element))
    throw new Error('expected category.component');
  const [category, component] = element.split('.');
  const profile = resolveProfile(presets, preset);
  const override = {
    ...profile.categories?.[category],
    ...category_overrides[category],
    ...profile.components?.[element],
    ...component_overrides[element],
  };
  const system = override.system ?? profile.system_default;
  const source = has(standards.systems, system)
    ? standards.systems[system].categories[category]
    : undefined;
  if (!source) throw new Error(`category ${category} missing from ${system} registry`);
  if (!source.components.includes(component))
    throw new Error(`component ${element} missing from ${system} registry`);
  const standard = override.standard ?? source.standards[0];
  if (!source.standards.includes(standard))
    throw new Error(`${standard} is not declared as a ${category} source for ${system}`);
  return {
    element,
    system,
    standard,
    style: override.style ?? 'default',
    audit: source.glyph_audit,
    compliance: profile.compliance,
  };
}
// Without element, returns the inherited profile; with element, resolves a symbol.
// `element: undefined` is accepted as "no element" instead of failing JSON-safety:
// the Host builds that shape when a request omits the optional element.
export function resolvePreset(preset = 'default', options = {}) {
  if (options === null || typeof options !== 'object' || Array.isArray(options))
    throw new Error('preset options: expected object');
  const { element, ...rest } = options;
  requireRecord(rest, 'preset options');
  const standards = loadRegistry('standards');
  const presets = loadRegistry('presets');
  return element === undefined
    ? resolveProfile(presets, preset)
    : selectSymbol(standards, presets, preset, element, rest);
}
export const CIRCUIT_CONTROLS = Object.freeze([
  'supply_pins',
  'supply_rails',
  'ground_references',
  'power_domain_labels',
  'reference_voltage_pins',
  'external_pullups',
  'hidden_power_annotation',
  'shared_power_unit',
]);
export function resolvePower(context = 'textbook_concept', overrides = {}) {
  const config =
    typeof context === 'string'
      ? { diagram_context: context }
      : requireRecord(context, 'power context');
  requireRecord(overrides, 'power overrides');
  const {
    diagram_context = 'textbook_concept',
    device_class = 'independently_powered_ic',
    device_kind = null,
    user_settings = {},
    instance_overrides = {},
  } = config;
  const registry = loadRegistry('power-presentation');
  if (!has(registry.context_defaults, diagram_context))
    throw new Error(`unknown diagram_context: ${diagram_context}`);
  if (!has(registry.device_classes, device_class))
    throw new Error(`unknown device_class: ${device_class}`);
  const defaults = registry.context_defaults[diagram_context];
  const settings = Object.fromEntries(CIRCUIT_CONTROLS.map((key) => [key, 'auto']));
  for (const source of [user_settings, instance_overrides, overrides]) {
    requireRecord(source, 'power settings');
    for (const [key, value] of Object.entries(source)) {
      if (!CIRCUIT_CONTROLS.includes(key)) throw new Error(`unknown power setting: ${key}`);
      if (!registry.settings[key].choices.includes(value))
        throw new Error(`invalid ${key}: ${value}`);
      settings[key] = value;
    }
  }
  const display = Object.fromEntries(
    CIRCUIT_CONTROLS.map((key) => [key, settings[key] === 'auto' ? defaults[key] : settings[key]]),
  );
  const warnings = [];
  if (['passive', 'signal_path_powered'].includes(device_class)) {
    display.supply_pins = 'not-applicable';
    if (
      device_class === 'signal_path_powered' &&
      settings.supply_rails === 'auto' &&
      !['digital_logic', 'ac_small_signal'].includes(diagram_context)
    )
      display.supply_rails = 'show';
  }
  if (device_class === 'passive' || !['adc', 'dac', 'voltage_reference_ic'].includes(device_kind))
    display.reference_voltage_pins = 'not-applicable';
  if (
    ![
      'oc_gate_ic',
      'od_gate_ic',
      'oc_comparator',
      'od_level_shifter',
      'bare_oc_output_stage',
      'bare_od_output_stage',
    ].includes(device_kind)
  )
    display.external_pullups = 'not-applicable';
  if (display.external_pullups === 'hide-with-note')
    warnings.push(
      'An existing pull-up is visually omitted; attach a visible note and retain the external element in the IR.',
    );
  if (diagram_context === 'ac_small_signal')
    warnings.push(
      'AC ground substitution requires a separate derived small-signal equivalent; do not mutate original DC nets.',
    );
  if (diagram_context === 'engineering_schematic' && display.supply_pins === 'hide')
    warnings.push(
      'Hidden power pins require an explicitly connected power unit and netlist/ERC verification.',
    );
  if (diagram_context === 'spice_simulation' && display.supply_pins === 'hide')
    warnings.push(
      'Check the exact SPICE model terminal list; visual hiding does not remove its required supply connections.',
    );
  return {
    diagram_context,
    device_class,
    device_kind,
    display,
    require_connected_supply_nets: defaults.require_connected_supply_nets,
    electrical_netlist_unchanged: true,
    warnings,
  };
}
export function checkPowerIntegrity(circuit, { diagram_context } = {}) {
  assertSafeData(circuit);
  if (!['engineering_schematic', 'spice_simulation'].includes(diagram_context)) return [];
  const issues = [];
  for (const c of circuit.components ?? []) {
    if (
      c.device_class !== 'independently_powered_ic' ||
      (diagram_context === 'spice_simulation' && c.spice_model_requires_supply === false)
    )
      continue;
    const id = c.id ?? '?';
    const assigned = new Map();
    const unresolved = new Set();
    for (const field of ['power_terminals', 'power_unit_connections']) {
      const table = c[field];
      if (table === undefined) continue;
      if (table === null || typeof table !== 'object' || Array.isArray(table)) {
        issues.push(`${id}: invalid ${field} mapping`);
        continue;
      }
      for (const [pin, net] of Object.entries(table)) {
        if (!pin.trim()) {
          issues.push(`${id}: invalid supply terminal name in ${field}`);
          continue;
        }
        if (assigned.has(pin) && assigned.get(pin) !== net) {
          issues.push(`${id}: conflicting supply terminal ${pin}`);
        }
        assigned.set(pin, net);
        if (typeof net !== 'string' || !net.trim() || !has(circuit.nets ?? {}, net)) {
          unresolved.add(
            `${id}: unresolved supply terminal ${pin} -> ${typeof net === 'string' ? net : '(invalid network)'}`,
          );
        }
      }
    }
    if (!assigned.size) issues.push(`${id}: required supply connections absent`);
    issues.push(...unresolved);
    const required = c.required_supply_pins;
    if (required !== undefined) {
      if (
        !Array.isArray(required) ||
        required.some((pin) => typeof pin !== 'string' || !pin.trim())
      ) {
        issues.push(`${id}: invalid required_supply_pins list`);
        continue;
      }
      for (const pin of new Set(required)) {
        if (!assigned.has(pin)) issues.push(`${id}: required supply terminal ${pin} not mapped`);
      }
    }
  }
  return issues;
}
