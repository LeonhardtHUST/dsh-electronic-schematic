import unittest, sys, json
from pathlib import Path
BASE=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(BASE/'src'))
from power_policy import (load_power_registry, resolve_power_presentation,
                          check_power_integrity)

class PowerPolicyTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls): cls.rules=load_power_registry()

    def test_digital_logic_hides_ic_supply_pins(self):
        d=resolve_power_presentation(self.rules,diagram_context='digital_logic',
                                     device_kind='logic_gate_ic')
        self.assertEqual(d['display']['supply_pins'],'hide')
        self.assertEqual(d['display']['supply_rails'],'hide')
        self.assertTrue(d['electrical_netlist_unchanged'])

    def test_analog_notes(self):
        d=resolve_power_presentation(self.rules,diagram_context='analog_analysis',
                                     device_kind='opamp')
        self.assertEqual(d['display']['hidden_power_annotation'],'show')

    def test_oc_od_pullup_separate_from_chip_power(self):
        d=resolve_power_presentation(self.rules,diagram_context='digital_logic',
                                     device_kind='od_gate_ic')
        self.assertEqual(d['display']['supply_pins'],'hide')
        self.assertEqual(d['display']['external_pullups'],'show')

    def test_user_can_hide_pullup_with_note(self):
        d=resolve_power_presentation(self.rules,diagram_context='digital_logic',
                                     device_kind='oc_gate_ic',user_settings={'external_pullups':'hide-with-note'})
        self.assertTrue(d['warnings'])

    def test_vref_independent_of_supply_pins(self):
        d=resolve_power_presentation(self.rules,diagram_context='mixed_signal',
                                     device_kind='adc')
        self.assertEqual(d['display']['supply_pins'],'hide')
        self.assertEqual(d['display']['reference_voltage_pins'],'show')

    def test_passive_no_fictitious_supply(self):
        d=resolve_power_presentation(self.rules,diagram_context='engineering_schematic',
                                     device_class='passive',device_kind='resistor')
        self.assertEqual(d['display']['supply_pins'],'not-applicable')

    def test_discrete_bjt_has_no_independent_supply_pins(self):
        d=resolve_power_presentation(self.rules,diagram_context='analog_analysis',
                                     device_class='signal_path_powered',device_kind='discrete_bjt')
        self.assertEqual(d['display']['supply_pins'],'not-applicable')
        self.assertEqual(d['display']['supply_rails'],'show')

    def test_engineering_requires_explicit_connections(self):
        ir=json.loads((BASE/'src/schematic_ir.example.json').read_text(encoding='utf-8'))
        self.assertEqual(check_power_integrity(ir,diagram_context='engineering_schematic'),[])
        ir['components'][0].pop('power_terminals')
        self.assertTrue(check_power_integrity(ir,diagram_context='engineering_schematic'))

    def test_spice_model_can_be_ideal(self):
        ir={'components':[{'id':'AMP1','device_class':'independently_powered_ic',
                           'spice_model_requires_supply':False}], 'nets':{}}
        self.assertEqual(check_power_integrity(ir,diagram_context='spice_simulation'),[])

    def test_invalid_control_rejected(self):
        with self.assertRaises(ValueError):
            resolve_power_presentation(self.rules,user_settings={'supply_pins':'not-a-mode'})

    def test_context_specific_override(self):
        d=resolve_power_presentation(self.rules,diagram_context='analog_analysis',
                                     device_kind='opamp',user_settings={'supply_pins':'show'},
                                     instance_overrides={'supply_pins':'hide'})
        self.assertEqual(d['display']['supply_pins'],'hide')

    def test_ac_small_signal_distinct(self):
        d=resolve_power_presentation(self.rules,diagram_context='ac_small_signal',
                                     device_class='signal_path_powered',device_kind='discrete_mosfet')
        self.assertTrue(any('derived' in s for s in d['warnings']))

if __name__=='__main__': unittest.main()
