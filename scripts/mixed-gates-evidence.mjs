#!/usr/bin/env node
/** Fixed P1 inputs and supplied-group checks. No renderer process, network, or profile. */
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TextDecoder } from 'node:util';

import { parseUniqueJson } from '../src/core/json-text.js';
import { executionPolicy } from '../src/render/executor.js';
import { renderSchematic } from '../src/render/index.js';
import { verifyReadbackEvidence } from '../src/render/readback-evidence.js';
import { readBounded, readUniqueJson } from './bounded-read.mjs';
import { readGateOperations, readGates } from './readback-gate-svg.mjs';

const FIXTURE = new URL('../tests/fixtures/mixed-gates.ir.json', import.meta.url);
const FIXTURE_SHA = '56d3f82cb6109255cebcbeec5e6997c20229d4a16bc5e6c2b46f29b0dd14c9b3';
const TOPOLOGY = 'e0108933379f578b6fbcceeb88a15fdf1bfb7019a7d8813303884429e4f11187';
const CASES = new Map([
  [
    'circuitikz-default',
    ['circuitikz', 'tex', 1069, '93cd80267871ca0779dded4e4872c8dde2003180b289e85d03de1d2310bfe7ae'],
  ],
  [
    'schemdraw-default',
    ['schemdraw', 'py', 1556, '639b4ac22c6c9dd2e85baec7ffb55a9cd95ebc37f87b142dd8c4e5c9440efbe6'],
  ],
  [
    'circuitikz-rectangular',
    ['circuitikz', 'tex', 1071, '3283be7b97469b6ad8a832e89f23da2c756e0f4e3bfaae9394a9143800cc235c'],
  ],
]);
const EVIDENCE_LIMIT = 64 * 1024;
const { sourceLimitBytes, artifactLimitBytes } = executionPolicy();
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const digest = (data) => createHash('sha256').update(data).digest('hex');
const fail = (code) => {
  throw Object.assign(new Error(code), { code });
};

function irFixture() {
  const bytes = readBounded(FIXTURE, EVIDENCE_LIMIT, 'fixed mixed-gates fixture');
  if (digest(bytes) !== FIXTURE_SHA) fail('FIXTURE_DRIFT');
  return parseUniqueJson(utf8.decode(bytes));
}

function generate(ir, name) {
  if (!CASES.has(name)) fail('UNKNOWN_CASE');
  const [backend, source_format, source_bytes, source_sha256] = CASES.get(name);
  const rectangular = name === 'circuitikz-rectangular';
  const rendered = renderSchematic(ir, {
    backend,
    ...(rectangular
      ? {
          preset: 'custom',
          category_overrides: {
            logic_basic: { system: 'IEC', standard: 'IEC 60617:2026 DB', style: 'rectangular' },
          },
        }
      : { preset: 'default' }),
  });
  if (
    rendered.format !== source_format ||
    Buffer.byteLength(rendered.source) !== source_bytes ||
    digest(rendered.source) !== source_sha256 ||
    rendered.report.topology_fingerprint !== TOPOLOGY ||
    rendered.report.source_execution !== 'not-executed' ||
    rendered.report.claim_strict_compliance !== false
  ) {
    fail('SOURCE_DRIFT');
  }
  const expectedShape = rectangular ? 'rectangular' : 'distinctive-shape';
  if (
    !['U1', 'U2'].every((id) =>
      rendered.report.components.some((row) => row.id === id && row.logic_shape === expectedShape),
    )
  ) {
    fail('SOURCE_DRIFT');
  }
  return {
    name,
    backend,
    source_format,
    source_bytes,
    source_sha256,
    logic_shape: expectedShape,
    rendered,
  };
}

function compareLabels(ir, svg, artifactSha256) {
  const read = readGates(svg);
  if (read.problems.length) fail('READBACK_INCOMPLETE');
  const key = (id, pin) => JSON.stringify([id, pin]);
  const expected = new Map(
    ir.components.flatMap(({ id, terminals }) =>
      Object.entries(terminals).map(([pin, net]) => [key(id, pin), net]),
    ),
  );
  const actual = new Map();
  for (const { id, pins } of read.bodies) {
    for (const { pin, net } of pins) {
      const terminal = key(id, pin);
      if (actual.has(terminal)) fail('READBACK_INCOMPLETE');
      actual.set(terminal, net);
    }
  }
  const mismatched = [...new Set([...expected.keys(), ...actual.keys()])]
    .filter((terminal) => expected.get(terminal) !== actual.get(terminal))
    .sort()
    .map((terminal) => JSON.parse(terminal));
  const reference = Object.entries(ir.nets).find(([, net]) => net.spice_ground === true)?.[0];
  const referenceMatches = read.groundNet === reference;
  return {
    schema_version: 'mixed-gates-label-check/1.0',
    scope: 'fixed-fixture-normalized-terminal-labels-only',
    artifact_sha256: artifactSha256,
    expected_terminals: expected.size,
    observed_terminals: actual.size,
    mismatched_terminals: mismatched,
    reference_label_matches: referenceMatches,
    matches: !mismatched.length && referenceMatches,
  };
}

const OPERATIONS = new Map([
  ['logic_basic.and', 'AND'],
  ['logic_basic.or', 'OR'],
]);

function compareOperations(ir, svg, artifactSha256) {
  const read = readGateOperations(svg);
  if (read.problems.length) fail('READBACK_INCOMPLETE');
  const expected = ir.components
    .filter(({ type }) => OPERATIONS.has(type))
    .map(({ id, type }) => [id, OPERATIONS.get(type)]);
  const observed = new Map();
  for (const { component_id, operation } of read.gates) {
    if (observed.has(component_id) || !expected.some(([id]) => id === component_id))
      fail('READBACK_INCOMPLETE');
    observed.set(component_id, operation);
  }
  if (observed.size !== expected.length) fail('READBACK_INCOMPLETE');
  const gate_captions = expected.map(([component_id, want]) => ({
    component_id,
    expected: want,
    observed: observed.get(component_id),
  }));
  return {
    schema_version: 'mixed-gates-operation-caption-check/1.0',
    scope: 'fixed-fixture-operation-captions-only',
    fixture_sha256: FIXTURE_SHA,
    artifact_sha256: artifactSha256,
    gate_captions,
    matches: gate_captions.every(({ expected: want, observed: got }) => want === got),
  };
}

export function main(args) {
  const [action, name, sourcePath, artifactPath, evidencePath] = args;
  if (action === 'manifest' && args.length === 1) {
    const ir = irFixture();
    return {
      schema_version: 'mixed-gates-source-manifest/1.0',
      scope: 'frozen-source-only',
      fixture_sha256: FIXTURE_SHA,
      topology_fingerprint: TOPOLOGY,
      source_execution: 'not-executed',
      strict_compliance: false,
      candidates: [...CASES.keys()].map((key) => {
        const { rendered: _, ...descriptor } = generate(ir, key);
        return descriptor;
      }),
    };
  }
  if (action === 'source' && args.length === 2) return generate(irFixture(), name).rendered.source;
  if (action === 'labels' && args.length === 2) {
    const bytes = readBounded(name, artifactLimitBytes, 'artifact');
    return compareLabels(irFixture(), utf8.decode(bytes), digest(bytes));
  }
  if (action === 'operations' && args.length === 2) {
    const bytes = readBounded(name, artifactLimitBytes, 'artifact');
    return compareOperations(irFixture(), utf8.decode(bytes), digest(bytes));
  }
  if (action !== 'check' || args.length !== 5) fail('USAGE');
  const ir = irFixture();
  const entry = generate(ir, name);
  const bytes = readBounded(sourcePath, sourceLimitBytes, 'source');
  if (bytes.length !== entry.source_bytes || digest(bytes) !== entry.source_sha256)
    fail('SOURCE_DRIFT');
  const artifact = readBounded(artifactPath, artifactLimitBytes, 'artifact');
  // Catch supplying the checkout's own preview by mistake; arbitrary bytes still do not prove execution.
  if (artifact.equals(Buffer.from(entry.rendered.svg))) fail('BUILTIN_PREVIEW');
  const evidence = readUniqueJson(evidencePath, EVIDENCE_LIMIT, 'readback observations');
  return {
    schema_version: 'mixed-gates-readback-check/1.0',
    scope: 'frozen-source-and-supplied-groups-only',
    candidate: name,
    ...verifyReadbackEvidence({
      ir,
      backend: entry.backend,
      source: utf8.decode(bytes),
      artifact,
      evidence,
    }),
  };
}

if (process.argv[1] && resolve(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    const result = main(process.argv.slice(2));
    process.stdout.write(
      typeof result === 'string' ? result : `${JSON.stringify(result, null, 2)}\n`,
    );
    if (result.matches === false) process.exitCode = 2;
  } catch (error) {
    const codes = [
      'BUILTIN_PREVIEW',
      'FIXTURE_DRIFT',
      'SOURCE_DRIFT',
      'UNKNOWN_CASE',
      'USAGE',
      'READBACK_EVIDENCE_INVALID',
      'READBACK_EVIDENCE_MISMATCH',
      'READBACK_INCOMPLETE',
    ];
    const code = codes.includes(error?.code) ? error.code : 'INVALID_INPUT';
    process.stderr.write(`mixed-gates-evidence: ${code}\n`);
    process.exitCode = 1;
  }
}
