# Power & Auxiliary Pins — rendering policy (v0.2)

Source: the user's full supplied Chinese discussion on omitted power pins in analog, digital and mixed-signal textbook schematics, including OC/OD output pull-ups. This document specifies which decisions are user-adjustable, keeping drawing visibility separate from circuit semantics.

## Settings (independent of `preset`)

| Setting key | Choices | Purpose |
| --- | --- | --- |
| `diagram_context` | `textbook_concept`, `digital_logic`, `analog_analysis`, `mixed_signal`, `spice_simulation`, `engineering_schematic`, `ac_small_signal` | Choose default visual policy and verification requirements |
| `supply_pins` | `auto`, `show`, `hide` | Dedicated IC power terminals, including supply return pins where actually present |
| `supply_rails` | `auto`, `show`, `hide` | Drawn rails versus named nets; hiding a visual rail **must not** delete network relationships |
| `ground_references` | `auto`, `show`, `hide` | Reference/return symbols; distinguish circuit common, supply return, chassis earth |
| `power_domain_labels` | `auto`, `show`, `hide` | Domain tags, e.g. analog/digital or isolated supplies, only when known |
| `reference_voltage_pins` | `auto`, `show`, `hide` | Voltage reference pins of ADC/DAC; distinct from VDD/AVDD |
| `external_pullups` | `auto`, `show`, `hide-with-note` | External OC/OD pull-up resistor and its supply **if present in the circuit** |
| `hidden_power_annotation` | `auto`, `show`, `hide` | Known single/dual-supply notes and ratings when supply terminals hidden |
| `shared_power_unit` | `auto`, `inline`, `separate` | Group package power pins in a separate schematic unit (e.g. quad gates) |

`instance_overrides` win over `user_settings`, which win over the selected `diagram_context` defaults. An explicit `hide-with-note` is required to hide an external OC/OD pull-up visually; the renderer must retain a text note and preserve the pull-up network in IR.

## Device-class handling

- `independently_powered_ic`: opamp, comparator, instrument amplifier, analog switch, sample/hold, clock/PLL, digital gates, flip-flops, ADC/DAC, SRAM, MCU/FPGA, etc. Textbook drawings may hide physical power pins; real engineering schematic and device models still require appropriate supply connections.
- `signal_path_powered`: discrete BJT/MOSFET/JFET and bare collector/drain output stages. Power or bias reaches them through their working terminals. Do not generate fictitious IC VCC/VDD pins.
- `passive`: ordinary R/L/C and transformer. Do not generate independent supply pins.
- `supply_isolation_special`: optical couplers, digital isolators and multi-domain parts require per-device topology. A simple optocoupler phototransistor output can use the external load path, while an integrated logic output often needs a separate supply.

## Priority rules

1. For logic functionality diagrams hide VCC/GND pins by default, but keep the internal schematic netlist information and any physically necessary chip supply assumptions.
2. For analog analysis, when supply pins are hidden, note known single/dual-supply voltage ranges where relevant. Never infer numeric supply levels that the input does not specify.
3. For mixed signal ICs, keep supply domains distinct (such as AVDD/DVDD/AGND/DGND when the device actually uses them). Show VREF when conversion behavior depends on it. VREF is a reference terminal, not the power rail.
4. For OC/OD output ICs, hiding chip supply pins must not hide an external pull-up resistor or its power source. A pull-up is a separate network element; whether it is needed depends on the load and circuit. Respect device voltage/current ratings and possible different chip-versus-pull-up supply voltages.
5. For functional units in a multi-unit IC (e.g. a quad logic gate), supply pins may be placed in a separate visible power unit. `engineering_schematic` requires all physical supply nets explicitly connected, with a pin completeness check based on the actual datasheet/model.
6. For `spice_simulation`, inspect actual model pins. Ideal primitives may omit physical supplies; model-driven connections take precedence over visual preferences.
7. For AC small-signal analysis, substituting DC supplies with AC ground is a **derived circuit transformation**; it is distinct from hiding power symbols on the original schematic. Keep an immutable original netlist.

## Renderer responsibilities

- Circuitikz `.tex`: use named net anchors and conditional drawing for supply pins/rails; keep IR data untouched. Package supply subunit is a separate drawing shape. Annotate hidden supplies in textbook mode when configured.
- Schemdraw `.py`: implement the same policy using separate `Element`s or drawing layers; apply group-level rail visibility rather than deleting electrical pin assignments.
- For `hide-with-note`, the generated figure must contain a note describing the omitted output pull-up. If visibility policy hides a necessary connectivity fact and no note is possible, reject the rendering.
- Set power context per rendering job and attach the resolved policy and warnings in a reproducibility manifest.

## Representative examples

**74HC00/74HC08 quad logic:** logical unit symbol A/B/C/D may show only input and output. Preserve shared VCC and GND in the package's power unit. The exact physical pin map must be verified by datasheet.

**LM393 open-collector comparator:** may omit chip supply terminals in a textbook functional figure; show the external output pull-up network by default. The pull-up voltage does not automatically equal the comparator supply.

**ADC with separate supplies and reference:** permit hidden AVDD/DVDD rails in an explanatory diagram while independently showing VREF and annotating domain requirements. Actual reference and supply pin names depend on the specific component.
