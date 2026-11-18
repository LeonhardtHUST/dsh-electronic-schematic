import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'src'))
from crossing_renderer import crossing_glyph

class RenderCrossingTest(unittest.TestCase):
    def test_default_junction(self):
        self.assertEqual(crossing_glyph('default',True)['glyph'],'junction_dot')
    def test_default_plain_crossover(self):
        self.assertEqual(crossing_glyph('default',False)['glyph'],'plain_cross')
    def test_strict_reject_custom_override(self):
        with self.assertRaises(ValueError): crossing_glyph('gbt-strict',False,historical_override='dot_bridge')
    def test_legacy_bridge(self):
        self.assertEqual(crossing_glyph('legacy-textbook',False,historical_override='dot_bridge')['glyph'],'jump_bridge')
    def test_custom_old_plain_connected(self):
        self.assertEqual(crossing_glyph('custom',True,historical_override='plain_bridge')['glyph'],'plain_cross')
    def test_T_disconnected_reject(self):
        with self.assertRaises(ValueError): crossing_glyph('default',False,geometry='T')

if __name__=='__main__': unittest.main()
