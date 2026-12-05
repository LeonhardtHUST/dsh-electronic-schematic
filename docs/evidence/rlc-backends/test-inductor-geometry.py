#!/usr/bin/env python3
"""Read frozen SVGs and mutate only in-memory trees; never execute either renderer."""
import copy
import json
import runpy
import unittest
from decimal import Decimal as D
from pathlib import Path
from unittest.mock import patch
from xml.etree import ElementTree as ET

HERE = Path(__file__).resolve().parent
MODULE = runpy.run_path(str(HERE / 'readback-inductor-geometry.py'))
SVG = MODULE['SVG']


def root(backend):
    return ET.fromstring((HERE / f'{backend}.diagram.svg').read_bytes())


class InductorReadback(unittest.TestCase):
    def test_geometry_receipt_shares_artifact_digests_with_terminal_receipts(self):
        result = MODULE['report']()
        measured = json.loads(json.dumps(result, default=lambda v: format(v.normalize(), 'f')))
        stored = json.loads((HERE / 'inductor-geometry.json').read_text(encoding='utf-8'))
        self.assertEqual(measured, stored)
        for backend in ('circuitikz', 'schemdraw'):
            with self.subTest(backend=backend):
                labels = json.loads((HERE / f'{backend}.readback.json').read_text(encoding='utf-8'))
                self.assertEqual(labels['artifact_sha256'], result[backend]['artifact_sha256'])
                ends = [r for r in labels['terminals'] if r['component_id'] == 'L1']
                self.assertEqual([(r['terminal_id'], r['net_label']) for r in ends], [('1', 'VOUT'), ('2', 'GND')])
                if backend == 'schemdraw':
                    for terminal, anchor in zip(ends, result[backend]['lead_anchor_endpoints']):
                        self.assertEqual(D(str(terminal['dot_x'])), anchor[0])
                        self.assertLess(abs(D(str(terminal['dot_y'])) - anchor[1]), D('1e-12'))

    def test_winding_report_distinguishes_backtracking_from_adjacent_semicircles(self):
        result = MODULE['report'](winding=True)
        baseline = MODULE['report']()
        self.assertEqual(result['schema'], 'rlc-inductor-winding/1.0')
        for backend in ('circuitikz', 'schemdraw'):
            self.assertEqual(result[backend]['artifact_sha256'], baseline[backend]['artifact_sha256'])
        cubic = result['circuitikz']
        self.assertEqual((cubic['joins_above_axis'], cubic['joins_below_axis']), (5, 4))
        self.assertEqual(cubic['segments_with_net_x_backtrack'], 8)
        self.assertEqual(cubic['outline_axis_span'], D('24.6093'))
        semicircles = result['schemdraw']
        self.assertEqual((semicircles['arc_count'], semicircles['arc_rise']), (4, D('4.5')))
        self.assertEqual(semicircles['outline_axis_span'], D('36'))

    def test_winding_distinguishes_internal_join_changes_with_same_command_counts(self):
        drawing = root('circuitikz')
        page = next(g for g in drawing.findall(SVG + 'g') if g.get('id') == 'page1')
        outline = next(p for p in page.findall(SVG + 'path') if p.get('d', '').startswith('M23.7852 90.5154C'))
        baseline = MODULE['circuitikz'](drawing)
        before = MODULE['circuitikz'](drawing, winding=True)
        original = outline.attrib['d']
        altered = original.replace('29.5977 93.4924C', '29.5977 89.4924C', 1)
        self.assertNotEqual(altered, original)
        outline.set('d', altered)
        self.assertEqual(MODULE['circuitikz'](drawing), baseline)
        after = MODULE['circuitikz'](drawing, winding=True)
        self.assertEqual(after['joins_above_axis'], before['joins_above_axis'] + 1)
        self.assertEqual(after['joins_below_axis'], before['joins_below_axis'] - 1)

    def test_archive_digest_mismatch_stops_before_xml_parsing(self):
        with patch.dict(MODULE['PINNED'], {'circuitikz': '0' * 64}), patch.object(ET, 'fromstring') as parse:
            with self.assertRaisesRegex(ValueError, 'archive digest mismatch'):
                MODULE['report']()
            parse.assert_not_called()

    def test_schemdraw_rejects_a_different_arc_or_a_detached_lead(self):
        for before, after, reason in [
            ('M 63 172.8 a 4.5', 'M 64 172.8 a 4.5', 'arc sequence differs'),
            ('M 63 172.8 a 4.5 4.5', 'M 63 172.8 a 4.5 5.5', 'arc sequence differs'),
            ('L 54,172.8 M 90,172.8', 'L 53,172.8 M 90,172.8', 'lead pair reaching the arc endpoints'),
        ]:
            with self.subTest(before=before):
                drawing = root('schemdraw')
                el = next(p for p in drawing.findall(SVG + 'path') if before in p.get('d', ''))
                el.set('d', el.attrib['d'].replace(before, after, 1))
                with self.assertRaisesRegex(ValueError, reason):
                    MODULE['schemdraw'](drawing)

    def test_circuitikz_rejects_ambiguous_outline_and_wrong_lead_row(self):
        drawing = root('circuitikz')
        page = next(g for g in drawing.findall(SVG + 'g') if g.get('id') == 'page1')
        outline = next(p for p in page.findall(SVG + 'path') if p.get('d', '').startswith('M23.7852 90.5154C'))
        duplicate = copy.deepcopy(outline)
        page.append(duplicate)
        with self.assertRaisesRegex(ValueError, 'exactly one open cubic outline'):
            MODULE['circuitikz'](drawing)
        page.remove(duplicate)
        leads = next(p for p in page.findall(SVG + 'path') if '90.3554H24.1836' in p.get('d', ''))
        leads.set('d', leads.attrib['d'].replace('90.3554', '95.3554'))
        with self.assertRaisesRegex(ValueError, 'lead pair near cubic outline'):
            MODULE['circuitikz'](drawing)


if __name__ == '__main__':
    unittest.main()
