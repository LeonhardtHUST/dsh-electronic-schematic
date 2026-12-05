// Shared by IR admission, confirmation and the Client projection. A target
// is a literal opaque string, not a dotted path into arbitrary objects.
export function crossingTargetOwners(ids) {
  const owners = new Map();
  for (const id of ids) {
    if (typeof id !== 'string' || !id) continue;
    for (const target of [id, `crossings.${id}`, `observations.crossings.${id}`]) {
      // Even a resolved observation participates: two entries cannot share
      // evidence for one target string. Never prefer one spelling over another.
      owners.set(target, owners.has(target) ? null : id);
    }
  }
  return owners;
}

export function isOpenCrossingQuestion(status) {
  return status === undefined || status === 'unresolved';
}
