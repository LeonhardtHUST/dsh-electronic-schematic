import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequestSeriesBoundary } from '../../src/host/request-series.js';

const heavy = { owned: true };
const light = { owned: false };
const enter = (toolSet, additions) => Object.freeze({ kind: 'enter', toolSet, ...additions });
const call = (agent, turn, signal) => ({ agent, turn, signal });
const fixture = () => {
  const state = createRequestSeriesBoundary();
  const boundary = {
    sessionEvent: state.sessionEvent,
    afterStep(payload, decision) {
      const input = { ...payload, signal: payload.signal ?? new AbortController().signal };
      if (decision.toolSet) state.observe(input, decision.toolSet === heavy);
      return state.afterStep(input, decision);
    },
  };
  return { agent: { session: {} }, boundary };
};

test('only own admitted heavy tool creates a per-session one-shot rebase', () => {
  const { agent, boundary } = fixture();
  const other = { session: {} };
  const shown = enter(heavy, { messages: [] });
  const hidden = enter(light, { messages: [] });
  assert.equal(boundary.afterStep(call(agent, 1), hidden), hidden);
  assert.equal(boundary.afterStep(call(agent, 2), shown), shown);
  assert.equal(boundary.afterStep(call(agent, 2), shown), shown);
  assert.equal(boundary.afterStep(call(other, 2), hidden), hidden);
  assert.deepEqual(boundary.afterStep(call(agent, 3), hidden), {
    ...hidden,
    startsRequestSeries: true,
  });
  boundary.sessionEvent(other.session, { type: 'request/header', data: { reason: 'series' } });
  assert.equal(boundary.afterStep(call(agent, 3), hidden).startsRequestSeries, true);
  boundary.sessionEvent(agent.session, {
    type: 'request/header',
    data: { reason: 'change', startsSeries: true },
  });
  assert.equal(boundary.afterStep(call(agent, 4), hidden), hidden);
});

test('rejected, aborted and uncommitted steps cannot consume a pending boundary', () => {
  const { agent, boundary } = fixture();
  const hidden = enter(light);
  const reject = Object.freeze({ kind: 'reject' });
  boundary.afterStep(call(agent, 1), enter(heavy));
  assert.equal(boundary.afterStep(call(agent, 2), reject), reject);
  assert.equal(boundary.afterStep(call(agent, 3, AbortSignal.abort()), hidden), hidden);
  const controller = new AbortController();
  assert.equal(
    boundary.afterStep(call(agent, 4, controller.signal), hidden).startsRequestSeries,
    true,
  );
  controller.abort();
  boundary.sessionEvent(agent.session, { type: 'request/header', data: { reason: 'series' } });
  boundary.sessionEvent(agent.session, { type: 'turn/end', data: { turn: 4 } });
  assert.equal(boundary.afterStep(call(agent, 5), hidden).startsRequestSeries, true);
  boundary.sessionEvent(agent.session, { type: 'request/header', data: { reason: 'change' } });
  boundary.sessionEvent(agent.session, { type: 'turn/end', data: { turn: 5 } });
  assert.equal(boundary.afterStep(call(agent, 6), hidden).startsRequestSeries, true);
  boundary.sessionEvent(agent.session, { type: 'request/header', data: { reason: 'series' } });
  assert.equal(boundary.afterStep(call(agent, 7), hidden), hidden);
});

test('an observation cannot cross agents or be reused across steps of the same turn', () => {
  const boundary = createRequestSeriesBoundary();
  const session = {};
  const first = { session };
  const other = { session };
  const signal = new AbortController().signal;
  const enter = Object.freeze({ kind: 'enter' });
  boundary.observe({ agent: first, signal }, true);
  assert.equal(boundary.afterStep(call(other, 1, signal), enter), enter);
  assert.equal(boundary.afterStep(call(first, 1, signal), enter), enter);
  boundary.observe({ agent: first, signal }, false);
  assert.equal(boundary.afterStep(call(first, 1, signal), enter).startsRequestSeries, true);
  assert.equal(boundary.afterStep(call(first, 1, signal), enter), enter);
});

test('existing series decisions survive and no boundary is guessed without a resolved set', () => {
  const { agent, boundary } = fixture();
  const unobserved = enter(undefined);
  const existing = enter(light, { startsRequestSeries: true, messages: [] });
  assert.equal(boundary.afterStep(call(agent, 0), enter(heavy)).startsRequestSeries, undefined);
  assert.equal(boundary.afterStep(call(agent, 1), enter(light)).startsRequestSeries, undefined);
  boundary.afterStep(call(agent, 1), enter(heavy));
  assert.equal(boundary.afterStep(call(agent, 2), unobserved), unobserved);
  assert.equal(boundary.afterStep(call(agent, 3), existing), existing);
  boundary.sessionEvent(agent.session, { type: 'request/header', data: { reason: 'series' } });
  const hidden = enter(light);
  assert.equal(boundary.afterStep(call(agent, 4), hidden), hidden);
});
