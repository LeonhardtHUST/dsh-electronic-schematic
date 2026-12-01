#!/usr/bin/env node
/**
 * Compare an EDA-client nominal netlist (ENET-shaped JSON) with the expected pin groups.
 * Read-only: it never touches the client and never rewrites the evidence files.
 */
import { readFileSync } from 'node:fs';

/** Accepts the raw ENET shape or the archived simplified shape (ref + pins map). */
function componentsOf(document) {
  const raw = document?.components ?? {};
  if (Array.isArray(raw))
    return raw.map(({ ref, pins }) => ({ ref, pins: Object.entries(pins ?? {}) }));
  return Object.values(raw).map(({ props, pinInfoMap }) => ({
    ref: props?.Designator,
    pins: Object.entries(pinInfoMap ?? {}).map(([pin, info]) => [pin, info]),
  }));
}

export function groupsFromEnet(document) {
  const groups = new Map();
  for (const component of componentsOf(document)) {
    const { ref } = component;
    if (typeof ref !== 'string' || ref.startsWith('#')) continue;
    for (const [pin, info] of component.pins) {
      const net = typeof info === 'string' ? info : info?.net;
      if (typeof net !== 'string' || net === '') continue;
      if (!groups.has(net)) groups.set(net, new Set());
      groups.get(net).add(`${ref}.${pin}`);
    }
  }
  return new Map([...groups].map(([net, pins]) => [net, [...pins].sort()]));
}

export function compareGroups(actual, expected) {
  const want = expected instanceof Map ? expected : new Map(Object.entries(expected ?? {}));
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

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const [enetPath, groupsPath] = process.argv.slice(2);
  const document = JSON.parse(readFileSync(enetPath, 'utf8'));
  const expected = JSON.parse(readFileSync(groupsPath, 'utf8'));
  const report = compareGroups(groupsFromEnet(document), expected);
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  process.exitCode = report.matches ? 0 : 2;
}
