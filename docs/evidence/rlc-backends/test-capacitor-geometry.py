#!/usr/bin/env python3
"""Run with python3 -B; parse fixed artifacts without executing either renderer."""
import json
import runpy
import unittest
from decimal import Decimal as D
from pathlib import Path

HERE = Path(__file__).resolve().parent
MODULE = runpy.run_path(str(HERE / 'readback-capacitor-geometry.py'))


class CapacitorReadback(unittest.TestCase):
    def test_receipt_and_terminal_observations_are_bound_to_same_artifacts(self):
        measured = json.loads(json.dumps(MODULE['report'](), default=lambda v: format(v.normalize(), 'f')))
        stored = json.loads((HERE / 'capacitor-geometry.json').read_text(encoding='utf-8'))
        self.assertEqual(measured, stored)
        for backend in ('circuitikz', 'schemdraw'):
            with self.subTest(backend=backend):
                labels = json.loads((HERE / f'{backend}.readback.json').read_text(encoding='utf-8'))
                self.assertEqual(labels['artifact_sha256'], measured[backend]['artifact_sha256'])
                ends = [r for r in labels['terminals'] if r['component_id'] == 'C1']
                self.assertEqual([(r['terminal_id'], r['net_label']) for r in ends], [('1', 'VOUT'), ('2', 'GND')])

    def test_archived_proportions_do_not_match_under_uniform_scaling(self):
        observed = MODULE['report']()
        ratios = {
            backend: (observed[backend]['plate_height'] / observed[backend]['plate_gap']).quantize(D('0.000001'))
            for backend in ('circuitikz', 'schemdraw')
        }
        # This comparison cancels the two artifacts' different user-unit scales.
        # No tolerance or required ratio is inferred from the standard figures.
        self.assertEqual(ratios, {'circuitikz': D('3.000063'), 'schemdraw': D('2.777778')})

    def test_strict_geometry_rejects_bridged_misaligned_or_unequal_segments(self):
        summary = MODULE['summarize']
        plates = (2, 0, 2, 4, 0, 2)
        leads = (0, 1, 2, 4, 1, 6)
        self.assertEqual(summary(tuple(map(D, plates)), tuple(map(D, leads)), {})['plate_gap'], 2)
        for p, l, reason in [
            (plates, (0, 1, 4, 4, 1, 6), 'lead/plate mismatch'),
            (plates, (0, D('1.02'), 2, 4, D('1.02'), 6), 'leads not co-axial'),
            ((2, 0, 2, 4, 0, 3), leads, 'unequal or empty plates'),
        ]:
            with self.subTest(reason=reason), self.assertRaisesRegex(ValueError, reason):
                summary(tuple(map(D, p)), tuple(map(D, l)), {})


if __name__ == '__main__':
    unittest.main()
