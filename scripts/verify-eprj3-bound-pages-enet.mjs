#!/usr/bin/env node
/** Offline pin-for-pin gate for the fixed two-sheet project's native JLCEDA ENET. */
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { TextDecoder } from 'node:util';
import { fileURLToPath } from 'node:url';
import { assertSafeData } from '../src/core/data.js';
import { parseUniqueJson } from '../src/core/json-text.js';
import { readBounded } from './bounded-read.mjs';

const INVALID = 'BOUND_PAGES_ENET_UNSUPPORTED';
const MAX_BYTES = 256 * 1024;
export const GROUPS = Object.freeze({
  NET_1: ['R1.1', 'R3.1'],
  NET_2: ['R3.2', 'R4.1'],
  NET_4: ['R1.2', 'R2.1'],
  REF: ['R2.2', 'R4.2'],
});
const expected = new Map(
  Object.entries(GROUPS).flatMap(([net, pins]) => pins.map((pin) => [pin, net])),
);
const expectedRefs = new Set(['R1', 'R2', 'R3', 'R4']);
const isRecord = (data) => data !== null && typeof data === 'object' && !Array.isArray(data);
const isName = (data) =>
  typeof data === 'string' &&
  data.length > 0 &&
  data.length <= 128 &&
  data.trim() === data &&
  Array.from(data).every((ch) => ch.charCodeAt(0) >= 32 && ch.charCodeAt(0) !== 127);
const invalid = () => {
  throw new Error(INVALID);
};

export function verifyBoundPagesEnet(document) {
  assertSafeData(document);
  if (
    !isRecord(document) ||
    document.version !== '2.0.0' ||
    !isName(document.projectId) ||
    !isRecord(document.components)
  )
    invalid();
  const components = Object.values(document.components);
  if (components.length === 0 || components.length > 32) invalid();

  const actual = new Map();
  const seen = new Set();
  let ignoredComponents = 0;
  let ignoredTerminals = 0;
  let pinlessDevices = 0;
  for (const component of components) {
    if (
      !isRecord(component) ||
      (component.props !== undefined && !isRecord(component.props)) ||
      (component.pinInfoMap !== undefined && !isRecord(component.pinInfoMap))
    )
      invalid();
    const ref = component.props?.Designator;
    const pins = Object.entries(component.pinInfoMap ?? {});
    if (pins.length > 16) invalid();
    for (const [pin, data] of pins) {
      if (
        !/^\d{1,6}$/u.test(pin) ||
        !isRecord(data) ||
        (data.net != null && data.net !== '' && !isName(data.net))
      )
        invalid();
    }
    // Fixture conventions, not a general ENET component classifier. A pinless
    // named device is still a device, except for the fixture's explicit REF flag.
    if (
      ref === undefined ||
      ref === null ||
      ref === '' ||
      (isName(ref) && ref.startsWith('#') && ref.length > 1) ||
      (ref === 'REF' && pins.length === 0)
    ) {
      // The fixture has only pinless labels and single-pin flags/ports. An
      // unidentified multi-pin record cannot be omitted from a full pin check.
      if (pins.length > 1) invalid();
      ignoredComponents += 1;
      ignoredTerminals += pins.length;
      continue;
    }
    if (!isName(ref) || !/^[A-Z][A-Z0-9_-]{0,31}$/u.test(ref) || seen.has(ref)) invalid();
    seen.add(ref);
    if (!pins.length) pinlessDevices++;
    for (const [pin, data] of pins) actual.set(`${ref}.${pin}`, data.net || null);
  }

  const missing = [...expected.keys()].filter((pin) => !actual.has(pin)).sort();
  const unconnected = [...expected.keys()].filter((pin) => actual.get(pin) === null).sort();
  const extraTerminals = [...actual.keys()].filter((pin) => !expected.has(pin)).length;
  const extraDesignators = [...seen].filter((ref) => !expectedRefs.has(ref)).length;
  const labelsDiffer = [...expected]
    .filter(([pin, net]) => actual.has(pin) && actual.get(pin) !== null && actual.get(pin) !== net)
    .map(([pin]) => pin)
    .sort();
  const splitGroups = Object.entries(GROUPS)
    .filter(([, pins]) => new Set(pins.map((pin) => actual.get(pin)).filter(Boolean)).size > 1)
    .map(([net]) => net);
  const byNet = new Map();
  for (const [pin, originalNet] of expected) {
    const net = actual.get(pin);
    if (!net) continue;
    if (!byNet.has(net)) byNet.set(net, new Set());
    byNet.get(net).add(originalNet);
  }
  const mergedGroups = [...byNet.values()]
    .filter((groups) => groups.size > 1)
    .map((groups) => [...groups].sort())
    .sort((a, b) => a.join(',').localeCompare(b.join(',')));
  const topologyMatches =
    missing.length +
      unconnected.length +
      extraTerminals +
      extraDesignators +
      splitGroups.length +
      mergedGroups.length ===
    0;
  return {
    scope: 'fixed-two-sheet-enet-content-only',
    ignored_components: ignoredComponents,
    ignored_terminals: ignoredTerminals,
    pinless_devices: pinlessDevices,
    topology_matches: topologyMatches,
    names_and_topology_match: topologyMatches && labelsDiffer.length === 0,
    observed_terminals: actual.size,
    missing,
    unconnected,
    extra_terminal_count: extraTerminals,
    extra_designator_count: extraDesignators,
    renamed_or_reassigned: labelsDiffer,
    split_groups: splitGroups,
    merged_groups: mergedGroups,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    const [path, flag, pinned] = args;
    if (
      !path ||
      (args.length !== 1 &&
        !(
          args.length === 3 &&
          flag === '--expected-sha256' &&
          pinned.length === 64 &&
          /^[a-f0-9]{64}$/u.test(pinned)
        ))
    )
      invalid();
    const bytes = readBounded(path, MAX_BYTES, 'native ENET');
    const artifact_sha256 = createHash('sha256').update(bytes).digest('hex');
    let result;
    if (pinned !== undefined && artifact_sha256 !== pinned) {
      // A different artifact must not supply content evidence for the pinned one.
      result = {
        scope: 'native-enet-bytes-only',
        artifact_sha256,
        artifact_sha256_matches: false,
        reason: 'artifact-digest-mismatch',
      };
    } else {
      // Preserve BOM during decoding so we strip exactly one, not two. The hash
      // covers all original bytes, even that prefix and trailing whitespace.
      const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
        .decode(bytes)
        .replace(/^\uFEFF/u, '');
      result = {
        artifact_sha256,
        ...(pinned === undefined ? {} : { artifact_sha256_matches: true }),
        ...verifyBoundPagesEnet(parseUniqueJson(text)),
      };
    }
    console.log(JSON.stringify(result, null, 2));
    if (!result.names_and_topology_match) process.exitCode = 2;
  } catch {
    console.error(INVALID);
    process.exitCode = 1;
  }
}
