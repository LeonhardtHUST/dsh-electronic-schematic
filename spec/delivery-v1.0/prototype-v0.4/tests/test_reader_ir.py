import json
from pathlib import Path
import unittest
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'src'))
from crossing_policy import infer_convention, resolve_crossing
from topology import extract_topology, validate_terminal_nets
from spice_export import export_netlist

BASE = Path(__file__).resolve().parents[1]

def load(name): return json.loads((BASE/'examples'/name).read_text(encoding='utf-8'))

def x(**kw):
    return {'id':'x1', 'wire_a':'w1', 'wire_b':'w2', 'geometry':'X',
            'dot':'absent', 'bridge':'absent', **kw}

class CrossingsTest(unittest.TestCase):
    def test_dot_connected(self):
        self.assertEqual(resolve_crossing(x(dot='present'))['resolution'],'connected')
    def test_bridge_disconnected(self):
        self.assertEqual(resolve_crossing(x(bridge='present'))['resolution'],'disconnected')
    def test_unmarked_unknown(self):
        self.assertEqual(resolve_crossing(x())['resolution'],'ambiguous')
    def test_unmarked_verified_dot_plain(self):
        self.assertEqual(resolve_crossing(x(), convention='dot_plain', convention_verified=True)['resolution'],'disconnected')
    def test_unmarked_verified_dot_bridge(self):
        self.assertEqual(resolve_crossing(x(), convention='dot_bridge', convention_verified=True)['resolution'],'ambiguous')
    def test_unmarked_verified_plain_bridge(self):
        self.assertEqual(resolve_crossing(x(), convention='plain_bridge', convention_verified=True)['resolution'],'connected')
    def test_unmarked_inferred_plain_bridge_must_remain_unknown(self):
        self.assertEqual(resolve_crossing(x(), convention='plain_bridge', convention_verified=False)['resolution'],'ambiguous')
    def test_conflicting_mark(self):
        self.assertEqual(resolve_crossing(x(dot='present',bridge='present'))['resolution'],'ambiguous')
    def test_T_touch(self):
        self.assertEqual(resolve_crossing(x(geometry='T', endpoint_touches_other_wire=True))['resolution'],'connected')
    def test_bridge_alone_insufficient_to_infer_scheme3(self):
        v=infer_convention([x(bridge='present')])
        self.assertEqual(v['convention'],'unknown')
        self.assertIn('plain_bridge', v['candidates'])
    def test_dot_bridge_suggestive_only(self):
        v=infer_convention([x(dot='present'),x(id='x2',bridge='present')])
        self.assertEqual(v['convention'],'dot_bridge')
        self.assertEqual(v['certainty'],'suggestive')

class TopologyTest(unittest.TestCase):
    def test_ambiguous_not_connected(self):
        doc=load('ambiguous-crossing.ir.json')
        v=extract_topology(doc)
        self.assertEqual(len(v['groups']),2)
        self.assertFalse(v['safe_for_full_netlist'])
        self.assertEqual(v['ambiguous_crossings'],['x1'])
    def test_connected_merges(self):
        doc=load('ambiguous-crossing.ir.json')
        doc['observations']['crossings'][0]['resolution']='connected'
        v=extract_topology(doc)
        self.assertEqual(len(v['groups']),1)
        self.assertFalse(v['issues'])
        self.assertTrue(v['safe_for_full_netlist'])
    def test_disconnected_keeps_separate(self):
        doc=load('ambiguous-crossing.ir.json')
        doc['observations']['crossings'][0]['resolution']='disconnected'
        self.assertEqual(len(extract_topology(doc)['groups']),2)
    def test_same_label_merges(self):
        doc=load('ambiguous-crossing.ir.json')
        doc['observations']['crossings']=[]
        for w in doc['observations']['wires']: w['net_labels']=['COMMON']
        v=extract_topology(doc)
        self.assertEqual(len(v['groups']),1)
    def test_different_label_scopes_do_not_merge(self):
        doc=load('ambiguous-crossing.ir.json')
        doc['observations']['crossings']=[]
        doc['observations']['wires'][0].update(net_labels=['X'],label_scope='sheet1')
        doc['observations']['wires'][1].update(net_labels=['X'],label_scope='sheet2')
        self.assertEqual(len(extract_topology(doc)['groups']),2)
    def test_conflicting_labels(self):
        doc=load('ambiguous-crossing.ir.json')
        doc['observations']['crossings'][0]['resolution']='connected'
        doc['observations']['wires'][0]['net_labels']=['VCC']
        doc['observations']['wires'][1]['net_labels']=['GND']
        self.assertTrue(extract_topology(doc)['issues'])
    def test_unknown_wire_error(self):
        doc=load('ambiguous-crossing.ir.json')
        doc['observations']['crossings'][0]['wire_b']='ghost'
        with self.assertRaises(ValueError): extract_topology(doc)
    def test_semantic_conflict(self):
        doc=load('ambiguous-crossing.ir.json')
        doc['observations']['crossings'][0]['resolution']='connected'
        self.assertTrue(validate_terminal_nets(doc))

class ExportTest(unittest.TestCase):
    def test_rc_spice(self):
        out=export_netlist(load('rc-verified.ir.json'))
        self.assertIn('R1 VIN VOUT 1k',out)
        self.assertIn('C1 VOUT 0 1u',out)
        self.assertIn('V1 VIN 0 DC 5',out)
        self.assertTrue(out.endswith('.end\n'))
    def test_reject_ambiguous(self):
        doc=load('ambiguous-crossing.ir.json')
        doc['read_status']='verified'
        with self.assertRaisesRegex(ValueError,'unresolved crossings'): export_netlist(doc)
    def test_reject_unverified_image(self):
        doc=load('rc-verified.ir.json')
        doc['read_status']='provisional'
        with self.assertRaisesRegex(ValueError,'verified'): export_netlist(doc)
    def test_reject_unsupported_ic(self):
        doc=load('rc-verified.ir.json')
        doc['components'].append({'id':'U1','type':'analog.opamp','terminals':{}})
        with self.assertRaisesRegex(ValueError,'unsupported component'): export_netlist(doc)
    def test_reject_no_ground(self):
        doc=load('rc-verified.ir.json')
        doc['nets']['GND'].pop('spice_ground')
        with self.assertRaisesRegex(ValueError,'ground'): export_netlist(doc)

class SchemaTest(unittest.TestCase):
    def test_schema_valid(self):
        from jsonschema import Draft202012Validator
        schema=json.loads((BASE/'schema'/'schematic-ir.schema.json').read_text(encoding='utf-8'))
        Draft202012Validator.check_schema(schema)
        validator=Draft202012Validator(schema)
        for name in ('rc-verified.ir.json', 'ambiguous-crossing.ir.json'):
            self.assertEqual(list(validator.iter_errors(load(name))),[],name)

if __name__=='__main__': unittest.main()
