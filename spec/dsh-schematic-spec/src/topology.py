"""Build evidence-grounded wire connectivity; no geometric X is auto-connected.

`wires` are visually continuous conductor traces; each has optional `pins`
(e.g. 'R1.1') and `labels` (e.g. 'GND'). Intersections are separate events.
A crossing can join wire paths only when its resolution is 'connected'.
Uncertain crossings are never united. Conflicting net labels are reported.
"""
from __future__ import annotations
from collections import defaultdict
from typing import Any

class UnionFind:
    def __init__(self, items):
        self.parent = {x:x for x in items}
    def find(self, x):
        p = self.parent[x]
        if p != x:
            self.parent[x] = self.find(p)
        return self.parent[x]
    def union(self, x, y):
        x, y = self.find(x), self.find(y)
        if x != y: self.parent[y] = x


def extract_topology(doc: dict[str, Any]) -> dict[str, Any]:
    """Return inferred connected groups, ambiguity report and contradictions.

    Nets assigned to component pins elsewhere in the IR are an *interpretation*
    and must be cross-checked against these image-derived groups.
    """
    wires = doc.get('observations', {}).get('wires', [])
    crossings = doc.get('observations', {}).get('crossings', [])
    names = [w['id'] for w in wires]
    if len(names) != len(set(names)):
        raise ValueError('duplicate wire trace id')
    uf = UnionFind(names)
    issues = []
    ambiguous = []
    label_owner = {}
    pin_owner = {}
    for w in wires:
        for label in w.get('net_labels', []):
            # Labels in distinct scopes/domains must not be silently connected.
            label_key = (w.get('label_scope', 'sheet'), label)
            if label_key in label_owner:
                uf.union(w['id'], label_owner[label_key])
            label_owner[label_key] = w['id']
        for pin in w.get('pins', []):
            if pin in pin_owner:
                uf.union(w['id'], pin_owner[pin])
            pin_owner[pin] = w['id']
    for cross in crossings:
        a, b = cross.get('wire_a'), cross.get('wire_b')
        if a not in uf.parent or b not in uf.parent:
            raise ValueError(f"crossing {cross.get('id','?')}: references unknown wires")
        if cross.get('resolution') not in ('connected','disconnected','ambiguous'):
            raise ValueError(f"crossing {cross.get('id','?')}: invalid resolution")
        if cross['resolution'] == 'connected':
            uf.union(a,b)
        elif cross['resolution'] == 'ambiguous':
            ambiguous.append(cross['id'])
    groups = defaultdict(lambda: {'wires':[], 'pins':set(), 'net_labels':set()})
    for w in wires:
        g = groups[uf.find(w['id'])]
        g['wires'].append(w['id'])
        g['pins'].update(w.get('pins', []))
        g['net_labels'].update(w.get('net_labels', []))
    result = []
    for g in groups.values():
        if len(g['net_labels']) > 1:
            issues.append('conflicting net labels on same group: ' + ', '.join(sorted(g['net_labels'])))
        result.append({'wires':sorted(g['wires']), 'pins':sorted(g['pins']),
                       'net_labels':sorted(g['net_labels'])})
    result.sort(key=lambda x:x['wires'][0])
    return {'groups':result, 'ambiguous_crossings':sorted(ambiguous),
            'issues':issues, 'safe_for_full_netlist':not ambiguous and not issues}


def validate_terminal_nets(doc: dict[str, Any]) -> list[str]:
    """Validate semantic component/pin/net assignments, when supplied."""
    issues = []
    ids = set()
    nets = set(doc.get('nets', {}))
    for c in doc.get('components', []):
        cid = c.get('id')
        if cid in ids:
            issues.append(f'duplicate component id: {cid}')
        ids.add(cid)
        for pin, net in {**c.get('terminals', {}), **c.get('power_terminals', {})}.items():
            if net is not None and net not in nets:
                issues.append(f'{cid}.{pin}: undeclared net {net}')
    # Contradictions: a wire group contains pins explicitly assigned to
    # incompatible named nets. This check is only possible with observed wires.
    try:
        topology = extract_topology(doc)
    except ValueError as e:
        return issues + [str(e)]
    pin_nets = {}
    for c in doc.get('components', []):
        for pin, net in {**c.get('terminals', {}), **c.get('power_terminals', {})}.items():
            pin_nets[f"{c['id']}.{pin}"] = net
    for g in topology['groups']:
        named = set(g['net_labels'])
        assigned = {pin_nets[p] for p in g['pins'] if p in pin_nets and pin_nets[p] is not None}
        if len(assigned | named) > 1:
            issues.append(f"semantic nets conflict in {g['wires']}: {sorted(assigned | named)}")
    return issues + topology['issues']
