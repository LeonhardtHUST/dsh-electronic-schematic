#!/usr/bin/env python3
"""Regression for the archived-only extractor; never runs a backend."""
import json
import runpy
import tempfile
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path
from unittest.mock import patch

HERE = Path(__file__).resolve().parent
MODULE = runpy.run_path(str(HERE / 'readback-resistor-geometry.py'))
SVG = MODULE['SVG']
MEASURE = MODULE['measure']


class ArchiveReadback(unittest.TestCase):
    def test_fixed_artifacts_match_receipt(self):
        result = json.loads((HERE / 'resistor-geometry.json').read_text(encoding='utf8'))
        for backend in ('circuitikz', 'schemdraw'):
            with self.subTest(backend=backend):
                self.assertEqual(MEASURE(backend, MODULE[backend]), result[backend])
        self.assertNotEqual(result['circuitikz']['body_aspect_ratio'],
                            result['schemdraw']['body_aspect_ratio'])

    def test_altered_archive_refused_before_svg_parsing(self):
        with tempfile.TemporaryDirectory(prefix='schematic-resistor-geometry-') as scratch:
            path = Path(scratch) / 'schemdraw.diagram.svg'
            path.write_bytes((HERE / path.name).read_bytes() + b'\n')
            with patch.dict(MEASURE.__globals__, {'HERE': path.parent}):
                with self.assertRaisesRegex(ValueError, 'archive digest mismatch'):
                    MEASURE('schemdraw', lambda _root: self.fail('must not reach extraction'))

    def test_disconnected_lead_and_distorted_outline_refused(self):
        for backend, needle, mutation in [
            ('circuitikz', 'H20.2148M51.9648', 'H20.2147M51.9648'),
            ('schemdraw', 'L 90,77.4 L 90,95.4', 'L 90,78.4 L 90,95.4'),
        ]:
            with self.subTest(backend=backend):
                svg = (HERE / f'{backend}.diagram.svg').read_text(encoding='utf8')
                self.assertEqual(svg.count(needle), 1)
                root = ET.fromstring(svg.replace(needle, mutation))
                with self.assertRaises(ValueError):
                    MODULE[backend](root)

    def test_ambiguous_rectangle_refused(self):
        root = ET.fromstring((HERE / 'circuitikz.diagram.svg').read_bytes())
        page = root.find(f'{SVG}g[@id="page1"]')
        outline = next(el for el in page.findall(SVG + 'path') if el.get('d', '').endswith('H20.2148Z'))
        page.append(ET.fromstring(ET.tostring(outline)))
        with self.assertRaisesRegex(ValueError, 'precisely one'):
            MODULE['circuitikz'](root)


if __name__ == '__main__':
    unittest.main()
