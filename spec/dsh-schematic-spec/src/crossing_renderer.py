"""Crossing presentation profile: standards control strict output, opt-in legacy modes.

Returns abstract glyph instructions for backends; not a vector renderer.
No claim of audited IEEE/IEC/GB/T compliance is implied by the mapping.
"""
from __future__ import annotations

STRICT_PRESETS = {'gbt-strict', 'iec-standard', 'ieee-classic', 'default'}
LEGACY_PRESETS = {'custom', 'legacy-textbook'}
HISTORICAL = {
    'dot_plain': {'connected':'junction_dot', 'disconnected':'plain_cross'},
    'dot_bridge': {'connected':'junction_dot', 'disconnected':'jump_bridge'},
    'plain_bridge': {'connected':'plain_cross', 'disconnected':'jump_bridge'},
}


def crossing_glyph(preset: str, connected: bool, *,
                   historical_override: str | None = None,
                   geometry: str = 'X') -> dict:
    if preset not in STRICT_PRESETS | LEGACY_PRESETS:
        raise ValueError('unknown preset')
    if geometry not in ('X','T'):
        raise ValueError('unsupported geometry')
    if historical_override is not None and preset not in LEGACY_PRESETS:
        raise ValueError('historical crossing override only available in Custom/Legacy textbook')
    if historical_override is not None and historical_override not in HISTORICAL:
        raise ValueError('unknown historical crossing option')
    mode = historical_override or 'dot_plain'
    if geometry == 'T' and not connected:
        raise ValueError('a disconnection at a T touch needs a visible gap or re-route; unsupported')
    glyph = HISTORICAL[mode]['connected' if connected else 'disconnected']
    return {'glyph':glyph, 'profile':mode if historical_override else 'standard_profile',
            'claim_strict_compliance':False,
            'requires_standards_audit':True}
