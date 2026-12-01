# Candidate schematic only; not standards certification.
# Repeated net labels represent the same electrical net.
# Generated source only. The plugin never runs Python or a renderer.
# Execution requires an independent authorized runner; the plugin itself never runs this file.
import schemdraw
import schemdraw.elements as elm
import schemdraw.logic as logic
from schemdraw.backends import svg as svg_backend

svg_backend.config.text = 'text'

with schemdraw.Drawing(canvas='svg', file='diagram.svg', show=False, margin=1) as drawing:
    gate_0 = logic.And(inputs=2).at((0, 0)).right().label("U1 AND", loc='top')
    drawing += gate_0
    drawing += elm.Dot().at(gate_0.in1).label("A: INPUT_A", loc='left', fontsize=9)
    drawing += elm.Dot().at(gate_0.in2).label("B: INPUT_B", loc='left', fontsize=9)
    drawing += elm.Dot().at(gate_0.out).label("Y: GATE_OUT", loc='right', fontsize=9)
    gate_1 = logic.Or(inputs=2).at((0, -2.4)).right().label("U2 OR", loc='top')
    drawing += gate_1
    drawing += elm.Dot().at(gate_1.in1).label("A: GATE_OUT", loc='left', fontsize=9)
    drawing += elm.Dot().at(gate_1.in2).label("B: INPUT_C", loc='left', fontsize=9)
    drawing += elm.Dot().at(gate_1.out).label("Y: OUT", loc='right', fontsize=9)
    drawing += elm.Dot().at((0, -4.8)).label("OUT", loc='left')
    drawing += elm.ResistorIEC().at((0, -4.8)).right().length(4).label("R1: 1 kΩ")
    drawing += elm.Dot().label("REF", loc='right')
    drawing += elm.Label().at((0, -7.199999999999999)).label("Reference ground (SPICE node 0): REF", loc='right')
