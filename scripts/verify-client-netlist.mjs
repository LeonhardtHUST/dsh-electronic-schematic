#!/usr/bin/env node
/**
 * Compare an EDA-client nominal netlist (ENET-shaped JSON) with the expected pin groups.
 * Read-only: it never touches the client and never rewrites the evidence files.
 */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readUniqueJson } from './bounded-read.mjs';

const INVALID = 'CLIENT_ENET_INVALID';
const MAX_BYTES = 2 * 1024 * 1024;
const invalid = () => {
  throw Object.assign(new Error(INVALID), { code: INVALID });
};
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const name = (value) =>
  typeof value === 'string' && value.length > 0 && value === value.trim() && !/\p{Cc}/u.test(value);
const token = (value) => name(value) && !value.includes('.');

export function groupsFromEnet(document) {
  const container = document?.components;
  const archived = Array.isArray(container);
  if (!archived && !record(container)) invalid();
  const components = archived ? container : Object.values(container);
  if (components.length === 0) invalid();
  const groups = new Map();
  const seen = new Set();
  for (const component of components) {
    if (!record(component)) invalid();
    if (!archived && component.props !== undefined && !record(component.props)) invalid();
    const ref = archived ? component.ref : component.props?.Designator;
    const table = archived ? component.pins : component.pinInfoMap;
    if ((archived || table !== undefined) && !record(table)) invalid();
    const pins = Object.entries(table ?? {});
    const annotation =
      !archived && (ref == null || ref === '' || (name(ref) && ref.startsWith('#')));
    // In the fixed client evidence only annotations/flags can lack a device designator.
    // An anonymous multi-pin row may be a device and must not disappear silently.
    if (annotation ? pins.length > 1 : !token(ref) || ref.startsWith('#') || seen.has(ref))
      invalid();
    if (!annotation) seen.add(ref);
    for (const [pin, info] of pins) {
      if (!token(pin) || (typeof info !== 'string' && (archived || !record(info)))) invalid();
      const net = typeof info === 'string' ? info : info.net;
      if (net == null || net === '') continue; // raw client may enumerate an unconnected pin
      if (!name(net)) invalid();
      if (annotation) continue;
      if (!groups.has(net)) groups.set(net, []);
      groups.get(net).push(`${ref}.${pin}`);
    }
  }
  for (const pins of groups.values()) pins.sort();
  return groups;
}

export function compareGroups(actual, expected) {
  if (!(expected instanceof Map) && !record(expected)) invalid();
  const want = expected instanceof Map ? expected : new Map(Object.entries(expected));
  if (!want.size) invalid();
  const seen = new Set();
  for (const [net, pins] of want) {
    if (!name(net) || !Array.isArray(pins) || !pins.length) invalid();
    for (const pin of pins) {
      if (!name(pin) || pin.startsWith('#') || !/^[^.]+\.[^.]+$/u.test(pin) || seen.has(pin))
        invalid();
      seen.add(pin);
    }
  }
  const nets = [...new Set([...actual.keys(), ...want.keys()])].sort();
  const rows = nets.map((net) => {
    const got = actual.get(net) ?? [];
    const pins = [...(want.get(net) ?? [])].sort();
    return {
      net,
      actual: got,
      expected: pins,
      matches: got.length === pins.length && got.every((pin, index) => pin === pins[index]),
    };
  });
  return { matches: rows.every(({ matches }) => matches), rows };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    if (args.length !== 2) invalid();
    const [enetPath, groupsPath] = args;
    const document = readUniqueJson(enetPath, MAX_BYTES, 'client netlist');
    const expected = readUniqueJson(groupsPath, MAX_BYTES, 'expected pin groups');
    const report = compareGroups(groupsFromEnet(document), expected);
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    process.exitCode = report.matches ? 0 : 2;
  } catch {
    process.stderr.write(`verify-client-netlist: ${INVALID}\n`);
    process.exitCode = 1;
  }
}
