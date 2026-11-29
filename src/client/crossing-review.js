const array = (value) => (Array.isArray(value) ? value : []);
const text = (value) => (typeof value === 'string' && value.trim() ? value : undefined);

// The review reads serialized IR fields, not defaults from a prototype or accessors.
function field(value, key) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return undefined;
  return Object.getOwnPropertyDescriptor(value, key)?.value;
}

function coordinates(value) {
  if (!Array.isArray(value) || value.length !== 2) return undefined;
  const x = Object.getOwnPropertyDescriptor(value, '0')?.value;
  const y = Object.getOwnPropertyDescriptor(value, '1')?.value;
  return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : undefined;
}

/** Project unresolved review items from the original IR without resolving or editing it. */
export function listCrossingReview(ir) {
  const crossings = array(field(field(ir, 'observations'), 'crossings'));
  const counts = new Map();
  const owners = new Map();
  for (const crossing of crossings) {
    const id = text(field(crossing, 'id'));
    // The command builder trims IDs; do not expose a selector that would send a different ID.
    if (id === undefined || id !== id.trim()) continue;
    counts.set(id, (counts.get(id) ?? 0) + 1);
    for (const target of [id, `crossings.${id}`, `observations.crossings.${id}`]) {
      if (!owners.has(target)) owners.set(target, id);
      else if (owners.get(target) !== id) owners.set(target, null);
    }
  }

  const items = new Map();
  for (const crossing of crossings) {
    const id = field(crossing, 'id');
    // Even a resolved row with the same ID makes that ID unsafe to review.
    if (counts.get(id) !== 1 || field(crossing, 'resolution') !== 'ambiguous') continue;
    items.set(id, {
      id,
      wireA: text(field(crossing, 'wire_a')),
      wireB: text(field(crossing, 'wire_b')),
      xy: coordinates(field(crossing, 'xy')),
      geometry: text(field(crossing, 'geometry')),
      dot: text(field(crossing, 'dot')),
      bridge: text(field(crossing, 'bridge')),
      reason: text(field(crossing, 'reason')),
      questions: [],
    });
  }

  for (const uncertainty of array(field(ir, 'uncertainties'))) {
    // Reader IR omits this field. Human confirmation writes connected/disconnected.
    const status = field(uncertainty, 'resolution_status');
    if (status !== undefined && status !== 'unresolved') continue;
    const item = items.get(owners.get(field(uncertainty, 'target')));
    if (!item) continue;
    item.questions.push({
      question: text(field(uncertainty, 'question')),
      alternatives: array(field(uncertainty, 'alternatives')).filter(
        (alternative) => typeof alternative === 'string',
      ),
      resolvingEvidence: text(field(uncertainty, 'smallest_resolving_evidence')),
    });
  }
  return [...items.values()];
}
