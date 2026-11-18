"""Power presentation resolver and semantic checks (independent of symbol presets).

This is a configuration/reference implementation, not a complete netlist parser.
Visual hiding MUST NOT remove semantic terminal-to-net assignments.
"""
from __future__ import annotations
from copy import deepcopy
from pathlib import Path
from typing import Any
import yaml

BASE = Path(__file__).resolve().parents[1]
CIRCUIT_CONTROLS = ('supply_pins', 'supply_rails', 'ground_references',
                    'power_domain_labels', 'reference_voltage_pins',
                    'external_pullups', 'hidden_power_annotation', 'shared_power_unit')


def load_power_registry() -> dict[str, Any]:
    return yaml.safe_load((BASE / 'registry/power-presentation.yaml').read_text(encoding='utf-8'))


def resolve_power_presentation(registry: dict[str, Any], *,
                               diagram_context: str = 'textbook_concept',
                               device_class: str = 'independently_powered_ic',
                               device_kind: str | None = None,
                               user_settings: dict[str, str] | None = None,
                               instance_overrides: dict[str, str] | None = None) -> dict[str, Any]:
    """Resolve auto/overrides to concrete render decisions for ONE component.

    `device_kind` is semantic metadata (e.g. adc, oc_gate_ic), not the renderer
    symbol name. No electrical terminal connections are removed or invented.
    """
    context = registry['context_defaults'].get(diagram_context)
    if context is None:
        raise ValueError(f'unknown diagram_context: {diagram_context}')
    if device_class not in registry['device_classes']:
        raise ValueError(f'unknown device_class: {device_class}')
    settings = {key: 'auto' for key in CIRCUIT_CONTROLS}
    for source in (user_settings or {}, instance_overrides or {}):
        for key, value in source.items():
            if key not in CIRCUIT_CONTROLS:
                raise ValueError(f'unknown power setting: {key}')
            if value not in registry['settings'][key]['choices']:
                raise ValueError(f'invalid {key}: {value}')
            settings[key] = value
    display = {key: context[key] if settings[key] == 'auto' else settings[key]
               for key in CIRCUIT_CONTROLS}
    warnings: list[str] = []

    if device_class in ('passive', 'signal_path_powered'):
        display['supply_pins'] = 'not-applicable'
        if device_class == 'signal_path_powered' and settings['supply_rails'] == 'auto' \
           and diagram_context not in ('digital_logic', 'ac_small_signal'):
            display['supply_rails'] = 'show'  # External bias/load may be decisive.
    if device_class == 'passive':
        display['reference_voltage_pins'] = 'not-applicable'
    # A VREF-like pin is a separately defined terminal; only device metadata
    # establishes that such a pin is present.
    if device_kind not in ('adc', 'dac', 'voltage_reference_ic'):
        display['reference_voltage_pins'] = 'not-applicable'
    if device_kind not in ('oc_gate_ic', 'od_gate_ic', 'oc_comparator', 'od_level_shifter',
                           'bare_oc_output_stage', 'bare_od_output_stage'):
        display['external_pullups'] = 'not-applicable'
    if display['external_pullups'] == 'hide-with-note':
        warnings.append('An existing pull-up is visually omitted; attach a visible note and retain the external element in the IR.')
    if diagram_context == 'ac_small_signal':
        warnings.append('AC ground substitution requires a separate derived small-signal equivalent; do not mutate original DC nets.')
    if diagram_context == 'engineering_schematic' and display['supply_pins'] == 'hide':
        warnings.append('Hidden power pins require an explicitly connected power unit and netlist/ERC verification.')
    if diagram_context == 'spice_simulation' and display['supply_pins'] == 'hide':
        warnings.append('Check the exact SPICE model terminal list; visual hiding does not remove its required supply connections.')
    return {
        'diagram_context': diagram_context,
        'device_class': device_class,
        'device_kind': device_kind,
        'display': display,
        'require_connected_supply_nets': context['require_connected_supply_nets'],
        'electrical_netlist_unchanged': True,
        'warnings': warnings,
    }


def check_power_integrity(circuit: dict[str, Any], *,
                          diagram_context: str) -> list[str]:
    """Report missing semantic supply connections in netlist-oriented workflows.

    `power_terminals` or `power_unit_connections` stores pin->net mapping.
    This prototype cannot prove a real datasheet's complete pin coverage.
    """
    issues: list[str] = []
    if diagram_context not in ('engineering_schematic', 'spice_simulation'):
        return issues
    for c in circuit.get('components', []):
        if c.get('device_class') != 'independently_powered_ic':
            continue
        if diagram_context == 'spice_simulation' and not c.get('spice_model_requires_supply', True):
            continue
        nets = {**c.get('power_terminals', {}), **c.get('power_unit_connections', {})}
        if not nets:
            issues.append(f"{c.get('id', '?')}: required supply connections absent")
            continue
        for pin, net in nets.items():
            if not net or net not in circuit.get('nets', {}):
                issues.append(f"{c.get('id', '?')}: unresolved supply terminal {pin!r} -> {net!r}")
        # Checking completeness of required supply pins needs per-device model metadata.
        for pin in c.get('required_supply_pins', []):
            if pin not in nets:
                issues.append(f"{c.get('id', '?')}: required supply terminal {pin!r} not mapped")
    return issues
