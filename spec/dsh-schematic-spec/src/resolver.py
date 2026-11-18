"""Minimal pure preset resolver (implementation prototype, not a DSH runtime plugin)."""
from __future__ import annotations
from copy import deepcopy
from pathlib import Path
import yaml

BASE = Path(__file__).resolve().parents[1]

def load():
    standards = yaml.safe_load((BASE / 'registry/standards.yaml').read_text(encoding='utf-8'))
    presets = yaml.safe_load((BASE / 'registry/presets.yaml').read_text(encoding='utf-8'))
    return standards, presets

def resolve_profile(presets, name: str):
    table = presets['presets']
    visited = set()
    def walk(p):
        if p in visited: raise ValueError(f'cyclic inheritance: {p}')
        if p not in table: raise KeyError(f'unknown preset: {p}')
        visited.add(p)
        current = deepcopy(table[p])
        if 'extends' not in current: return current
        parent = walk(current.pop('extends'))
        parent.update({k:v for k,v in current.items() if k not in ('categories','components')})
        for key in ('categories','components'):
            parent[key] = {**parent.get(key,{}), **current.get(key,{})}
        return parent
    return walk(name)

def select_symbol(standards, presets, preset: str, element: str, component_overrides=None, category_overrides=None):
    """Return source reference and audit state; never pretend to know a specific glyph ID."""
    category, sep, component = element.partition('.')
    if not sep: raise ValueError('expected category.component')
    profile = resolve_profile(presets, preset)
    sys = profile['system_default']
    from_profile = profile.get('categories',{}).get(category,{})
    from_custom_cat = (category_overrides or {}).get(category,{})
    from_profile_comp = profile.get('components',{}).get(element,{})
    from_custom_comp = (component_overrides or {}).get(element,{})
    override = {**from_profile,**from_custom_cat,**from_profile_comp,**from_custom_comp}
    sys = override.get('system',sys)
    source_category = standards['systems'].get(sys,{}).get('categories',{}).get(category)
    if source_category is None: raise ValueError(f'category {category} missing from {sys} registry')
    if component not in source_category['components']:
        raise ValueError(f'component {element} missing from {sys} registry')
    ref=override.get('standard',source_category['standards'][0])
    if ref not in source_category['standards']:
        raise ValueError(f'{ref} is not declared as a {category} source for {sys}')
    return dict(element=element, system=sys, standard=ref,
                style=override.get('style','default'), audit=source_category['glyph_audit'],
                compliance=profile['compliance'])

if __name__ == '__main__':
    s,p=load()
    for e in ['logic_basic.and','passive.resistor','semiconductor.mosfet_n','analog.opamp']:
        print(select_symbol(s,p,'default',e))
