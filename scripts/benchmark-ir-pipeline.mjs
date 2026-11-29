#!/usr/bin/env node
import assert from 'node:assert/strict';
import { realpathSync } from 'node:fs';
import { cpus, release, type } from 'node:os';
import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { validateIRLifecycle } from '../src/core/ir-lifecycle.js';
import { exportSpice } from '../src/core/spice.js';
import { summarize } from './benchmark-topology.mjs';

const SIZES = [128, 1024, 8192];
const WARMUPS = 3;
const SAMPLES = 11;
const WIRES_PER_GROUP = 4;
const NETLIST_HEADER = '* dsh-schematic generated from verified IR; models limited to R/C/L/V/I';

export function makeFixtures(size) {
  assert.ok(SIZES.includes(size));
  const groups = size / WIRES_PER_GROUP;
  const nets = { REF: { spice_ground: true } };
  const components = [
    {
      id: 'V1',
      type: 'energy.dc_voltage_source',
      terminals: { 1: 'N0', 2: 'REF' },
      spice_value: 'DC 10',
    },
  ];
  const wires = [{ id: 'ground', pins: ['V1.2'], net_labels: ['REF'] }];
  for (let group = 0; group < groups; group++) {
    const net = `N${group}`;
    const id = `R${group + 1}`;
    nets[net] = {};
    components.push({
      id,
      type: 'passive.resistor',
      terminals: { 1: net, 2: 'REF' },
      spice_value: '100',
    });
    wires[0].pins.push(`${id}.2`);
    for (let part = 0; part < WIRES_PER_GROUP; part++) {
      const pins = part === 0 ? [`${id}.1`, ...(group === 0 ? ['V1.1'] : [])] : [];
      wires.push({
        id: `w${group}_${part}`,
        label_scope: `scope${group}`,
        net_labels: [net],
        pins,
      });
    }
  }
  const resolved = {
    ir_version: 'schematic-ir/1.0',
    document_id: `synthetic-ir-pipeline-${size}`,
    read_status: 'born-digital',
    source: { kind: 'generated' },
    interpretation: { detected_families: [], crossing_convention: 'unknown' },
    components,
    nets,
    observations: { wires, crossings: [] },
  };
  const review = structuredClone(resolved);
  review.read_status = 'provisional';
  review.observations.crossings = Array.from({ length: groups / 2 }, (_, index) => ({
    id: `x${index}`,
    wire_a: `w${index * 2}_0`,
    wire_b: `w${index * 2 + 1}_0`,
    geometry: 'X',
    dot: 'absent',
    bridge: 'absent',
    resolution: 'ambiguous',
  }));
  review.uncertainties = review.observations.crossings.toReversed().map(({ id }) => ({
    target: `observations.crossings.${id}`,
    question: 'Synthetic unresolved crossing?',
  }));
  return { resolved, review };
}

function verifyReview(value, size) {
  assert.equal(value.valid, true);
  assert.deepEqual(value.errors, []);
  const { topology } = value;
  const groups = size / WIRES_PER_GROUP;
  assert.equal(topology.safe_for_full_netlist, false);
  assert.deepEqual(topology.issues, []);
  assert.deepEqual(
    topology.ambiguous_crossings,
    Array.from({ length: groups / 2 }, (_, i) => `x${i}`).sort(),
  );
  const byName = new Map();
  for (const group of topology.groups) {
    assert.equal(group.net_labels.length, 1);
    const net = group.net_labels[0];
    assert.equal(byName.has(net), false);
    byName.set(net, group);
  }
  assert.equal(byName.size, groups + 1);
  for (let i = 0; i < groups; i++) {
    const expected = byName.get(`N${i}`);
    assert.deepEqual(
      expected?.wires,
      Array.from({ length: WIRES_PER_GROUP }, (_, j) => `w${i}_${j}`),
    );
    assert.deepEqual(expected.pins, [`R${i + 1}.1`, ...(i === 0 ? ['V1.1'] : [])]);
  }
  assert.deepEqual(byName.get('REF')?.wires, ['ground']);
  assert.deepEqual(
    byName.get('REF').pins,
    ['V1.2', ...Array.from({ length: groups }, (_, i) => `R${i + 1}.2`)].sort(),
  );
}

function verifySpice(value, size) {
  const rows = value.split('\n');
  const resistors = size / WIRES_PER_GROUP;
  assert.equal(rows.length, resistors + 4);
  assert.equal(rows[0], NETLIST_HEADER);
  assert.equal(rows[1], 'V1 N0 0 DC 10');
  for (let i = 0; i < resistors; i++) assert.equal(rows[i + 2], `R${i + 1} N${i} 0 100`);
  assert.equal(rows.at(-2), '.end');
  assert.equal(rows.at(-1), '');
}

function measure(operation, check, document) {
  const before = JSON.stringify(document);
  for (let i = 0; i < WARMUPS; i++) check(operation(document));
  const elapsed = [];
  for (let i = 0; i < SAMPLES; i++) {
    const start = performance.now();
    const result = operation(document);
    elapsed.push(performance.now() - start);
    // Exclude independent output assertions and mutation checks from the timer.
    check(result);
    assert.equal(JSON.stringify(document), before);
  }
  return summarize(elapsed);
}

export function main(...args) {
  assert.equal(args.length, 0);
  const fixtures = SIZES.map((size) => {
    const { resolved, review } = makeFixtures(size);
    assert.throws(() => exportSpice(review), /^Error: unresolved crossings:/);
    return {
      wire_count: size + 1,
      component_count: size / WIRES_PER_GROUP + 1,
      provisional_crossing_count: size / WIRES_PER_GROUP / 2,
      lifecycle_provisional: measure(
        validateIRLifecycle,
        (result) => verifyReview(result, size),
        review,
      ),
      export_confirmed_spice: measure(exportSpice, (result) => verifySpice(result, size), resolved),
    };
  });
  return {
    schema_version: 'ir-pipeline-benchmark/1.0',
    scope: 'synthetic-full-ir-cli-no-solver',
    environment: {
      node: process.version,
      os: `${type()} ${release()}`,
      arch: process.arch,
      cpu: cpus()[0]?.model ?? 'unknown',
    },
    warmup_count: WARMUPS,
    sample_count: SAMPLES,
    process_peak_rss_kib: process.resourceUsage().maxRSS,
    fixtures,
  };
}

function direct() {
  try {
    return (
      !!process.argv[1] &&
      realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url))
    );
  } catch {
    return false;
  }
}
if (direct()) {
  try {
    process.stdout.write(`${JSON.stringify(main(...process.argv.slice(2)))}\n`);
  } catch {
    process.stderr.write('IR_PIPELINE_BENCHMARK_FAILED\n');
    process.exitCode = 1;
  }
}
