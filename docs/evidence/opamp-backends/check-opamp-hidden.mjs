import { readFileSync } from 'node:fs';
import { renderSchematic } from '/mnt/d/projects/github/dsh-electronic-schematic/src/render/index.js';
const root = '/mnt/d/projects/github/dsh-electronic-schematic';
const out = [];
for (const name of ['inverting', 'noninverting']) {
  const ir = JSON.parse(readFileSync(`${root}/tests/fixtures/opamp-${name}.ir.json`, 'utf8'));
  for (const backend of ['schemdraw', 'circuitikz']) {
    const render = (supply_pins) =>
      renderSchematic(ir, {
        backend,
        preset: 'default',
        powerPresentation: {
          diagram_context: 'analog_analysis',
          user_settings: { supply_pins, hidden_power_annotation: 'show' },
        },
      });
    const show = render('show');
    const hide = render('hide');
    const component = (result) => result.report.components.find((c) => c.id === 'U1');
    out.push({
      fixture: name,
      backend,
      show_fingerprint: show.report.topology_fingerprint,
      hide_fingerprint: hide.report.topology_fingerprint,
      fingerprint_same: show.report.topology_fingerprint === hide.report.topology_fingerprint,
      show_power_terminals: component(show).power_terminals,
      hide_power_terminals: component(hide).power_terminals,
      hide_terminals: component(hide).terminals,
      hide_has_annotation: /Supply pins hidden \(connections retained in IR\)/.test(hide.source),
      hide_has_power_source_line: /VCC|VEE/.test(hide.source),
    });
  }
}
console.log(JSON.stringify({ schema_version: 'opamp-hidden-check/1.0', checks: out }, null, 2));
