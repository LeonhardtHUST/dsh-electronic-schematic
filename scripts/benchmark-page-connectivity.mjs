#!/usr/bin/env node
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { realpathSync } from 'node:fs';
import { arch, cpus, release, type } from 'node:os';
import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { summarize } from './benchmark-topology.mjs';
import { resolvePageConnectivity } from './page-connectivity.mjs';

const SIZES = [
  [2, 8],
  [8, 32],
  [16, 127],
];
const WARMUPS = 3;
const SAMPLES = 11;
const id = (index) => `R${index + 1}`;
const inputNet = (index) => (index === 0 ? 'GND' : `N${index}`);
const endpoint = (instance, net) => ({ instance: [...instance], net });

export function makePageFixture(pages, resistors) {
  const paths = Array.from({ length: pages }, (_, i) =>
    i === 0 ? ['top'] : ['top', `branch${i}`],
  );
  const components = Array.from({ length: resistors }, (_, i) => ({
    id: id(i),
    type: 'passive.resistor',
    terminals: { 1: inputNet(i), 2: 'REF' },
  }));
  return {
    schema_version: 'schematic-pages/0.1',
    instances: paths.map((path, i) => ({
      path: [...path],
      ir: {
        ir_version: 'schematic-ir/1.0',
        document_id: 'synthetic-repeat',
        read_status: 'born-digital',
        source: { kind: 'generated' },
        interpretation: { detected_families: [], crossing_convention: 'unknown' },
        components: structuredClone(components),
        nets: {
          REF: i === 0 ? { spice_ground: true } : {},
          ...Object.fromEntries(components.map(({ terminals }) => [terminals[1], {}])),
        },
        observations: {
          crossings: [],
          wires: [
            { id: 'return', pins: components.map(({ id }) => `${id}.2`), net_labels: ['REF'] },
            ...components.map(({ id, terminals }, index) => ({
              id: `input${index}`,
              pins: [`${id}.1`],
              net_labels: [terminals[1]],
            })),
          ],
        },
      },
    })),
    global_nets: [{ id: 'SHARED', endpoints: paths.map((path) => endpoint(path, 'N1')) }],
    port_links: paths
      .slice(1)
      .map((child) => ({ from: endpoint(paths[0], 'REF'), to: endpoint(child, 'REF') })),
  };
}

/** Check terminal membership by construction, without parsing input or running a second union-find. */
export function verifyPageFixture(result, pages, resistors) {
  assert.equal(result.schema_version, 'schematic-page-groups/0.1');
  const classes = new Map();
  function keyOf(tuple) {
    assert.equal(tuple.length, 3);
    const [path, reference, pin] = tuple;
    assert.equal(path[0], 'top');
    const page = path.length === 1 ? 0 : Number(path[1]?.slice(6));
    assert.ok(Number.isInteger(page) && page >= 0 && page < pages);
    assert.deepEqual(path, page === 0 ? ['top'] : ['top', `branch${page}`]);
    const index = Number(reference.slice(1)) - 1;
    assert.ok(Number.isInteger(index) && index >= 0 && index < resistors);
    assert.equal(reference, `R${index + 1}`);
    assert.ok(pin === '1' || pin === '2');
    return {
      key: pin === '2' ? 'return' : index === 1 ? 'bus' : `${page}:${index}`,
      identity: `${page}:${index}:${pin}`,
    };
  }
  const seen = new Set();
  for (const { terminals, referenceGround } of result.groups) {
    assert.ok(terminals.length > 0);
    const { key } = keyOf(terminals[0]);
    assert.equal(referenceGround, key === 'return');
    assert.equal(classes.has(key), false);
    for (const tuple of terminals) {
      const item = keyOf(tuple);
      assert.equal(item.key, key);
      assert.equal(seen.has(item.identity), false);
      seen.add(item.identity);
    }
    classes.set(key, terminals.length);
  }
  assert.equal(seen.size, pages * resistors * 2);
  assert.equal(classes.size, pages * (resistors - 1) + 2);
  assert.equal(classes.get('return'), pages * resistors);
  assert.equal(classes.get('bus'), pages);
}

export function verifyBoundaryCases(document) {
  const overPages = structuredClone(document);
  overPages.instances.push({ ...overPages.instances.at(-1), path: ['top', 'overflow'] });
  assert.throws(() => resolvePageConnectivity(overPages), {
    code: 'PAGE_CONNECTIVITY_INVALID',
    message: 'Expected a bounded schematic-pages wrapper',
  });

  const overNets = structuredClone(document);
  overNets.instances.at(-1).ir.nets.EXTRA = {};
  assert.throws(() => resolvePageConnectivity(overNets), {
    code: 'PAGE_CONNECTIVITY_INVALID',
    message: 'Document exceeds prototype bounds',
  });

  const shorted = structuredClone(document);
  // Join the all-page return class to a separate GND in its last instance.
  shorted.global_nets.push({
    id: 'WRONG',
    endpoints: [endpoint(['top'], 'REF'), endpoint(['top', 'branch15'], 'GND')],
  });
  assert.throws(() => resolvePageConnectivity(shorted), {
    code: 'PAGE_CONNECTIVITY_INVALID',
    message: 'Explicit bindings merge distinct nets on the same instance',
  });

  const undecided = structuredClone(document);
  const page = undecided.instances.at(-1).ir;
  page.observations.crossings.push({
    id: 'amb',
    wire_a: 'input0',
    wire_b: 'input1',
    geometry: 'X',
    dot: 'absent',
    bridge: 'absent',
    resolution: 'ambiguous',
  });
  page.uncertainties = [
    { target: 'observations.crossings.amb', question: 'Synthetic unresolved crossing?' },
  ];
  assert.throws(() => resolvePageConnectivity(undecided), { code: 'PAGE_CONNECTIVITY_UNRESOLVED' });
}

export function measurePageConnectivity() {
  const results = SIZES.map(([pages, resistors]) => {
    const fixture = makePageFixture(pages, resistors);
    const original = JSON.stringify(fixture);
    assert.ok(Buffer.byteLength(original) < 2 * 1024 * 1024);
    verifyPageFixture(resolvePageConnectivity(fixture), pages, resistors);
    const times = [];
    for (let i = 0; i < WARMUPS + SAMPLES; i++) {
      const start = performance.now();
      const result = resolvePageConnectivity(fixture);
      const elapsed = performance.now() - start;
      if (i >= WARMUPS) times.push(elapsed);
      verifyPageFixture(result, pages, resistors);
      assert.equal(JSON.stringify(fixture), original);
    }
    if (pages === 16) verifyBoundaryCases(fixture);
    return {
      instances: pages,
      components: pages * resistors,
      input_nets: pages * (resistors + 1),
      wires: pages * (resistors + 1),
      terminals: pages * resistors * 2,
      groups: pages * (resistors - 1) + 2,
      input_bytes: Buffer.byteLength(original),
      ...summarize(times),
    };
  });
  return {
    scope: 'offline-validated-declared-page-bindings',
    environment: {
      os: type(),
      release: release(),
      arch: arch(),
      cpu: cpus()[0]?.model,
      node: process.version,
    },
    warmups: WARMUPS,
    samples: SAMPLES,
    process_peak_rss_kib: process.resourceUsage().maxRSS,
    boundary_cases: [
      '17_instances',
      '2049_local_nets',
      'explicit_transitive_short',
      'ambiguous_crossing',
    ],
    results,
  };
}

let direct = false;
try {
  direct =
    !!process.argv[1] &&
    realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url));
} catch {
  // Importing the benchmark does not run or print it.
}
if (direct) {
  assert.equal(process.argv.length, 2);
  console.log(JSON.stringify(measurePageConnectivity(), null, 2));
}
