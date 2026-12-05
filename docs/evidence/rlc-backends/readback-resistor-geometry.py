#!/usr/bin/env python3
"""Measure R1 in two hash-pinned SVG artifacts. Not a general SVG or standards auditor."""
import hashlib
import json
import re
import xml.etree.ElementTree as ET
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

HERE = Path(__file__).resolve().parent
SVG = '{http://www.w3.org/2000/svg}'
NUM = r'([+-]?(?:\d+(?:\.\d+)?|\.\d+))'
POINT = NUM + r'(?:[ ,]+|(?=[+-]))' + NUM
COORD_PRECISION = Decimal('0.000001')
PINNED = {
    'circuitikz': 'a831818a2acc6d3416cb07500fafb0f9117c0835d7884acef056f4d298a21a1c',
    'schemdraw': '0cda9561b0b153a347e73d0e2d785bd04f3d8eaff2f3584113d96db9e763565c',
}


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def only(items):
    found = list(items)
    require(len(found) == 1, 'expected precisely one archived resistor element')
    return found[0]


def matches(parent, pattern):
    for element in parent.findall(SVG + 'path'):
        m = re.fullmatch(pattern, element.get('d', ''))
        if m:
            require('transform' not in element.attrib, 'unexpected path transform')
            yield element, tuple(map(Decimal, m.groups()))


def geometry(body, leads, stroke):
    x0, y0, x1, y1 = body
    a, ay, b, by = leads
    require(a < x0 < x1 < b and y0 < y1, 'invalid rectangle or terminal ordering')
    mid = (y0 + y1) / 2
    height = y1 - y0
    # Read-back tolerance in the archived coordinate system (serialization only).
    # This does not assert any electrical, drafting, or standard tolerance.
    require(
        abs(ay - by) <= COORD_PRECISION and abs(ay - mid) <= COORD_PRECISION,
        'leads not centered on body',
    )

    def out(n):
        return format(n.quantize(COORD_PRECISION, rounding=ROUND_HALF_UP).normalize(), 'f')

    return {
        'body_bbox': list(map(out, body)),
        'terminal_anchors': [[out(a), out(ay)], [out(b), out(by)]],
        'body_width': out(x1 - x0),
        'body_height': out(height),
        'body_aspect_ratio': out((x1 - x0) / height),
        'terminal_span': out(b - a),
        'left_lead_length': out(x0 - a),
        'right_lead_length': out(b - x1),
        'stroke': stroke,
    }


def circuitikz(root):
    page = only(node for node in root.findall(SVG + 'g') if node.get('id') == 'page1')
    require('transform' not in page.attrib, 'unexpected page transform')
    shapes = r'M' + POINT + 'H' + NUM + 'V' + NUM + 'H' + NUM + 'Z'
    shape, (left, top, right, bottom, close_x) = only(matches(page, shapes))
    require(left == close_x and shape.get('fill') == 'none', 'body not a closed outline rectangle')
    mid = (top + bottom) / 2
    segments = r'M' + POINT + 'H' + NUM + 'M' + POINT + 'H' + NUM
    lead, (a, ay, _touch_l, _touch_r, by, b) = only(
        (node, values) for node, values in matches(page, segments)
        if values[1] == mid and values[2] == left and values[3] == right
    )
    return geometry((left, top, right, bottom), (a, ay, b, by), {
        'body': str(Decimal(shape.attrib['stroke-width'])),
        'leads': str(Decimal(lead.attrib['stroke-width'])),
    })


def schemdraw(root):
    pattern = r'M ' + POINT + (r' L ' + POINT) * 6 + r' M ' + POINT + r' L ' + POINT
    shape, points = only(matches(root, pattern))
    (a, ay, left, join_y, left_top, top, right, right_top, right_bottom,
     bottom, left_bottom, bottom2, left_close, close_y, right_join, by, b, by2) = points
    require(
        left == left_top == left_bottom == left_close and right == right_bottom == right_join,
        'expected continuous rectangle x extents',
    )
    require(
        top == right_top and bottom == bottom2 and
        all(abs(y - join_y) <= COORD_PRECISION for y in (ay, close_y, by, by2)),
        'expected continuous rectangle and horizontal leads',
    )
    style = dict(field.split(':', 1) for field in shape.attrib['style'].split(';') if field)
    require(style.get('fill') == 'none', 'body not an outline rectangle')
    return geometry((left, top, right, bottom), (a, ay, b, by), {
        'body': str(Decimal(style['stroke-width'])),
        'leads': str(Decimal(style['stroke-width'])),
    })


def endpoint_markers(backend, root):
    """At already read R1 lead anchors, distinguish the two archive paint forms."""
    readers = {'circuitikz': circuitikz, 'schemdraw': schemdraw}
    require(backend in readers, 'unexpected backend')
    anchors = readers[backend](root)['terminal_anchors']
    for anchor in anchors:
        x, y = map(Decimal, anchor)
        if backend == 'schemdraw':
            marker = only(el for el in root.findall(SVG + 'circle')
                          if Decimal(el.attrib['cx']) == x and Decimal(el.attrib['cy']) == y)
            require('transform' not in marker.attrib and Decimal(marker.attrib['r']) == Decimal('2.7')
                    and ';fill:black;' in marker.attrib['style'], 'not a filled endpoint marker')
        else:
            page = only(node for node in root.findall(SVG + 'g') if node.get('id') == 'page1')
            curve = r'C' + r'(?:[ ,]+|(?=[+-]))'.join([POINT] * 3)
            candidate = r'M' + POINT + curve * 4 + 'Z'
            paths = []
            for node, values in matches(page, candidate):
                # Read only the four cardinal endpoints of this archive's cubic dot.
                right, bottom, left, top = [values[i:i+2] for i in (0, 6, 12, 18)]
                if bottom[0] == top[0] == x and right[1] == left[1] == y:
                    require(left[0] < x < right[0] and bottom[1] < y < top[1],
                            'unexpected endpoint marker geometry')
                    paths.append(node)
            filled = only(el for el in paths if el.get('fill') is None and 'style' not in el.attrib)
            stroke = only(el for el in paths if el.get('fill') == 'none' and el.get('stroke') == '#000')
            require(len(paths) == 2 and filled.attrib['d'] == stroke.attrib['d'],
                    'not a filled endpoint marker with matching outline')
    return {'terminal_anchors': anchors, 'paint': 'filled'}


def measure(backend, reader):
    path = HERE / f'{backend}.diagram.svg'
    with path.open('rb') as f:
        raw = f.read(32 * 1024 + 1)
    require(len(raw) <= 32 * 1024, 'oversized artifact')
    digest = hashlib.sha256(raw).hexdigest()
    require(digest == PINNED[backend], 'archive digest mismatch')
    root = ET.fromstring(raw)
    require(root.tag == SVG + 'svg' and 'transform' not in root.attrib, 'unexpected SVG root')
    return {'artifact_sha256': digest, **reader(root)}


if __name__ == '__main__':
    print(json.dumps({
        'schema': 'rlc-resistor-geometry/1.0',
        'scope': 'archived-SVG-user-units-no-standards-verdict',
        'symbol': 'R1',
        'circuitikz': measure('circuitikz', circuitikz),
        'schemdraw': measure('schemdraw', schemdraw),
    }, indent=2))
