# dsh-schematic · bidirectional schematic IR prototype v0.4

**Status:** standards registry + power-presentation resolver + evidence-based crossing reader + wire topology solver + limited SPICE exporter **implemented offline**. The DSH host plugin, vision recognizer, interactive settings UI, full CircuiTikZ/Schemdraw code generation, and ngspice execution are **design only**. Do not present this bundle as a deployable DSH plugin or a certified GB/T symbol library.

## Capabilities
- **Drawing profile:** `Default (IEEE 91/91a logic + GB/T other symbols)` plus GB/T Strict, IEC Standard, IEEE Classic, Custom, and Legacy Textbook. These presets affect **output only**.
- **Image reading architecture:** dynamic image/intent routing, per-component IEEE/IEC/GB/T symbol candidates (supports mixed conventions), preserved visual evidence and uncertainty; vision recognizer remains to be implemented.
- **Crossings:** three historic interpretations for input recognition (`dot_plain`, `dot_bridge`, `plain_bridge`); strict drawing derives from standard profile, optional historic crossover overrides only under Custom/Legacy; uncertain X junctions are **not auto-connected**.
- **IR v1:** schema-checked JSON with observed image geometry, evidence ledger, semantic components/pins/nets, an independent render request and unresolved hypotheses.
- **Connectivity:** extract graph from wire traces, connected crossing events and scoped net labels; detect ambiguities and conflicting nets.
- **Netlist:** small, deliberately restricted R/C/L/V/I exporter to ngspice syntax, only for `verified`, `author-confirmed`, or `born-digital` IR. **It does not execute ngspice or supply device models.**
- **Supply semantics:** independent of both read/draw presets and crossing display; hidden IC power pins remain explicit in electrical models.

## Contents

| Path | Purpose |
|---|---|
| `registry/standards.yaml` | Three standards systems → component categories → components |
| `registry/presets.yaml` | Output-only symbol presets |
| `registry/power-presentation.yaml` | Separate power/supply visibility policy |
| `registry/read-write.yaml` | Reader/router/renderer/crossing policy |
| `schema/schematic-ir.schema.json` | Canonical JSON Schema 2020-12 |
| `examples/*.ir.json` | Ambiguous photo example and verified RC example |
| `src/crossing_policy.py` | Observed mark/convention interpreter |
| `src/topology.py` | Wire-graph union-find & semantic net contradiction checks |
| `src/crossing_renderer.py` | Strict and historical abstract crossing glyph rules |
| `src/spice_export.py` | Fail-closed R/C/L/V/I SPICE exporter |
| `src/cli.py` | Offline JSON validation, crossings, topology, SPICE exporter |
| `src/resolver.py` | Earlier symbol preset resolver |
| `src/power_policy.py` | Earlier power-presentation resolver |
| `docs/reader-and-ir.md` | Reading/writing lifecycle, IR, ambiguity handling and DSH routing |
| `docs/architecture.md` | Original DSH integration and token-savings architecture |
| `tests/` | Offline unit and schema tests |

## Quick start

Requires Python 3.10+, PyYAML and jsonschema (the latter for schema validation).

```bash
python -m pip install PyYAML jsonschema
python -m unittest discover -s tests -v
python src/cli.py schema examples/ambiguous-crossing.ir.json
python src/cli.py topology examples/ambiguous-crossing.ir.json
python src/cli.py crossings examples/ambiguous-crossing.ir.json
python src/cli.py spice examples/rc-verified.ir.json
```

The last command writes a deterministic SPICE text netlist to stdout. It **does not** run ngspice. Inspect and complete testbench/model requirements before simulation.

## Key standards references
- IEEE 315-1975 §§3.1.5, 3.1.6 (crossings and conductor junctions): https://standards.ieee.org/ieee/315/515/
- IEEE 91/91a-1991 (legacy logic glyphs): https://standards.ieee.org/ieee/91_91a/241/
- IEC 61082-1:2014 §7.1.3.1, §7.1.3.4: https://webstore.iec.ch/en/publication/4469
- IEC 60617:2026 DB: https://webstore.iec.ch/en/publication/2723
- GB/T 6988.1-2024 (IDT IEC 61082-1:2014): https://openstd.samr.gov.cn/bzgk/std/std_list?p.p1=0&p.p2=GBT6988
- DSH tools lifecycle: https://deepseek-harness.github.io/deepseek-harness/reference/subsystems/tools
- CircuiTikZ crossovers: https://rmano.github.io/circuitikz/node-The-components-list.html
- Schemdraw lines: https://schemdraw.readthedocs.io/en/latest/classes/electrical.html

**Compliance caveat:** cited standards distinguish connected junctions and non-connected crossings, but allowed stroke variants, dots and bridge conventions require symbol-/edition-level review. No normative glyph artwork is copied here. Output presets labeled Strict remain **candidates requiring audit**.

## v0.4: Reader-model routing and optional DSH subagents

New **offline** configuration and agent prompt templates:
- `registry/model-routing.yaml` and `schema/model-routing.schema.json`: independent reader route (`follow_main_session`, `dsh_catalog`, `custom`), effort (`inherit`, `provider_default`, `explicit`), image modality validation, explicit fallback, optional role-level model hierarchy.
- `src/model_router.py`: deterministic route/effort resolver against a normalized **registered DSH** model catalog snapshot. Does not call model APIs, fetch the real catalog, or invoke DSH subagents.
- `prompts/reader-system.md`: carefully scoped vision-reader specialist system instructions, with evidence-first IEEE/IEC/GB/T recognition, crossing interpretation and prompt-injection isolation.
- `prompts/reader-task.md`: per-image task template to produce the existing `schematic-ir/1.0` schema.
- `prompts/subagents/*.md`: optional crossing verifier, topology auditor, render author/reviewer, coordinator role and task templates.
- `docs/model-routing.md`: UX, model hierarchy, Host integration seam, native Agent Preset handling, security and fail-closed policies.
- `examples/model-catalog.fixture.json`: synthetic model catalog **for testing only**.

All Reader/Agent routing settings affect model selection, not input symbol standard recognition or output drawing presets. Multi-agent orchestration defaults off; only the Host may authorize a subagent run. This is **not a deployable DSH plugin** yet.

Quick check model-route resolver with synthetic models: `python src/preview_routes.py`.
