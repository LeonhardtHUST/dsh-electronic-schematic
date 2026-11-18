"""Fail-closed, deliberately limited ngspice netlist exporter (R, C, L, V, I).

An observed but ambiguous crossing blocks export. ICs, semiconductor models,
controlled sources, and hidden supplies demand explicit external model support.
This module does not invoke ngspice or claim a model is electrically complete.
"""
from __future__ import annotations
from typing import Any
from topology import extract_topology, validate_terminal_nets

KINDS = {'passive.resistor': 'R', 'passive.capacitor': 'C',
         'passive.inductor': 'L', 'energy.dc_voltage_source': 'V',
         'energy.dc_current_source': 'I'}


def export_netlist(doc: dict[str, Any]) -> str:
    observation = extract_topology(doc)
    issues = validate_terminal_nets(doc)
    if observation['ambiguous_crossings']:
        raise ValueError('unresolved crossings: ' + ', '.join(observation['ambiguous_crossings']))
    if issues:
        raise ValueError('IR errors: ' + '; '.join(issues))
    if doc.get('read_status') not in ('verified','author-confirmed','born-digital'):
        raise ValueError('image-to-netlist requires verified/author-confirmed connectivity')
    nets = doc.get('nets', {})
    if not nets:
        raise ValueError('no semantic nets defined')
    aliases = {}
    for net, meta in nets.items():
        aliases[net] = '0' if meta.get('spice_ground') is True else net
    if not any(x == '0' for x in aliases.values()):
        raise ValueError('no explicit SPICE reference ground declared')
    lines = ['* dsh-schematic generated from verified IR; models limited to R/C/L/V/I']
    for c in doc.get('components', []):
        kind = c.get('type')
        if kind not in KINDS:
            raise ValueError(f"unsupported component/model: {c.get('id')} type={kind}")
        expected = KINDS[kind]
        ref = c.get('id', '')
        if not ref.upper().startswith(expected):
            raise ValueError(f'{ref}: SPICE element ID must begin with {expected}')
        pins = c.get('terminals', {})
        if '1' not in pins or '2' not in pins:
            raise ValueError(f'{ref}: require ordered terminals 1, 2')
        n1, n2 = pins['1'],pins['2']
        if n1 not in aliases or n2 not in aliases:
            raise ValueError(f'{ref}: unresolved terminal')
        value = c.get('spice_value')
        if not isinstance(value,str) or not value or '\n' in value or '\r' in value:
            raise ValueError(f'{ref}: missing or malformed explicit spice_value')
        lines.append(f'{ref} {aliases[n1]} {aliases[n2]} {value}')
    lines.append('.end')
    return '\n'.join(lines) + '\n'
