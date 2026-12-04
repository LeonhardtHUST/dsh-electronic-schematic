import { createHash } from 'node:crypto';
import { TextDecoder } from 'node:util';
import { readBounded } from '../../../scripts/bounded-read.mjs';
import { parseUniqueJson } from '../../../src/core/json-text.js';
import { validateIRLifecycle } from '../../../src/core/ir-lifecycle.js';

const fixtures = new Map([
  [
    'sn74hc00',
    ['sn74hc00n-quad.ir.json', '34afcf7706f73c69d9366134bdc5af66831de416fa724cc65e98f465f5453aaa'],
  ],
  [
    'lm393',
    ['lm393p-pullups.ir.json', 'ae019ed9724ccec2f58e8f48c882b2ad58942b1281aba6a0e95624a105eb2a8f'],
  ],
  [
    'ads8681w',
    [
      'ads8681w-domains.ir.json',
      '7785ce91f49b1cbbb42563202fb84cfaf0f84401898e0abdb3ea4b5b5ee2501c',
    ],
  ],
]);
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/** Pin the historical oracle before parsing it. No supplied SVG selects these bytes. */
export function decodePinnedPackageFixture(kind, bytes) {
  const fixture = fixtures.get(kind);
  if (!fixture || digest(bytes) !== fixture[1])
    throw Object.assign(new Error('fixed package fixture digest mismatch'), {
      code: 'PACKAGE_FIXTURE_MISMATCH',
    });
  const ir = parseUniqueJson(utf8.decode(bytes));
  validateIRLifecycle(ir);
  return ir;
}

export function readbackArguments(args, invalid) {
  if (
    args.length < 1 ||
    args.length > 2 ||
    !args[0] ||
    (args.length === 2 && args[1] !== '--check-names')
  )
    invalid();
  return { file: args[0], checkNames: args.length === 2 };
}

function packageReadback(kind, bytes, groups, checkNames) {
  const artifact_sha256 = digest(bytes);
  if (!checkNames)
    return {
      schema_version: 'schematic-label-observations/1.0',
      artifact_sha256,
      groups: [...groups.values()],
      hidden_power: false,
    };

  // Exact names are a separate, fixed-fixture check. The SVG and caller do
  // not select its oracle. Nothing here reads pin metadata from the SVG.
  const specification = fixtures.get(kind);
  if (!specification) throw new Error('unknown fixed package fixture');
  const [name, fixture_sha256] = specification;
  const file = `tests/fixtures/${name}`;
  const fixtureBytes = readBounded(
    new URL(`../../../${file}`, import.meta.url),
    128 * 1024,
    'fixed package fixture',
  );
  const ir = decodePinnedPackageFixture(kind, fixtureBytes);
  const expected = new Map();
  for (const component of ir.components) {
    for (const table of [
      component.terminals,
      component.power_terminals,
      component.power_unit_connections,
    ]) {
      for (const [pin, net] of Object.entries(table ?? {})) {
        expected.set(JSON.stringify([component.id, pin]), net);
      }
    }
  }
  const observed = new Map();
  for (const [net, { terminals }] of groups) {
    for (const pair of terminals) {
      const key = JSON.stringify(pair);
      if (observed.has(key)) throw new Error('duplicate observed package terminal');
      observed.set(key, net);
    }
  }
  const keys = new Set([...expected.keys(), ...observed.keys()]);
  const mismatched_terminals = [...keys]
    .filter((key) => expected.get(key) !== observed.get(key))
    .sort()
    .map((key) => JSON.parse(key));
  const matches = mismatched_terminals.length === 0;
  return {
    schema_version: 'fixed-package-name-check/1.0',
    scope: 'literal-label-at-fixed-terminal-slots',
    artifact_sha256,
    fixture: { path: file, sha256: fixture_sha256 },
    terminal_count: observed.size,
    reference_ground: 'not-evaluated',
    matches,
    mismatched_terminals,
  };
}

export function publishPackageReadback(kind, bytes, groups, checkNames) {
  const result = packageReadback(kind, bytes, groups, checkNames);
  console.log(JSON.stringify(result, null, 2));
  if (result.matches === false) process.exitCode = 2;
}
