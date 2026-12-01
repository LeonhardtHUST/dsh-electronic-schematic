/** rc.5: an inactive tool set can still project old deferred tools and system messages. */
export function createRequestSeriesBoundary() {
  const sampled = new WeakMap();
  const debt = new WeakMap();
  return {
    observe({ agent, signal }, admitted) {
      if (agent && signal && typeof signal === 'object' && !signal.aborted)
        sampled.set(signal, { agent, admitted });
    },
    afterStep({ agent, turn, signal }, decision) {
      const session = agent?.session;
      const observation = sampled.get(signal);
      if (observation?.agent === agent) sampled.delete(signal);
      // rc.5 adds the resolved tool set to the decision only after pre-step returns.
      if (
        !session ||
        typeof session !== 'object' ||
        !observation ||
        observation.agent !== agent ||
        !Number.isSafeInteger(turn) ||
        turn < 1 ||
        signal?.aborted ||
        decision?.kind !== 'enter'
      )
        return decision;
      if (observation.admitted) {
        // Even a failure after admission may leave a partially committed request.
        debt.set(session, { pending: null });
        return decision;
      }
      const entry = debt.get(session);
      if (!entry) return decision;
      entry.pending = { signal, turn };
      return decision.startsRequestSeries === true
        ? decision
        : { ...decision, startsRequestSeries: true };
    },
    sessionEvent(session, event) {
      const entry = debt.get(session);
      if (!entry?.pending) return;
      if (
        event?.type === 'request/header' &&
        !entry.pending.signal.aborted &&
        (event.data?.reason === 'series' || event.data?.startsSeries === true)
      ) {
        // A rejected/aborted step or route preparation failure cannot consume the debt.
        debt.delete(session);
      } else if (event?.type === 'turn/end' && event.data?.turn === entry.pending.turn) {
        entry.pending = null;
      }
    },
  };
}
