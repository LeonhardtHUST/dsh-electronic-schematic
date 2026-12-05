#!/usr/bin/env python3
"""Measure L1 in two byte-pinned SVGs. Does not run a backend or infer connectivity."""
import argparse
import hashlib
import json
import re
import xml.etree.ElementTree as ET
from decimal import Decimal as D
from pathlib import Path

HERE = Path(__file__).resolve().parent
SVG = '{http://www.w3.org/2000/svg}'
NUM = r'(-?(?:\d+(?:\.\d+)?|\.\d+))'
POINT = NUM + r'(?: |(?=-))' + NUM
PINNED = {
    'circuitikz': 'a831818a2acc6d3416cb07500fafb0f9117c0835d7884acef056f4d298a21a1c',
    'schemdraw': '0cda9561b0b153a347e73d0e2d785bd04f3d8eaff2f3584113d96db9e763565c',
}


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def unique(items, label):
    found = list(items)
    require(len(found) == 1, f'expected exactly one {label} in fixed artifact')
    return found[0]


def paths(parent, pattern):
    for el in parent.findall(SVG + 'path'):
        match = re.fullmatch(pattern, el.get('d', ''))
        if match:
            require('transform' not in el.attrib, 'unexpected path transform')
            yield el, match


def sample(body_start, body_end, leads, *, shape, stroke):
    left_outer, left_inner, right_inner, right_outer = leads
    require(left_outer[0] < left_inner[0] < right_inner[0] < right_outer[0], 'invalid lead order')
    return {
        'shape': shape,
        'outline_axis_endpoints': [body_start, body_end],
        'lead_anchor_endpoints': [left_outer, right_outer],
        'lead_joint_offsets_outline_minus_lead': [
            tuple(a - b for a, b in zip(body, inner))
            for body, inner in [(body_start, left_inner), (body_end, right_inner)]
        ],
        'stroke': stroke,
    }


def circuitikz(root, *, winding=False):
    page = unique((g for g in root.findall(SVG + 'g') if g.get('id') == 'page1'), 'page1')
    require('transform' not in page.attrib, 'unexpected page transform')
    segment = rf'(?:C{POINT} {POINT} {POINT}|S{POINT} {POINT})'
    el, outline = unique(paths(page, rf'M{POINT}({segment}+)'), 'open cubic outline')
    left, y0 = map(D, outline.groups()[:2])
    end = re.search(rf'{POINT}$', outline[3])
    right, y1 = map(D, end.groups())
    require(left < right and y0 == y1, 'unexpected outline endpoints')

    def matching_leads():
        for node, match in paths(page, rf'M{POINT}H{NUM}M{POINT}H{NUM}'):
            a, ly, b, c, ry, d = map(D, match.groups())
            # Select the lead pair by proximity, without claiming that the
            # centerlines actually touch. The signed offsets are the evidence.
            if ly == ry and abs(ly - y0) < 1 and abs(b - left) < 1 and abs(c - right) < 1:
                yield node, ((a, ly), (b, ly), (c, ry), (d, ry))

    lead, ends = unique(matching_leads(), 'lead pair near cubic outline')
    commands = outline[3]
    if winding:
        # Measure command joins, not extrema along a cubic or a turn count.
        # SVG y increases downwards. A decrease in x between joins certifies
        # backtracking, regardless of what the intervening control points do.
        joins = [(left, y0)]
        for command in re.split(r'(?=[CS])', commands)[1:]:
            join = re.search(rf'{POINT}$', command)
            joins.append(tuple(map(D, join.groups())))
        return {
            'measurement': 'cubic-command-joins',
            'joins_above_axis': sum(y < y0 for _, y in joins),
            'joins_below_axis': sum(y > y0 for _, y in joins),
            'segments_with_net_x_backtrack': sum(b[0] < a[0] for a, b in zip(joins, joins[1:])),
            'outline_axis_span': right - left,
        }
    return sample(
        (left, y0), (right, y1), ends,
        shape={'family': 'cubic-bezier', 'cubic_segments': commands.count('C'),
               'smooth_cubic_segments': commands.count('S')},
        stroke={'outline': D(el.attrib['stroke-width']), 'leads': D(lead.attrib['stroke-width'])},
    )


def schemdraw(root, *, winding=False):
    arcs = sorted(
        [(tuple(map(D, match.groups())), el) for el, match in
         paths(root, rf'M {NUM} {NUM} a {NUM} {NUM} 0 1 1 {NUM} 0')],
        key=lambda arc: arc[0][0],
    )
    require(len(arcs) == 4, 'expected four arcs in fixed artifact')
    (left, y, radius, _, span), _ = arcs[0]
    require(radius > 0 and span == 2 * radius, 'expected semicircle diameter')
    for index, ((x, yy, rx, ry, dx), _) in enumerate(arcs):
        require(x == left + index * span and yy == y and rx == ry == radius and dx == span,
                'arc sequence differs in radius, alignment or spacing')
    right = left + len(arcs) * span
    point = NUM + ',' + NUM
    lead, match = unique(
        ((el, m) for el, m in paths(root, f'M {point} L {point} M {point} L {point}')
         if tuple(map(D, m.groups()[2:6])) == (left, y, right, y)),
        'lead pair reaching the arc endpoints',
    )
    coordinates = tuple(map(D, match.groups()))
    ends = tuple(zip(coordinates[::2], coordinates[1::2]))
    require(all(abs(py - y) <= D('0.000000000001') for _, py in ends), 'leads not on arc axis')

    def width(el):
        return D(re.search(r'(?:^|;)stroke-width:([^;]+);', el.attrib['style'])[1])

    widths = {width(el) for _, el in arcs}
    require(len(widths) == 1, 'arc stroke widths differ')
    if winding:
        return {
            'measurement': 'adjacent-svg-semicircles',
            'arc_count': len(arcs),
            'arc_rise': radius,
            'outline_axis_span': right - left,
        }
    return sample(
        (left, y), (right, y), ends,
        shape={'family': 'semicircles', 'arc_count': len(arcs), 'radius': radius, 'diameter': span},
        stroke={'outline': widths.pop(), 'leads': width(lead)},
    )


def measure(backend, reader, *, winding=False):
    with (HERE / f'{backend}.diagram.svg').open('rb') as stream:
        raw = stream.read(32 * 1024 + 1)
    digest = hashlib.sha256(raw).hexdigest()
    require(digest == PINNED[backend], 'archive digest mismatch')
    root = ET.fromstring(raw)
    require(root.tag == SVG + 'svg' and 'transform' not in root.attrib, 'unexpected SVG root')
    return {'artifact_sha256': digest, **reader(root, winding=winding)}


def report(*, winding=False):
    return {
        'schema': 'rlc-inductor-winding/1.0' if winding else 'rlc-inductor-geometry/1.0',
        'scope': 'archived-SVG-user-units-no-standards-verdict',
        'symbol': 'L1',
        'circuitikz': measure('circuitikz', circuitikz, winding=winding),
        'schemdraw': measure('schemdraw', schemdraw, winding=winding),
    }


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--winding', action='store_true', help='read winding geometry separately')
    args = parser.parse_args()
    print(json.dumps(report(winding=args.winding), default=lambda value: format(value.normalize(), 'f'), indent=2))
