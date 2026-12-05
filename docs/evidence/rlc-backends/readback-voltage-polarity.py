#!/usr/bin/env python3
"""Read V1 polarity mark placement from two exact historical SVGs, not from source."""
import hashlib
import json
import re
import xml.etree.ElementTree as ET
from decimal import Decimal as D
from pathlib import Path

HERE = Path(__file__).resolve().parent
SVG = '{http://www.w3.org/2000/svg}'
NUM = r'(-?(?:\d+(?:\.\d*)?|\.\d+))'
POINT = NUM + r'(?:\s+|(?=-))' + NUM
PINNED = {
    'circuitikz': 'a831818a2acc6d3416cb07500fafb0f9117c0835d7884acef056f4d298a21a1c',
    'schemdraw': '0cda9561b0b153a347e73d0e2d785bd04f3d8eaff2f3584113d96db9e763565c',
}


def unique(values, label):
    found = list(values)
    if len(found) != 1:
        raise ValueError(f'expected exactly one {label}')
    return found[0]


def summarize(left, middle, right, marks):
    def position(point):
        x, _ = point
        return {
            'anchor': point,
            'side_of_centre': 'left' if x < middle else 'right' if x > middle else 'centre',
            'inside_horizontal_span': left < x < right,
        }

    positive, negative = (position(point) for point in marks)
    return {
        'body_horizontal_span': (left, right),
        'positive': positive,
        'negative': negative,
        'matches_expected_pin_sides': (
            positive['side_of_centre'] == 'left' and negative['side_of_centre'] == 'right'
        ),
    }


def circuitikz(root):
    page = unique((el for el in root.findall(SVG + 'g') if el.get('id') == 'page1'), 'page1')
    circles = []
    cubic_segment = rf'C{POINT} {POINT} {POINT}'
    closed_cubic_path = re.compile(rf'M{POINT}(?:{cubic_segment}){{4}}Z')
    for path in page.findall(SVG + 'path'):
        contour = closed_cubic_path.fullmatch(path.get('d', ''))
        if contour is None or path.get('stroke-width') != '.797':
            continue
        nodes = [tuple(map(D, contour.groups()[:2]))]
        for cubic in contour[0].split('C')[1:]:
            node = re.search(rf'{POINT}$', cubic.rstrip('Z'))
            nodes.append(tuple(map(D, node.groups())))
        (middle, top), (left, ly), (bottom_x, bottom), (right, ry), last = nodes
        if bottom_x == middle and last == nodes[0] and ly == ry and top < ly < bottom and left < middle < right:
            circles.append((left, middle, right))
    left, middle, right = unique(circles, 'voltage-source circle')
    marks = []
    for sign in ('+', '−'):
        el = unique((t for t in page.findall(SVG + 'text') if ''.join(t.itertext()) == sign), 'polarity text')
        matrix = re.fullmatch(rf'matrix\(1 0 0 1 {NUM} {NUM}\)', el.get('transform', ''))
        if matrix is None or len(el):
            raise ValueError('unsupported polarity text position')
        dx, dy = map(D, matrix.groups())
        marks.append((D(el.attrib['x']) + dx, D(el.attrib['y']) + dy))
    return {'placement_measurement': 'translated-text-anchors', **summarize(left, middle, right, marks)}


def schemdraw(root):
    body = unique((el for el in root.findall(SVG + 'circle') if D(el.attrib['r']) == 18), 'voltage-source circle')
    middle, axis, radius = (D(body.attrib[name]) for name in ('cx', 'cy', 'r'))
    horizontal, vertical = [], []
    for el in root.findall(SVG + 'path'):
        line = re.fullmatch(rf'M {NUM},{NUM} L {NUM},{NUM}', el.get('d', ''))
        if not line:
            continue
        x, y, xx, yy = map(D, line.groups())
        if not all((u - middle)**2 + (v - axis)**2 < radius**2 for u, v in [(x, y), (xx, yy)]):
            continue
        centre = ((x + xx) / 2, (y + yy) / 2)
        if y == yy and x != xx:
            horizontal.append(centre)
        elif x == xx and y != yy:
            vertical.append(centre)
        else:
            raise ValueError('unexpected polarity stroke in voltage-source circle')
    positive = unique(horizontal, 'horizontal polarity stroke')
    unique((point for point in vertical if point == positive), 'centred positive vertical stroke')
    negative = unique((point for point in vertical if point != positive), 'separate negative vertical stroke')
    return {
        'placement_measurement': 'library-stroke-centres',
        **summarize(middle - radius, middle, middle + radius, [positive, negative]),
    }


def measure(backend, reader):
    with (HERE / f'{backend}.diagram.svg').open('rb') as stream:
        raw = stream.read(32 * 1024 + 1)
    digest = hashlib.sha256(raw).hexdigest()
    if digest != PINNED[backend]:
        raise ValueError('archive digest mismatch')
    return {'artifact_sha256': digest, **reader(ET.fromstring(raw))}


def report():
    return {
        'schema': 'rlc-voltage-polarity/1.0',
        'scope': 'archived-placement-only-no-electrical-or-standards-verdict',
        'symbol': 'V1',
        'circuitikz': measure('circuitikz', circuitikz),
        'schemdraw': measure('schemdraw', schemdraw),
    }


if __name__ == '__main__':
    print(json.dumps(report(), default=lambda value: format(value.normalize(), 'f'), indent=2))
