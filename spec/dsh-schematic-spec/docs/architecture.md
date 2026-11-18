# DSH integration architecture

## Layers
1. **Standard registry**: three namespaces IEEE / IEC / GB/T, each mapping `category.component` to a normative source reference, with per-glyph `verification_status`.
2. **Preset resolver**: inherit baseline then overlay category and per-component overrides; no implicit cross-standard substitution.
3. **Schematic IR**: component IDs, typed pins, nets, power/polarity and annotations. No renderer-dependent coordinates in the electrical core.
4. **Geometry/layout**: placement constraints, orthogonal routing, connection dots, crossing, label collision checks.
5. **Renderer adapter**: generates *mechanical code* (CircuiTikZ `.tex` or Schemdraw `.py`); render to SVG/PDF/PNG. Custom symbols where built-in shapes differ.
6. **Checker**: validate net connectivity and explicit ground, run reproducible renderer compilation, compare topology to IR and image geometry; optional simulation for supported cases.

## UI settings
Use a DSH Config schema (`@deepseek-ai/schemastery`) with `Volatile<>` configuration values. The DSH settings form host (`ctx.settings`) can expose built-in forms. For category trees, live glyph preview, per-symbol editor, build a custom settings UI card/page backed by the same host settings namespace.

Fields: `powerPresentation` (diagram context + eight independent visual controls), `enabled`, `activation: auto|explicit|always|off`, `preset: default|gbt-strict|iec-standard|ieee-classic|custom`, `renderer: auto|circuitikz|schemdraw`, `categoryOverrides`, `componentOverrides`, `fallback: error|warn-explicit`, `outputs`, `retainActivation: turn|session`, `strictVerification`.

When the user changes a setting, capture a single immutable config snapshot at the *start of each drawing job* so a single diagram cannot contain mixed revisions unexpectedly. Show the resolved standard per symbol in a report.

## Dynamic activation — important DSH ordering
- DSH's `agent/pre-step` occurs **after** `ctx.tools.resolve` and system-prompt assembly in the current AgentLoop. So changing tool visibility only in a pre-step listener cannot expose a newly enabled tool to that same step.
- Recommended MVP: register a minimal `schematic_activate` / `schematic_status` gate (or a slash command `/schematic`) and keep all heavy renderers, schema descriptions and full Skill bodies off the ordinary model request. After explicit gate invocation, expose the scoped tools for the next step.
- For **zero extra model-facing tools in ordinary turns**, classify *before* the model step at Web/CLI message ingress and install scoped visibility + prompt section before `Agent.followup()`. A classification of user intent must distinguish "explain existing circuit" from "generate/redraw/export schematic". Add an explicit toggle/button in UI as a reliable bypass of ambiguous classifier decisions.
- DSH `ctx.tools.restrict()` can filter tool visibility; register a scope-local tool set, and call dispose when leaving the drawing scope. Dynamic prompt section text can return `''` when inactive. Persist only a brief cross-turn job receipt if needed.
- **Known DSH limitation**: in 0.2.2-rc.x, a general `ctx.skills.restrict()` API is the subject of an open feature discussion. Merely hiding a skill catalog message does not hide the `skill` tool or `/name` loader. For genuine on-demand behavior, keep the heavyweight schematic skill body behind plugin-owned on-demand loading, or register scoped runtime skill only during active drawing sessions; do not monkey-patch shared skill registry by default.
- Prompt caching: repeated append-only "activate/deactivate" contexts become historical tokens. Prefer scoped dynamic sections / tool visibility and short-lived dedicated drawing subagent when feasible; check actual model-call schemas and token counts, not just UI visibility.

## Activity state machine
`INACTIVE -> ACTIVATING -> ACTIVE -> VERIFYING -> COMPLETED -> INACTIVE`, plus `ERROR`, `USER_DISABLED`. Idle must not expose heavy tool schemas or full symbol mapping descriptions.

## Classifier
Explicit GUI selection and `/schematic` always win. Otherwise classify latest direct human request on strict positive intents: "draw circuit", "redraw schematic", "export circuit diagram", "画电路图", "重绘原理图". Avoid triggering on conceptual discussion ("解释什么是电路图", "IEEE 91 标准", "为什么门电路画成方块"). Soft uncertainty routes to small gate prompt or asks a quick confirmation if needed.

## Standards and licensing
- A renderer label `european/IEEE` alone does not certify GB/T/IEC/IEEE compliance.
- IEEE 315 and combined IEEE 91/91a are archived/inactive legacy references, intentionally chosen for traditional teaching schematics.
- IEC 60617:2026 DB is a current database, typically accessed under license. Store symbol IDs and independently authored geometry with explicit review trail; do not bulk reproduce proprietary standard images.
- Strict GB/T report is only valid for symbols actually audited against the exact part, edition, and approved variants.

## Renderer outputs
CircuiTikZ: generate a standalone `.tex` document, compile to PDF and convert to SVG/PNG. Use `\ctikzset{logic ports=ieee}` plus European passives for Default; select specific node definitions on a per-symbol basis. For complex sequential blocks, supply custom TikZ shape code only when mapping reviewed.
Schemdraw: generate Python code, prefer built-in `schemdraw.logic` for distinctive-shape gates and `elm.style(elm.STYLE_IEC)` for IEC/GB-like passives. IEC rectangular logic blocks and strict GB/T variants may require custom `Element` subclasses.

## QA matrix
A. Each exported symbol has a source standard and mapping status; B. IR pin-to-net graph unchanged after layout; C. crossings versus junctions checked; D. labels/overlap visual; E. backend version and source saved; F. preview+manual approval for standards-sensitive output.


## Power presentation separation (v0.2)
- `registry/power-presentation.yaml` defines a second orthogonal user preference axis. The symbol preset controls glyph appearance; the power presentation profile controls which terminals, rails, grounding symbols, and annotations are drawn.
- Preserve semantic pin-to-net mappings in IR (`power_terminals`, `power_unit_connections`, `required_supply_pins`) when hiding a supply pin/rail. A hidden supply pin is not an unpowered IC.
- `reference_voltage_pins` (ADC/DAC reference) and `external_pullups` (OC/OD output loads) are independently toggled; neither is tied to hiding chip VCC/VDD.
- Show analog supply assumptions when hidden in analytic drawings; preserve AVDD/DVDD/AGND/DGND as distinct net names if provided. Never synthesize pin voltages or conflate voltage-reference and power networks.
- `engineering_schematic` requires complete explicit power-net connections (possibly through separate power units). `spice_simulation` follows actual model pins, with ideal models allowed. AC small-signal substitution must create a derived equivalent circuit without mutating the original electrical IR.
- Resolver reference: `src/power_policy.py`. The full source conversation supplied by the user informs this policy; no assumptions about omitted supply pin names in the pasted text are made.

## v0.3 Bidirectional scope — see `docs/reader-and-ir.md`
- New image-reader pipeline uses a two-layer IR: **observations** (line traces, visible dots/bridges, source coordinates and uncertainty) and **semantics** (component pins, nets, power domains, symbol origin). A separate output request selects renderer and symbol standard. Reading **does not inherit drawing presets**.
- Dynamic multimodal activation options: a light preflight image classifier at message ingress for zero heavy model-facing tools, or a tiny agent tool that activates on the *next model step* after ordinary image inspection. Distinguish circuit images embedded in a broader photograph from unrelated images.
- Existing IEEE/IEC/GB/T standards regulate crossing/junction drawings. Strict output uses target-standard profile; Custom/Legacy alone can expose optional historical crossing style. Image reading accepts all three historical styles and mixed images, with ambiguity preserved.
- JSON Schema and sample IR are in `schema/` and `examples/`. The Python topology solver and SPICE exporter are offline prototypes, not DSH host services or computer-vision systems. Do not infer standards compliance from backend names.

## v0.4 Model routing and prompts

See `docs/model-routing.md`. Added separate Reader model routing (current session, DSH registered catalog, custom registered route), independently selected reasoning effort, explicit image-modality checks and optional native DSH Spawn roles. Prompts under `prompts/` are scoped persona/task templates rather than complete replacements for DSH system instructions. Input recognition remains preset-independent; output Preset and power display remain unchanged. Default execution remains one Reader plus deterministic checks, with optional scoped reviewers on demand.
