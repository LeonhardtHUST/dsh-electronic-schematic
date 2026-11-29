// Process-local visibility only. This must never dispatch an operation or load attachments.
const ENGLISH =
  /^(?:please[ \t]+)?(?:draw|redraw|read|analy[sz]e|validate|render|check|simulate)[ \t]+(?:(?:a|an|the|this|that|my|our)[ \t]+)?(?:electrical[ \t]+)?(?:schematic|circuit diagram|spice netlist)(?![A-Za-z0-9_-])/i;
const CHINESE =
  /^(?:(?:请|麻烦)[ \t]*)?(?:帮我[ \t]*)?(?:重绘|绘制|画|识别|识读|读|分析|校验|验证|渲染|仿真|检查)[ \t]*(?:(?:这张|这份|上述|所附|以下|该)[ \t]*)?(?:电路原理图|电路图|原理图|SPICE[ \t]*网表)/i;

function directIntent(message) {
  if (
    message?.role !== 'user' ||
    message.source?.kind !== 'user' ||
    typeof message.id !== 'string' ||
    !message.id ||
    message.id.length > 256 ||
    !Array.isArray(message.content) ||
    message.content.length > 32
  )
    return false;
  const block = message.content.find((item) => item?.type === 'text');
  if (typeof block?.text !== 'string' || block.text.length > 2048) return false;
  const text = block.text.trimStart();
  return ENGLISH.test(text) || CHINESE.test(text);
}

const validSession = (session) => typeof session === 'object' && session !== null;
const validTurn = (turn) => Number.isSafeInteger(turn) && turn >= 1;

function isDelegated(session) {
  const header = session.header;
  return (
    header?.origin === 'subagent' ||
    (typeof header?.parentSession === 'string' && header.parentSession.length > 0) ||
    (Number.isSafeInteger(header?.delegationDepth) && header.delegationDepth > 0)
  );
}

export function createAutoActivation(readConfig) {
  const leases = new WeakMap();
  function leaseFor(agent) {
    const session = agent?.session;
    if (!validSession(session)) return undefined;
    const lease = leases.get(session);
    return lease?.agent === agent ? lease : undefined;
  }
  function release(agent) {
    if (leaseFor(agent)) leases.delete(agent.session);
  }
  function auto() {
    const { enabled, activation = 'auto' } = readConfig();
    return enabled !== false && activation === 'auto';
  }
  return {
    has(agent, { admittedOnly = false } = {}) {
      const lease = leaseFor(agent);
      return Boolean(
        lease &&
        !lease.signal?.aborted &&
        (lease.admitted || (!admittedOnly && lease.pending.size)),
      );
    },
    release,
    claimed({ agent, message, turn }) {
      // rc.5 frames the programmatic first Spawn prompt as source.kind='user'.
      // Use the immutable host Session header, not prompt text or Session history.
      if (!validSession(agent?.session) || !validTurn(turn) || isDelegated(agent.session)) return;
      let lease = leaseFor(agent);
      if (lease && (lease.turn !== turn || lease.signal?.aborted || !auto())) {
        release(agent);
        lease = undefined;
      }
      if (!auto() || !directIntent(message)) return;
      if (!lease) {
        lease = { agent, turn, pending: new Set(), admitted: false, signal: null };
        leases.set(agent.session, lease);
      }
      if (lease.pending.size < 16) lease.pending.add(message.id);
    },
    async preStep({ agent, turn, signal, messages }, next) {
      let lease = leaseFor(agent);
      if (lease && (lease.turn !== turn || !auto())) {
        release(agent);
        lease = undefined;
      }
      if (lease) lease.signal = signal;
      let decision;
      try {
        decision = await next();
      } catch (error) {
        if (lease && leaseFor(agent) === lease) release(agent);
        throw error;
      }
      if (!lease || leaseFor(agent) !== lease) return decision;
      if (!auto() || signal?.aborted || decision?.kind !== 'enter') {
        release(agent);
        return decision;
      }
      if (
        !lease.admitted &&
        lease.pending.size > 0 &&
        Array.isArray(messages) &&
        Array.isArray(decision.messages)
      ) {
        const seen = new Set(
          messages
            .filter((message) => lease.pending.has(message?.id) && directIntent(message))
            .map(({ id }) => id),
        );
        lease.admitted = decision.messages.some(
          (message) => seen.has(message?.id) && directIntent(message),
        );
      }
      lease.pending.clear();
      if (!lease.admitted) release(agent);
      return decision;
    },
    sessionEvent(session, event) {
      if (!validSession(session) || event?.type !== 'turn/end') return;
      if (leases.get(session)?.turn === event.data?.turn) leases.delete(session);
    },
    status({ agent, status }) {
      if (status === 'idle') release(agent);
    },
  };
}
