#!/usr/bin/env python3
"""Read C1 geometry from two fixed historical SVGs; do not render or certify them."""
import hashlib
import json
import re
import xml.etree.ElementTree as ET
from decimal import Decimal as D
from pathlib import Path

HERE = Path(__file__).resolve().parent
SVG = '{http://www.w3.org/2000/svg}'
NUM = r'(-?(?:\d+(?:\.\d+)?|\.\d+))'
PINNED = {
    'circuitikz': 'a831818a2acc6d3416cb07500fafb0f9117c0835d7884acef056f4d298a21a1c',
    'schemdraw': '0cda9561b0b153a347e73d0e2d785bd04f3d8eaff2f3584113d96db9e763565c',
}


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def unique(items):
    found = list(items)
    require(len(found) == 1, 'expected one matching geometry in fixed artifact')
    return found[0]


def paths(parent, pattern):
    for el in parent.findall(SVG + 'path'):
        match = re.fullmatch(pattern, el.get('d', ''))
        if match:
            require('transform' not in el.attrib, 'unexpected path transform')
            yield el, tuple(map(D, match.groups()))


def summarize(plates, leads, stroke):
    left, top, bottom, right, top_r, bottom_r = plates
    outer_l, y_l, inner_l, inner_r, y_r, outer_r = leads
    require(outer_l < inner_l == left < right == inner_r < outer_r, 'lead/plate mismatch')
    require(top == top_r and bottom == bottom_r and top < bottom, 'unequal or empty plates')
    center_offset = y_l - (top + bottom) / 2
    # Report the small offset in the archived vector coordinates instead of
    # claiming exact centering or extrapolating a drafting tolerance.
    require(y_l == y_r and abs(center_offset) <= D('0.001'), 'leads not co-axial near plate centers')
    return {
        'lead_axis_offset_from_plate_midpoint': center_offset,
        'plates': [[[left, top], [left, bottom]], [[right, top], [right, bottom]]],
        'terminal_anchors': [[outer_l, y_l], [outer_r, y_r]],
        'plate_height': bottom - top,
        'plate_gap': right - left,
        'stroke': stroke,
    }


def circuitikz(root):
    page = unique(node for node in root.findall(SVG + 'g') if node.get('id') == 'page1')
    require('transform' not in page.attrib, 'unexpected page transform')
    point = NUM + r'(?: |(?=-))' + NUM
    p, plates = unique(paths(page, r'M' + point + 'V' + NUM + 'M' + point + 'V' + NUM))
    l, leads = unique((el, v) for el, v in paths(page, r'M' + point + 'H' + NUM + 'M' + point + 'H' + NUM)
                      if v[2] == plates[0] and v[3] == plates[3])
    return summarize(plates, leads, {'plates': D(p.attrib['stroke-width']), 'leads': D(l.attrib['stroke-width'])})


def schemdraw(root):
    point = NUM + ',' + NUM
    p, points = unique(paths(root, r' '.join([f'M {point} L {point}'] * 4)))
    (a, ay, li, ly, lt, top, lb, bottom, rt, top_r, rb, bottom_r, ri, ry, b, by) = points
    require(li == lt == lb and ri == rt == rb and ay == ly and ry == by, 'non-orthogonal plate or lead')
    stroke = D(re.search(r'(?:^|;)stroke-width:([^;]+);', p.attrib['style'])[1])
    return summarize((lt, top, bottom, rt, top_r, bottom_r), (a, ay, li, ri, by, b),
                     {'plates': stroke, 'leads': stroke})


def measure(backend, reader):
    with (HERE / f'{backend}.diagram.svg').open('rb') as stream:
        raw = stream.read(32 * 1024 + 1)
    digest = hashlib.sha256(raw).hexdigest()
    require(digest == PINNED[backend], 'archive digest mismatch')
    root = ET.fromstring(raw)
    require(root.tag == SVG + 'svg' and 'transform' not in root.attrib, 'unexpected SVG root')
    return {'artifact_sha256': digest, **reader(root)}


def report():
    return {
        'schema': 'rlc-capacitor-geometry/1.0',
        'scope': 'archived-SVG-user-units-no-standards-verdict',
        'symbol': 'C1',
        'circuitikz': measure('circuitikz', circuitikz),
        'schemdraw': measure('schemdraw', schemdraw),
    }


if __name__ == '__main__':
    print(json.dumps(report(), default=lambda value: format(value.normalize(), 'f'), indent=2))
