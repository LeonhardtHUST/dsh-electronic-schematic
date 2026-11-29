#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TextDecoder } from 'node:util';
import { assertSafeData } from '../src/core/data.js';
import { validateIRLifecycle } from '../src/core/ir-lifecycle.js';
import { UnionFind } from '../src/core/topology.js';
import { readBounded } from './bounded-read.mjs';

const INPUT = 'schematic-pages/0.1';
const OUTPUT = 'schematic-page-groups/0.1';
const INVALID = 'PAGE_CONNECTIVITY_INVALID';
const UNRESOLVED = 'PAGE_CONNECTIVITY_UNRESOLVED';
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_INSTANCES = 16;
const MAX_BINDINGS = 512;
const MAX_NETS = 2048;
const MAX_TERMINALS = 4096;
const MAX_OBSERVATIONS = 4096;

function fail(message, code = INVALID) {
  throw Object.assign(new Error(message), { code });
}
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const exact = (value, keys) =>
  isRecord(value) &&
  Object.keys(value).length === keys.length &&
  keys.every((key) => Object.hasOwn(value, key));
const segment = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value);
const pathIsValid = (path) =>
  Array.isArray(path) && path.length > 0 && path.length <= 8 && path.every(segment);
const identifier = (value) => {
  if (typeof value !== 'string' || !value.length || value.length > 256 || value.trim() !== value)
    return false;
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if (code < 32 || (code >= 127 && code <= 159)) return false;
  }
  return true;
};
const keyOf = (value) => JSON.stringify(value);
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function pageGraph(instance, counts, nets) {
  const { path, ir } = instance;
  if (!isRecord(ir)) fail('An instance requires a v1 IR object');
  const listSize = (value) => (Array.isArray(value) ? value.length : 0);
  counts.nets += isRecord(ir.nets) ? Object.keys(ir.nets).length : 0;
  counts.observations += listSize(ir.observations?.wires) + listSize(ir.observations?.crossings);
  if (
    counts.nets > MAX_NETS ||
    counts.observations > MAX_OBSERVATIONS ||
    listSize(ir.components) > MAX_TERMINALS
  )
    fail('Document exceeds prototype bounds');
  let checked;
  try {
    checked = validateIRLifecycle(ir);
  } catch (error) {
    if (error?.code === 'IR_UNCERTAINTY_MISSING')
      fail('Instance has an unresolved crossing', UNRESOLVED);
    fail('Instance IR did not satisfy v1 validation');
  }
  if (
    !['born-digital', 'verified', 'author-confirmed'].includes(ir.read_status) ||
    checked.topology.ambiguous_crossings.length ||
    ir.uncertainties?.length
  )
    fail('Instance must have determinate connectivity', UNRESOLVED);
  if (!ir.components.length || !Object.keys(ir.nets).length)
    fail('Instance must declare components and nets', UNRESOLVED);
  const local = new Map();
  for (const [name, meta] of Object.entries(ir.nets)) {
    if (!identifier(name)) fail('Invalid instance net identity');
    const entry = {
      instanceKey: keyOf(path),
      terminals: [],
      referenceGround: meta.spice_ground === true,
    };
    local.set(name, entry);
    nets.set(keyOf([path, name]), entry);
  }
  for (const component of ir.components) {
    if (!identifier(component.id)) fail('Invalid instance component identity');
    if (component.pins_unobserved?.length) fail('Unobserved terminal', UNRESOLVED);
    const pins = new Map();
    for (const table of [
      component.terminals,
      component.power_terminals,
      component.power_unit_connections,
    ]) {
      if (table === undefined) continue;
      // Lifecycle validation already guards conflicting assignments across tables.
      for (const [pin, net] of Object.entries(table)) {
        if (!identifier(pin) || !local.has(net))
          fail('Terminal has no valid local net', UNRESOLVED);
        pins.set(pin, net);
      }
    }
    if (!pins.size) fail('Component has no resolved terminals', UNRESOLVED);
    counts.terminals += pins.size;
    if (counts.terminals > MAX_TERMINALS) fail('Document exceeds prototype bounds');
    for (const [pin, net] of pins) local.get(net).terminals.push([path, component.id, pin]);
  }
  if ([...local.values()].some(({ terminals }) => !terminals.length))
    fail('A declared net does not have any terminal', UNRESOLVED);
}

/** Offline evidence prototype: does not flatten or produce editable/simulatable IR. */
export function resolvePageConnectivity(document) {
  try {
    assertSafeData(document);
  } catch {
    fail('Wrapper must contain only JSON data');
  }
  if (
    !exact(document, ['schema_version', 'instances', 'global_nets', 'port_links']) ||
    document.schema_version !== INPUT ||
    !Array.isArray(document.instances) ||
    !document.instances.length ||
    document.instances.length > MAX_INSTANCES ||
    !Array.isArray(document.global_nets) ||
    document.global_nets.length > MAX_BINDINGS ||
    !Array.isArray(document.port_links) ||
    document.port_links.length > MAX_BINDINGS
  )
    fail('Expected a bounded schematic-pages wrapper');

  const paths = new Set();
  let roots = 0;
  for (const instance of document.instances) {
    if (!exact(instance, ['path', 'ir']) || !pathIsValid(instance.path))
      fail('Invalid instance path');
    const key = keyOf(instance.path);
    if (paths.has(key)) fail('Duplicate instance path');
    paths.add(key);
    if (instance.path.length === 1) roots++;
  }
  if (roots !== 1) fail('Exactly one root instance is required');
  for (const { path } of document.instances) {
    if (path.length > 1 && !paths.has(keyOf(path.slice(0, -1)))) fail('Instance parent is missing');
  }

  const nets = new Map();
  const counts = { nets: 0, terminals: 0, observations: 0 };
  for (const instance of document.instances) pageGraph(instance, counts, nets);
  const uf = new UnionFind([...nets.keys()]);
  function endpoint(value) {
    if (
      !exact(value, ['instance', 'net']) ||
      !pathIsValid(value.instance) ||
      !identifier(value.net)
    )
      fail('Invalid explicit endpoint');
    const key = keyOf([value.instance, value.net]);
    if (!nets.has(key)) fail('Explicit endpoint is not a declared net');
    return key;
  }

  const globalIds = new Set(),
    globalOwner = new Map();
  for (const binding of document.global_nets) {
    if (
      !exact(binding, ['id', 'endpoints']) ||
      !segment(binding.id) ||
      globalIds.has(binding.id) ||
      !Array.isArray(binding.endpoints) ||
      binding.endpoints.length < 2 ||
      binding.endpoints.length > MAX_NETS
    )
      fail('Invalid global binding');
    globalIds.add(binding.id);
    let first;
    for (const entry of binding.endpoints) {
      const local = endpoint(entry);
      if (globalOwner.has(local)) fail('A local net has duplicate or conflicting global bindings');
      globalOwner.set(local, binding.id);
      if (first === undefined) first = local;
      else uf.union(first, local);
    }
  }

  const parentOf = new Set();
  for (const link of document.port_links) {
    if (!exact(link, ['from', 'to'])) fail('Invalid port link');
    const from = endpoint(link.from),
      to = endpoint(link.to);
    const left = link.from.instance,
      right = link.to.instance;
    const [parent, child] = left.length < right.length ? [left, right] : [right, left];
    const childKey = child === left ? from : to;
    if (child.length !== parent.length + 1 || keyOf(child.slice(0, -1)) !== keyOf(parent))
      fail('Port links must join adjacent parent and child instances');
    if (parentOf.has(childKey)) fail('A child port net has more than one parent binding');
    parentOf.add(childKey);
    uf.union(from, to);
  }

  const groups = new Map();
  const names = new Map();
  const seenPages = new Map();
  for (const [key, entry] of nets) {
    const root = uf.find(key);
    const pages = seenPages.get(root) ?? new Set();
    if (pages.has(entry.instanceKey))
      fail('Explicit bindings merge distinct nets on the same instance');
    pages.add(entry.instanceKey);
    seenPages.set(root, pages);
    const group = groups.get(root) ?? { terminals: [], referenceGround: false };
    group.terminals.push(...entry.terminals);
    group.referenceGround ||= entry.referenceGround;
    groups.set(root, group);
    if (globalOwner.has(key)) {
      const id = globalOwner.get(key);
      if (names.has(root) && names.get(root) !== id)
        fail('Distinct global declarations are shorted by explicit links');
      names.set(root, id);
    }
  }
  const ordered = [...groups.values()];
  if (ordered.filter(({ referenceGround }) => referenceGround).length > 1)
    fail('Multiple disconnected explicit reference grounds');
  // Copy paths out of the input. Result mutations cannot change caller data.
  for (const group of ordered) {
    group.terminals = group.terminals.map(([path, id, pin]) => [[...path], id, pin]);
    group.terminals.sort((a, b) => compare(keyOf(a), keyOf(b)));
  }
  ordered.sort((a, b) => compare(keyOf(a.terminals[0]), keyOf(b.terminals[0])));
  return { schema_version: OUTPUT, groups: ordered };
}

function parseWrapper(text) {
  // Restrict depth and detect duplicate decoded keys before handing data to
  // the core validator; JSON.parse alone would silently select the last key.
  const stack = [];
  let previous;
  let tokens = 0;
  for (const [token] of text.matchAll(/"(?:\\[\s\S]|[^"\\])*"|[{}[\]:,]|[^{}[\]:,"\s]+/g)) {
    if (++tokens > 120_000) fail('Wrapper exceeds token limit');
    if (token === '{' || token === '[') {
      stack.push(token === '{' ? new Set() : null);
      if (stack.length > 48) fail('Wrapper exceeds nesting limit');
    } else if (token === '}' || token === ']') {
      if (!stack.length) fail('Malformed wrapper');
      stack.pop();
    } else if (token === ':') {
      const keys = stack.at(-1);
      if (!keys || !previous?.startsWith('"')) fail('Malformed wrapper');
      const key = JSON.parse(previous);
      if (keys.has(key)) fail('Wrapper contains duplicate keys');
      keys.add(key);
    }
    previous = token;
  }
  return JSON.parse(text);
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
    const args = process.argv.slice(2);
    if (args.length !== 1 || !args[0]) fail('One wrapper file is required');
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
      readBounded(args[0], MAX_BYTES, 'page wrapper'),
    );
    process.stdout.write(`${JSON.stringify(resolvePageConnectivity(parseWrapper(text)))}\n`);
  } catch (error) {
    process.stderr.write(`${error?.code === UNRESOLVED ? UNRESOLVED : INVALID}\n`);
    process.exitCode = 1;
  }
}
