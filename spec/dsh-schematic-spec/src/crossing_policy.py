"""Evidence-based schematic crossing interpretation.

Three historic rendering conventions:
  1 dot/plain: connected X -> dot; unconnected X -> plain crossing
  2 dot/bridge: connected X -> dot; unconnected X -> bridge
  3 plain/bridge: connected X -> plain; unconnected X -> bridge

Standards constrain output; decoding input never forces a drawing preset.
All decisions require evidence, and a bare X can remain unresolved.
"""
from __future__ import annotations
from collections import Counter
from typing import Any

CONVENTIONS = ('dot_plain', 'dot_bridge', 'plain_bridge', 'unknown', 'mixed')
RESOLUTIONS = ('connected', 'disconnected', 'ambiguous')


def infer_convention(crossings: list[dict[str, Any]]) -> dict[str, Any]:
    """Infer plausible convention from *unambiguous* marks in a diagram/region.

    Presence of bridge alone never distinguishes dot_bridge and plain_bridge.
    A dot may indicate either dot_* style; bare crossings are not evidence
    for which style is used until independently grounded.
    """
    xs = [x for x in crossings if x.get('geometry', 'X') == 'X']
    dots = sum(x.get('dot') == 'present' for x in xs)
    bridges = sum(x.get('bridge') == 'present' for x in xs)
    if dots and bridges:
        return {'convention': 'dot_bridge', 'certainty': 'suggestive',
                'candidates': ['dot_bridge', 'mixed'], 'evidence': {'dots': dots, 'bridges': bridges}}
    if dots:
        return {'convention': 'unknown', 'certainty': 'insufficient',
                'candidates': ['dot_plain', 'dot_bridge', 'mixed'], 'evidence': {'dots': dots, 'bridges': bridges}}
    if bridges:
        return {'convention': 'unknown', 'certainty': 'insufficient',
                'candidates': ['dot_bridge', 'plain_bridge', 'mixed'], 'evidence': {'dots': dots, 'bridges': bridges}}
    return {'convention': 'unknown', 'certainty': 'insufficient',
            'candidates': list(CONVENTIONS[:3]) + ['mixed'], 'evidence': {'dots': 0, 'bridges': 0}}


def resolve_crossing(event: dict[str, Any], *, convention: str = 'unknown',
                     convention_verified: bool = False) -> dict[str, Any]:
    """Resolve an observed crossing, preserving ambiguities and reasons.

    `convention_verified` means an explicit per-document legend, ground-truth
    provenance, or human confirmation. No image-only inference is verified.
    """
    if convention not in CONVENTIONS:
        raise ValueError(f'unsupported convention: {convention}')
    xy = event.get('id', '?')
    geom = event.get('geometry', 'X')
    dot = event.get('dot', 'unknown')
    bridge = event.get('bridge', 'unknown')
    if dot not in ('present', 'absent', 'unknown') or bridge not in ('present', 'absent', 'unknown'):
        raise ValueError('invalid observed mark')
    if geom not in ('X', 'T', 'collinear', 'other'):
        raise ValueError('unknown crossing geometry')

    def result(kind, why, strength):
        return {'id': xy, 'resolution': kind, 'reason': why, 'evidence_strength': strength}

    if dot == 'present' and bridge == 'present':
        return result('ambiguous', 'conflicting dot and bridge observations', 'conflict')
    if bridge == 'present':
        return result('disconnected', 'visible conductor overpass bridge', 'direct')
    if dot == 'present':
        return result('connected', 'visible junction dot', 'direct')
    if geom == 'T' and event.get('endpoint_touches_other_wire') is True and bridge == 'absent':
        return result('connected', 'clear T-intersection with contacting endpoint', 'geometric')
    if geom != 'X':
        return result('ambiguous', 'insufficient geometry and connection evidence', 'insufficient')
    if dot == 'absent' and bridge == 'absent':
        if convention == 'dot_plain' and convention_verified:
            return result('disconnected', 'plain crossing per verified dot/plain convention', 'convention')
        if convention == 'dot_bridge' and convention_verified:
            return result('ambiguous', 'unmarked X unspecified by verified dot/bridge convention', 'conflict')
        if convention == 'plain_bridge' and convention_verified:
            return result('connected', 'plain crossing per verified bridge-based convention', 'convention')
        return result('ambiguous', 'bare X may be connected or unconnected; convention unverified', 'insufficient')
    return result('ambiguous', 'dot/bridge occlusion or insufficient image detail', 'insufficient')


def resolve_events(events: list[dict[str, Any]], *, convention: str = 'unknown',
                   convention_verified: bool = False) -> list[dict[str, Any]]:
    return [resolve_crossing(e, convention=convention,
                             convention_verified=convention_verified) for e in events]
