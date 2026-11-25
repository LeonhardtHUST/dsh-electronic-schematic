# Candidate schematic only; not standards certification.
# Repeated net labels represent the same electrical net.
# Generated source only. The plugin never runs Python or a renderer.
# Execution requires an independent authorized runner; the plugin itself never runs this file.
import schemdraw
import schemdraw.elements as elm

with schemdraw.Drawing(canvas='svg', file='diagram.svg', show=False, margin=1) as drawing:
    opamp_0 = elm.Opamp(sign=True, leads=True).at((0, 0)).right().label("U1")
    drawing += opamp_0
    drawing += elm.Dot().at(opamp_0.in2).label("GND", loc='left')
    drawing += elm.Dot().at(opamp_0.in1).label("FB", loc='left')
    drawing += elm.Dot().at(opamp_0.out).label("VOUT", loc='right')
    drawing += elm.Label().at((1.5, -1.4)).label('Supply pins hidden (connections retained in IR)')
    drawing += elm.Dot().at((0, -4)).label("VIN", loc='left')
    drawing += elm.ResistorIEC().at((0, -4)).right().length(4).label("RIN: 10 kΩ")
    drawing += elm.Dot().label("FB", loc='right')
    drawing += elm.Dot().at((0, -8)).label("VOUT", loc='left')
    drawing += elm.ResistorIEC().at((0, -8)).right().length(4).label("RF: 20 kΩ")
    drawing += elm.Dot().label("FB", loc='right')
    drawing += elm.Label().at((0, -12)).label("Reference ground (SPICE node 0): GND", loc='right')
