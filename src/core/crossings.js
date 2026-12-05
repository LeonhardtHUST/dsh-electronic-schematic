import { assertSafeData } from './data.js';

export const CONVENTIONS = Object.freeze([
  'dot_plain',
  'dot_bridge',
  'plain_bridge',
  'unknown',
  'mixed',
]);
const conflictingMarks = (dot, bridge) => dot === 'present' && bridge === 'present';

// Distinguish the unordered wire pair from its individual crossing sites.
// Never infer a site from proximity or from a missing coordinate.
export function crossingLocation({ wire_a, wire_b, xy }) {
  if (
    typeof wire_a !== 'string' ||
    !wire_a ||
    typeof wire_b !== 'string' ||
    !wire_b ||
    wire_a === wire_b
  )
    return { pair: null, site: null };
  const pair = JSON.stringify([wire_a, wire_b].sort());
  const site =
    Array.isArray(xy) && xy.length === 2 && xy.every(Number.isFinite)
      ? JSON.stringify([pair, xy])
      : null;
  return { pair, site };
}

export function inferConvention(crossings) {
  assertSafeData(crossings);
  const sites = new Map();
  const pairs = new Map();
  const PRESENT = 1;
  const ABSENT = 2;
  const CONFLICT = PRESENT | ABSENT;
  const mark = (value) => (value === 'present' ? PRESENT : value === 'absent' ? ABSENT : 0);
  for (const x of crossings) {
    const { pair, site: located } = crossingLocation(x);
    if (pair !== null) {
      const inventory = pairs.get(pair) ?? { count: 0, unlocated: false };
      inventory.count++;
      inventory.unlocated ||= located === null;
      pairs.set(pair, inventory);
    }
    const key = located ?? Symbol();
    const site = sites.get(key) ?? {
      pair,
      observedX: false,
      otherGeometry: false,
      dot: 0,
      bridge: 0,
    };
    site.observedX ||= x.geometry === 'X';
    site.otherGeometry ||= x.geometry !== undefined && x.geometry !== 'X';
    site.dot |= mark(x.dot);
    site.bridge |= mark(x.bridge);
    sites.set(key, site);
  }
  // Repeated sightings count once. Convention hints require an observed X;
  // a missing geometry may not stand in for one. Conflicting marks or explicit
  // geometry disagreements at the same site do not support a hint.
  let dots = 0;
  let bridges = 0;
  for (const { pair, observedX, otherGeometry, dot, bridge } of sites.values()) {
    const inventory = pairs.get(pair);
    // With repeated sightings of a pair, a missing site could be a separate
    // event or a rival account of a known one. Do not count either as independent.
    if (inventory?.unlocated && inventory.count > 1) continue;
    if (
      !observedX ||
      otherGeometry ||
      dot === CONFLICT ||
      bridge === CONFLICT ||
      (dot === PRESENT && bridge === PRESENT)
    )
      continue;
    if (dot === PRESENT) dots++;
    if (bridge === PRESENT) bridges++;
  }
  return {
    convention: dots && bridges ? 'dot_bridge' : 'unknown',
    certainty: dots && bridges ? 'suggestive' : 'insufficient',
    candidates:
      dots && bridges
        ? ['dot_bridge', 'mixed']
        : dots
          ? ['dot_plain', 'dot_bridge', 'mixed']
          : bridges
            ? ['dot_bridge', 'plain_bridge', 'mixed']
            : [...CONVENTIONS.slice(0, 3), 'mixed'],
    evidence: { dots, bridges },
  };
}
export function resolveCrossing(
  event,
  { convention = 'unknown', convention_verified = false } = {},
) {
  assertSafeData(event);
  if (!CONVENTIONS.includes(convention)) throw new Error(`unsupported convention: ${convention}`);
  if (typeof convention_verified !== 'boolean')
    throw new Error('convention_verified must be boolean');
  const { id = '?', geometry, dot = 'unknown', bridge = 'unknown' } = event;
  if (![dot, bridge].every((x) => ['present', 'absent', 'unknown'].includes(x)))
    throw new Error('invalid observed mark');
  if (geometry !== undefined && !['X', 'T', 'collinear', 'other'].includes(geometry))
    throw new Error('unknown crossing geometry');
  const result = (resolution, reason, evidence_strength) => ({
    id,
    resolution,
    reason,
    evidence_strength,
  });
  if (conflictingMarks(dot, bridge))
    return result('ambiguous', 'conflicting dot and bridge observations', 'conflict');
  if (bridge === 'present')
    return result('disconnected', 'visible conductor overpass bridge', 'direct');
  if (dot === 'present') return result('connected', 'visible junction dot', 'direct');
  if (geometry === 'T' && event.endpoint_touches_other_wire === true && bridge === 'absent')
    return result('connected', 'clear T-intersection with contacting endpoint', 'geometric');
  // Legacy previews may draw an X when geometry was omitted, but that visual
  // fallback is not an observation and cannot invoke a convention-only rule.
  if (geometry !== 'X')
    return result('ambiguous', 'insufficient geometry and connection evidence', 'insufficient');
  if (dot === 'absent' && bridge === 'absent') {
    if (convention === 'dot_plain' && convention_verified)
      return result(
        'disconnected',
        'plain crossing per verified dot/plain convention',
        'convention',
      );
    if (convention === 'dot_bridge' && convention_verified)
      return result(
        'ambiguous',
        'unmarked X unspecified by verified dot/bridge convention',
        'conflict',
      );
    if (convention === 'plain_bridge' && convention_verified)
      return result(
        'connected',
        'plain crossing per verified bridge-based convention',
        'convention',
      );
    return result(
      'ambiguous',
      'bare X may be connected or unconnected; convention unverified',
      'insufficient',
    );
  }
  return result('ambiguous', 'dot/bridge occlusion or insufficient image detail', 'insufficient');
}
export const resolveEvents = (events, options) =>
  events.map((event) => resolveCrossing(event, options));
const historical = new Map([
  ['dot_plain', ['junction_dot', 'plain_cross']],
  ['dot_bridge', ['junction_dot', 'jump_bridge']],
  ['plain_bridge', ['plain_cross', 'jump_bridge']],
]);
export function crossingGlyph(
  preset,
  connected,
  { historical_override = null, geometry = 'X' } = {},
) {
  if (
    ![
      'gbt-strict',
      'iec-standard',
      'ieee-classic',
      'default',
      'custom',
      'legacy-textbook',
    ].includes(preset)
  )
    throw new Error('unknown preset');
  if (typeof connected !== 'boolean') throw new Error('connected must be boolean');
  if (!['X', 'T'].includes(geometry)) throw new Error('unsupported geometry');
  if (historical_override !== null && !['custom', 'legacy-textbook'].includes(preset))
    throw new Error('historical crossing override only available in Custom/Legacy textbook');
  if (historical_override !== null && !historical.has(historical_override))
    throw new Error('unknown historical crossing option');
  if (geometry === 'T' && !connected) {
    const error = new Error(
      'a disconnection at a T touch needs a visible gap or re-route; unsupported',
    );
    error.code = 'RENDER_UNSUPPORTED';
    throw error;
  }
  const mode = historical_override ?? 'dot_plain';
  return {
    glyph: historical.get(mode)[connected ? 0 : 1],
    profile: historical_override ? mode : 'standard_profile',
    claim_strict_compliance: false,
    requires_standards_audit: true,
  };
}
