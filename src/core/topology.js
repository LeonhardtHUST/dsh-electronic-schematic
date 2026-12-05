import { assertSafeData, has, uniqueIds, validateIR } from './data.js';
import { crossingLocation, resolveCrossing } from './crossings.js';

export class UnionFind {
  constructor(items) {
    this.parent = new Map(items.map((x) => [x, x]));
  }
  find(x) {
    if (!this.parent.has(x)) throw new Error(`unknown wire: ${x}`);
    let root = x;
    while (this.parent.get(root) !== root) root = this.parent.get(root);
    while (x !== root) {
      const next = this.parent.get(x);
      this.parent.set(x, root);
      x = next;
    }
    return root;
  }
  union(a, b) {
    const x = this.find(a);
    const y = this.find(b);
    if (x !== y) this.parent.set(y, x);
  }
}
const SITE_OBSERVATIONS = [
  ['resolution', 'conflicting resolutions'],
  ['geometry', 'conflicting geometry'],
  ['dot', 'conflicting dot observations'],
  ['bridge', 'conflicting bridge observations'],
  ['endpoint_touches_other_wire', 'conflicting endpoint contacts'],
];

function rememberSite(sites, key, crossing) {
  const evidence = sites.get(key);
  if (!evidence) {
    // Most sites have one observation. Refer to it directly instead of
    // allocating provenance objects for every field on that path.
    sites.set(key, { first: crossing });
    return;
  }
  for (const [field, diagnostic] of SITE_OBSERVATIONS) {
    const value = crossing[field];
    if (value === undefined || value === 'unknown') continue;
    const first = evidence.first[field];
    const previous =
      first === undefined || first === 'unknown' ? evidence.additional?.[field] : evidence.first;
    if (previous && previous[field] !== value)
      throw new Error(
        `crossings ${previous.id}, ${crossing.id}: ${diagnostic} at the same crossing site`,
      );
    // Only allocate supplemental provenance when a later reading supplies a
    // definite field missing in the first one. Never replace that evidence.
    if (!previous) (evidence.additional ??= {})[field] = crossing;
  }
}

export function extractTopology(doc) {
  assertSafeData(doc);
  const { wires = [], crossings = [] } = doc.observations ?? {};
  const names = uniqueIds(wires, 'wire trace');
  uniqueIds(crossings, 'crossing');
  const uf = new UnionFind([...names]);
  const issues = [],
    ambiguous = [],
    labelOwner = new Map(),
    pinOwner = new Map();
  for (const w of wires) {
    for (const label of w.net_labels ?? []) {
      const key = JSON.stringify([w.label_scope ?? 'sheet', label]);
      if (labelOwner.has(key)) uf.union(w.id, labelOwner.get(key));
      labelOwner.set(key, w.id);
    }
    for (const pin of w.pins ?? []) {
      if (pinOwner.has(pin)) uf.union(w.id, pinOwner.get(pin));
      pinOwner.set(pin, w.id);
    }
  }
  const sites = new Map();
  const determinatePairs = new Map();
  for (const cross of crossings) {
    if (!names.has(cross.wire_a) || !names.has(cross.wire_b))
      throw new Error(`crossing ${cross.id}: references unknown wires`);
    if (cross.wire_a === cross.wire_b)
      throw new Error(`crossing ${cross.id}: must reference distinct wires`);
    if (!['connected', 'disconnected', 'ambiguous'].includes(cross.resolution))
      throw new Error(`crossing ${cross.id}: invalid resolution`);
    const { pair, site } = crossingLocation(cross);
    if (site !== null) rememberSite(sites, site, cross);
    if (cross.resolution === 'ambiguous') {
      ambiguous.push(cross.id);
      continue;
    }
    // Without positions we cannot tell whether opposing decisions describe
    // separate crossings. Refuse the assertion rather than guessing a merge.
    const decisions = determinatePairs.get(pair) ?? new Map();
    const opposite = cross.resolution === 'connected' ? 'disconnected' : 'connected';
    const conflicting = decisions.get(opposite);
    if (conflicting && (site === null || conflicting.unlocatedId !== undefined))
      throw new Error(
        `crossings ${conflicting.unlocatedId ?? conflicting.id}, ${cross.id}: cannot distinguish opposed crossing locations`,
      );
    decisions.set(cross.resolution, {
      id: cross.id,
      unlocatedId: site === null ? cross.id : decisions.get(cross.resolution)?.unlocatedId,
    });
    determinatePairs.set(pair, decisions);
    if (cross.resolution === 'connected') uf.union(cross.wire_a, cross.wire_b);
  }
  const groups = new Map();
  for (const w of wires) {
    const root = uf.find(w.id);
    if (!groups.has(root)) groups.set(root, { wires: [], pins: new Set(), net_labels: new Set() });
    const group = groups.get(root);
    group.wires.push(w.id);
    for (const pin of w.pins ?? []) group.pins.add(pin);
    for (const label of w.net_labels ?? []) group.net_labels.add(label);
  }
  const result = [...groups.values()]
    .map((g) => {
      const net_labels = [...g.net_labels].sort();
      if (net_labels.length > 1)
        issues.push(`conflicting net labels on same group: ${net_labels.join(', ')}`);
      return { wires: g.wires.sort(), pins: [...g.pins].sort(), net_labels };
    })
    .sort((a, b) => a.wires[0].localeCompare(b.wires[0]));
  return {
    groups: result,
    ambiguous_crossings: ambiguous.sort(),
    issues,
    safe_for_full_netlist: !ambiguous.length && !issues.length,
  };
}
export function validateTerminalNets(doc) {
  assertSafeData(doc);
  return terminalIssues(doc);
}

// The optional topology is private to this module: only analyzeIR may reuse
// the topology it just derived from the same normalized observations.
function terminalIssues(doc, currentTopology) {
  const issues = [],
    ids = new Set(),
    pinNets = new Map(),
    nets = doc.nets ?? {};
  for (const c of doc.components ?? []) {
    if (ids.has(c.id)) issues.push(`duplicate component id: ${c.id}`);
    ids.add(c.id);
    const merged = {};
    for (const field of ['terminals', 'power_terminals', 'power_unit_connections']) {
      const extension = field === 'power_unit_connections';
      if (extension && !has(c, field)) continue;
      const table = extension ? c[field] : (c[field] ?? {});
      if (extension && (table === null || typeof table !== 'object' || Array.isArray(table))) {
        issues.push(`${c.id}.${field}: terminal mapping must be a JSON record`);
        continue;
      }
      for (const [pin, net] of Object.entries(table)) {
        if (extension && !pin.trim()) {
          issues.push(`${c.id}.${field}[${JSON.stringify(pin)}]: pin name must not be blank`);
          continue;
        }
        if (extension && net !== null && (typeof net !== 'string' || !net.trim())) {
          issues.push(`${c.id}.${field}.${pin}: net must be null or a nonblank string`);
          continue;
        }
        if (extension && net !== null && !has(nets, net)) {
          issues.push(`${c.id}.${field}.${pin}: undeclared net ${net}`);
          continue;
        }
        if (has(merged, pin) && merged[pin] !== net)
          issues.push(`${c.id}.${pin}: conflicting terminal assignments`);
        merged[pin] = net;
        if (!extension && net !== null && !has(nets, net))
          issues.push(`${c.id}.${pin}: undeclared net ${net}`);
        pinNets.set(`${c.id}.${pin}`, net);
      }
    }
  }
  let topology;
  try {
    topology = currentTopology ?? extractTopology(doc);
  } catch (error) {
    return [...issues, error.message];
  }
  for (const g of topology.groups) {
    const assigned = new Set(g.net_labels);
    for (const label of g.net_labels)
      if (!has(nets, label)) issues.push(`undeclared observed net label: ${label}`);
    for (const pin of g.pins) {
      if (!pinNets.has(pin)) issues.push(`unknown observed component/pin reference: ${pin}`);
      else if (pinNets.get(pin) !== null) assigned.add(pinNets.get(pin));
    }
    if (assigned.size > 1)
      issues.push(
        `semantic nets conflict in ${g.wires.join(', ')}: ${[...assigned].sort().join(', ')}`,
      );
  }
  return [...issues, ...topology.issues];
}
// Semantic claims never override visible contrary evidence or unresolved bare Xs.
export function analyzeIR(ir) {
  const validation = validateIR(ir);
  if (!validation.valid) return { ...validation, crossings: [], topology: null };
  const errors = [],
    interpretation = ir.interpretation;
  // A direct IR submission can still describe an image observation. Treat an
  // explicit Reader record as image-derived too, regardless of the source label.
  const imageDerived =
    ['photo', 'scan', 'screenshot'].includes(ir.source.kind) || has(ir.provenance ?? {}, 'reader');
  const crossings = ir.observations.crossings.map((cross) => {
    const observed = resolveCrossing(cross, {
      convention: interpretation.crossing_convention,
      convention_verified: interpretation.convention_verified ?? false,
    });
    const hasEvidence = ['geometry', 'dot', 'bridge', 'endpoint_touches_other_wire'].some((key) =>
      has(cross, key),
    );
    const userConfirmed = cross.user_confirmation?.kind === 'user-confirmation';
    if (imageDerived && !userConfirmed && !hasEvidence && cross.resolution !== 'ambiguous') {
      errors.push(
        `crossing ${cross.id}: a determinate image crossing requires local observation evidence or user confirmation`,
      );
      // Do not let a rejected image claim join traces in the diagnostic topology.
      return { ...cross, ...observed };
    }
    if (!userConfirmed && hasEvidence && cross.resolution !== observed.resolution)
      errors.push(
        `crossing ${cross.id}: declared ${cross.resolution} conflicts with evidence (${observed.resolution})`,
      );
    return userConfirmed ? { ...cross } : { ...cross, ...(hasEvidence ? observed : {}) };
  });
  const normalized = { ...ir, observations: { ...ir.observations, crossings } };
  let topology = null;
  try {
    topology = extractTopology(normalized);
    errors.push(...terminalIssues(normalized, topology));
    uniqueIds(ir.components, 'component');
    // Circuit identifiers cannot make pin-reference parsing ambiguous.
    for (const c of ir.components)
      if (c.id.includes('.')) errors.push(`component id contains pin separator: ${c.id}`);
  } catch (error) {
    errors.push(error.message);
  }
  const valid = errors.length === 0;
  // Keep the normalized groups for diagnosis without advertising readiness
  // when observations contradict declarations or terminal assignments.
  if (topology && !valid) topology.safe_for_full_netlist = false;
  return { valid, errors: [...new Set(errors)], crossings, topology };
}
