"""Example generated Python code for a hybrid symbol sampler; not a netlist render.
Requires: pip install schemdraw
"""
import schemdraw
import schemdraw.elements as elm
from schemdraw import logic

elm.style(elm.STYLE_IEC)  # IEC-like rectangular resistor; verify GB/T per glyph.
with schemdraw.Drawing(canvas='svg', file='hybrid.svg', show=False) as d:
    d += logic.And().at((2, 1))  # distinctive-outline gate
    d += elm.Resistor().at((0, -2)).right().label('R1')
