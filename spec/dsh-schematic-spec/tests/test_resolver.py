import unittest, sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'src'))
from resolver import load, resolve_profile, select_symbol

class PresetsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls): cls.standards,cls.presets=load()
    def test_default_basic_logic_ieee(self):
        self.assertEqual(select_symbol(self.standards,self.presets,'default','logic_basic.and')['system'],'IEEE')
    def test_default_gbt_passive(self):
        d=select_symbol(self.standards,self.presets,'default','passive.resistor')
        self.assertEqual(d['standard'],'GB/T 4728.4-2018')
    def test_default_gbt_analog(self):
        self.assertEqual(select_symbol(self.standards,self.presets,'default','analog.opamp')['system'],'GB/T')
    def test_seq_ieee(self):
        self.assertEqual(select_symbol(self.standards,self.presets,'default','logic_sequential.d_flip_flop')['system'],'IEEE')
    def test_iec(self):
        self.assertEqual(select_symbol(self.standards,self.presets,'iec-standard','logic_basic.and')['standard'],'IEC 60617:2026 DB')
    def test_override(self):
        value=select_symbol(self.standards,self.presets,'custom','passive.resistor',
           component_overrides={'passive.resistor':{'system':'IEEE','standard':'IEEE/ANSI 315-1975'}})
        self.assertEqual(value['system'],'IEEE')
    def test_audit_pending(self):
        self.assertEqual(select_symbol(self.standards,self.presets,'gbt-strict','logic_basic.and')['audit'],'pending-per-symbol')
    def test_unknown_rejected(self):
        with self.assertRaises(ValueError): select_symbol(self.standards,self.presets,'default','passive.foobar')

if __name__=='__main__': unittest.main()
