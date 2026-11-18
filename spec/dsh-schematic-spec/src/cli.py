"""Offline IR utility; DSH plugin host binding is a separate integration step."""
from __future__ import annotations
import argparse
import json
from pathlib import Path
from crossing_policy import infer_convention, resolve_events
from topology import extract_topology, validate_terminal_nets
from spice_export import export_netlist

ROOT = Path(__file__).resolve().parents[1]

def main():
    ap = argparse.ArgumentParser(description='dsh-schematic IR v1 offline prototype')
    ap.add_argument('action', choices=['validate','topology','crossings','spice','schema'])
    ap.add_argument('file', help='IR JSON input file')
    ap.add_argument('--convention', default='unknown',
                    choices=['dot_plain','dot_bridge','plain_bridge','mixed','unknown'])
    ap.add_argument('--verified', action='store_true', help='document crossing convention independently verified')
    opts=ap.parse_args()
    doc=json.loads(Path(opts.file).read_text(encoding='utf-8'))
    if opts.action == 'schema':
        from jsonschema import Draft202012Validator
        schema=json.loads((ROOT/'schema/schematic-ir.schema.json').read_text(encoding='utf-8'))
        Draft202012Validator.check_schema(schema)
        issues=sorted(Draft202012Validator(schema).iter_errors(doc), key=lambda e:tuple(map(str,e.path)))
        print(json.dumps({'valid':not issues, 'errors':[f'{list(e.path)}: {e.message}' for e in issues]},ensure_ascii=False,indent=2))
        if issues: raise SystemExit(1)
    elif opts.action == 'topology':
        print(json.dumps(extract_topology(doc), ensure_ascii=False, indent=2))
    elif opts.action == 'validate':
        issues=validate_terminal_nets(doc)
        print(json.dumps({'valid':not issues,'issues':issues},ensure_ascii=False,indent=2))
        if issues: raise SystemExit(1)
    elif opts.action == 'crossings':
        xs=doc.get('observations',{}).get('crossings',[])
        print(json.dumps({'detected':infer_convention(xs),
                          'resolved':resolve_events(xs, convention=opts.convention,
                                                     convention_verified=opts.verified)},ensure_ascii=False,indent=2))
    elif opts.action == 'spice':
        print(export_netlist(doc),end='')

if __name__ == '__main__':main()
