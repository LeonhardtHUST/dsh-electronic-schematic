# Bidirectional schematic reading/writing: IR v1 (v0.3 proposal)

## Scope and boundary
- **Reading**: source photo/scan/screenshot -> locate schematic regions -> detect per-symbol *candidate* standards -> recognize components and pin labels -> extract wires/labels/crossings -> **observation layer** -> resolve topology with evidence -> **semantic IR** -> user-facing explanation, provisional/verified netlist.
- **Writing**: semantic IR -> validate topology -> apply chosen **output-only preset** and power presentation -> choose crossing glyphs from target drafting profile -> renderer adapter -> source `.tex`/`.py` and SVG/PDF/PNG -> inspect geometry and compare output topology.
- **Conversion**: read original into IR, then render in any preset. Preserve annotation and provenance; never change electrical semantics just to match a standard.
- If a photo contains several different schematics or standard styles, segment by panel/region. Per-component `symbol_origin.candidate_families` may list both IEC and GB/T (indistinguishable glyph geometry). Never claim a unique standard from shape alone.

## Why two views of the same IR?
1. **Observations**: each detected line trace, crossing and glyph has image coordinates and confidence. This is the *evidence ledger*, including unresolved alternatives.
2. **Semantics**: pins, components, nets, power domains, models, labels. This is the *electrical meaning*. An ambiguous intersection must remain undecided, even if all other pin associations appear plausible.
3. **Render request/layout**: only the output preset, backend, document target and appearance controls. Input symbol classification never inherits this preset.

Use JSON as the canonical machine form (`schema/schematic-ir.schema.json`) and YAML/compact Markdown summaries for the model. Prefer short stable identifiers and read/write commands operating on **patches** instead of sending the entire IR after every step. Maintain a revision ID and small change log; retain precise crop coordinates only for evidence that still needs review.

### Model-friendly extraction record

```yaml
observation:
  kind: crossing
  id: x1
  wires: [w1, w2]
  geometry: X
  marks: {dot: absent, bridge: absent}
  source: {image: photo.jpg, xy: [310, 250]}
interpretation:
  connection: ambiguous
  candidates: [connected, disconnected]
  reason: "no verified whole-diagram crossing convention"
```

The machine JSON retains the same evidence while providing precise schemas and stable references.

## Image reading workflow
1. Detect whether the image (or one of its panels) includes an electrical circuit schematic. Do this via cheap preflight vision at ingress or a minimal agent-owned `schematic_activate` tool; do not load drawing skills for unrelated pictures.
2. Crop/perspective-correct/rotate photos while maintaining a reversible coordinate transform; distinguish ink strokes from text, graph axes, block diagram frames and crossing arcs.
3. Identify each **component** by semantics and visual variants; classify source families locally. Distinctive-shape gates can suggest IEEE-91 family; rectangular gates often remain IEC-vs-GB/T ambiguous.
4. Identify terminal locations, polarity marks, power-domain identifiers, net labels, off-page connectors, and hidden-power assumptions. Supply pins omitted from a textbook picture are `unobserved`, not proven connected.
5. Vectorize wires as traces, detect X/T junctions, dots, bridging arcs and gaps. Record source crop, per-event evidence and all plausible interpretations.
6. Determine local conventions only where supported by a legend or independently confirmed examples. Never infer `plain_bridge` from the mere presence of jumps. Per-region conventions may vary.
7. Construct a provisional electrical graph via union-find of wire traces; connected intersection events merge groups, disconnected/unknown do not. Preserve unknown edges separately.
8. Compare wire-derived groups with recognized components and net labels; present small highlighted crops for unresolved decisions. An underdetermined photo should produce a *partial circuit* rather than a confident but invented netlist.
9. After human/algorithmic confirmation, export SPICE/other netlists when supported. Schematic image understanding is distinct from SPICE model identification.

## Junction vs crossover
- A **junction** is an electrical connection. A **crossover** is a visual crossing without electrical contact. Avoid naming the latter `bypass` in API names; *bypass* also means an electrically connected shunt/bypass capacitor path.
- Three conventions are accepted in **reading**, as hypotheses: `dot_plain`, `dot_bridge`, `plain_bridge`; images can be `mixed` or `unknown`.
- Evidence priority: physically visible dot/bridge > verified document convention > T-contact geometry > contextual cues (net labels, circuit plausibility). Do not treat plausibility as geometric proof.
- `dot_plain`: dot=connected, unmarked X=disconnected. `dot_bridge`: dot=connected, arc=disconnected. `plain_bridge`: unmarked X=connected, arc=disconnected. A `plain_bridge` inference **requires extra positive evidence**, e.g. original legend or confirmed sample.
- A clear T-ended connection usually denotes connection even without a dot. In a damaged/blurred photograph record unknown geometry rather than forcing T.
- Standard-conformant drawing uses its own registered rules (IEEE 315 §3.1.5/§3.1.6, IEC 61082-1 §7.1.3, GB/T 6988.1 §7.1.3), with **no independent strict-standard style dropdown**. Historical jumper and no-dot variants are explicit opt-ins only under `Custom`/`Legacy textbook`, pending symbol-level compliance review. Avoid unnecessary four-way joins.

## Netlist, ERC, simulation, limits
- Physical connectivity extracted from pixel traces is an *undirected graph*. Active devices have **ordered typed pins**; logic/direction and transistor controls live in component semantics.
- Netlist export requires (a) resolved intersections (b) consistent pin-to-net mapping (c) confirmed image interpretation (d) complete model metadata for the chosen target.
- The prototype exporter supports **only two-pin R/C/L/V/I** with explicit `spice_value`. It does not silently assign op-amp, logic gate, MOSFET, ADC, etc. models; real ngspice simulation must explicitly provide model/subcircuit files, stimulus, analysis commands, units and ground.
- Critical checks: shorted distinct named nets, dangling power pins, missing or inconsistent off-page labels, accidental four-way junctions, driver conflicts, floating gates, implicit power domains and VREF vs AVDD separation, hidden-pins provenance.
- Do not use electrical plausibility to resolve a visually ambiguous crossing *without recording the assumption*; simulation success does not prove extracted geometry was correct.

## Dual renderer implementation
- CircuiTikZ offers `jump crossing` and `plain crossing` shape support in current documentation, alongside `circ` dot markers; map them to the **resolved connectivity events**, never to mere path intersections. See https://rmano.github.io/circuitikz/node-The-components-list.html
- Schemdraw exposes `Wire`, `Line`, `dot()`, and primitives for custom bridge arcs. For strict profiles, renderer mapping must pass glyph-level audit. See https://schemdraw.readthedocs.io/en/latest/classes/electrical.html
- Both renderers are *code-generation backends*, not semantic parsers. A generation acceptance test should compare the rendered intersection list to the IR and re-read the rendered image to test round-trip topology.

## DSH activation
- State: `INACTIVE -> IMAGE_PREFLIGHT -> READING -> VALIDATING -> [RENDERING | NETLIST | SIMULATION] -> COMPLETED -> INACTIVE`, with `UNRESOLVED` and `ERROR`.
- When no schematic is detected, send only the user's original image/question into ordinary agent processing; keep skill contents, graph solver schemas, drawing tools out of model context.
- Recognizing a schematic within the **main agent's current model step** can activate the work **on the next step** via a minimal activation gate. For no extra initial tool declarations, classification needs to occur at message ingress before the first model step. These are two valid alternatives with different latency/overhead tradeoffs.
- DSH `ctx.tools.resolve()` executes once per step and the collected set is used through that step; mutation at `agent/pre-step` may miss the current request. Implement scoped registration/restriction before step assembly when possible. Disposing scoped activation should restore ordinary behavior.
- Provide manual `/schematic read|draw|convert|verify|netlist|spice` and GUI toggle. Default `auto`. For jobs with ambiguous crossings, output a short, indexed uncertainty list or ask for the smallest needed crop. Do not load ngspice if the user only needs a conceptual explanation.

## Audit and metrics
- Measure detector false positives, missed embedded schematics, per-glyph standard attribution calibration, intersection precision/recall, *netlist graph edit distance*, electrical equivalence on known schematic benchmarks, model context tokens saved, render round-trip fidelity, and source-to-output traceability.
- For photo parsing evaluate blur/skew, low-resolution dots, T-junctions, overlapping labels, four-way crossings, ground symbols, named nets, hidden supplies and multiple circuits per page.
