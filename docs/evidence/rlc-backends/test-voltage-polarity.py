#!/usr/bin/env python3
"""Verify the two V1 artifacts and mutate only in-memory SVG copies."""
import json
import runpy
import unittest
from decimal import Decimal as D
from pathlib import Path
from unittest.mock import patch
from xml.etree import ElementTree as ET

HERE = Path(__file__).resolve().parent
AUDIT = runpy.run_path(str(HERE / 'readback-voltage-polarity.py'))
SVG = AUDIT['SVG']


def root(backend):
    return ET.fromstring((HERE / f'{backend}.diagram.svg').read_bytes())


class Polarity(unittest.TestCase):
    def test_frozen_position_receipt_matches_svg_and_net_label_archive_digests(self):
        result = AUDIT['report']()
        serialized = json.dumps(result, default=lambda value: format(value.normalize(), 'f'))
        self.assertEqual(json.loads(serialized), json.loads((HERE / 'voltage-polarity.json').read_text(encoding='utf-8')))
        for backend in ('circuitikz', 'schemdraw'):
            labels = json.loads((HERE / f'{backend}.readback.json').read_text(encoding='utf-8'))
            self.assertEqual(result[backend]['artifact_sha256'], labels['artifact_sha256'])
            observed = [(t['terminal_id'], t['net_label']) for t in labels['terminals'] if t['component_id'] == 'V1']
            self.assertEqual(observed, [('1', 'VIN'), ('2', 'GND')])
        self.assertFalse(result['circuitikz']['matches_expected_pin_sides'])
        self.assertTrue(result['schemdraw']['matches_expected_pin_sides'])

    def test_placement_follows_effective_text_anchor_not_a_hardcoded_side(self):
        drawing = root('circuitikz')
        plus = next(t for t in drawing.iter(SVG + 'text') if ''.join(t.itertext()) == '+')
        plus.set('transform', 'matrix(1 0 0 1 30 -4.35)')
        observed = AUDIT['circuitikz'](drawing)
        self.assertEqual(observed['positive']['anchor'], (D('9.395474'), D('-50.059601')))
        self.assertTrue(observed['matches_expected_pin_sides'])
        self.assertFalse(observed['positive']['inside_horizontal_span'])

    def test_missing_library_stroke_is_not_a_complete_positive_mark(self):
        drawing = root('schemdraw')
        stroke = next(p for p in drawing.findall(SVG + 'path') if p.get('d', '').startswith('M 59.4,-0.0 L 66.6,'))
        drawing.remove(stroke)
        with self.assertRaisesRegex(ValueError, 'expected exactly one horizontal polarity stroke'):
            AUDIT['schemdraw'](drawing)

    def test_archive_mismatch_does_not_enter_svg_parser(self):
        with patch.dict(AUDIT['PINNED'], {'circuitikz': '0' * 64}), patch.object(ET, 'fromstring') as parse:
            with self.assertRaisesRegex(ValueError, 'archive digest mismatch'):
                AUDIT['report']()
            parse.assert_not_called()


if __name__ == '__main__':
    unittest.main()
