import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { listCrossingReview } from '../../src/client/crossing-review.js';

const crossing = (id, extra = {}) => ({ id, resolution: 'ambiguous', ...extra });
const ir = (crossings, uncertainties = []) => ({ observations: { crossings }, uncertainties });
const question = (target, name, extra = {}) => ({ target, question: name, ...extra });

test('archived reader-photo X1 and X2 retain pixel coordinates and linked evidence', () => {
  const fixture = JSON.parse(
    readFileSync(
      new URL('../../docs/evidence/reader-photo/reader.ir.json', import.meta.url),
      'utf8',
    ),
  );
  const review = listCrossingReview(fixture);
  assert.deepEqual(
    review.map(({ id, wireA, wireB, xy, geometry, dot, bridge }) => [
      id,
      wireA,
      wireB,
      xy,
      geometry,
      dot,
      bridge,
    ]),
    [
      ['X1', 'W2', 'W7', [169.4, 24], 'X', 'absent', 'absent'],
      ['X2', 'W4', 'W7', [164, 146.5], 'T', 'absent', 'absent'],
    ],
  );
  for (const item of review) {
    const observed = fixture.observations.crossings.find(({ id }) => id === item.id);
    const uncertainty = fixture.uncertainties.find(({ target }) => target === item.id);
    assert.equal(item.reason, observed.reason);
    assert.deepEqual(item.questions, [
      {
        question: uncertainty.question,
        alternatives: uncertainty.alternatives,
        resolvingEvidence: uncertainty.smallest_resolving_evidence,
      },
    ]);
  }
  assert.match(review[0].questions[0].resolvingEvidence, /1600x1200 source.*legend/);
  assert.match(review[1].questions[0].resolvingEvidence, /wider view.*dashed stroke/);
});

test('matches exact targets in source order, ignoring resolved and unrelated uncertainties', () => {
  const input = ir(
    [crossing('X2'), crossing('X1', { xy: [-15, 2500.75] })],
    [
      question('observations.crossings.X1', 'full path', {
        resolution_status: 'unresolved',
        alternatives: ['no', 3, 'yes'],
        smallest_resolving_evidence: 'Crop both wires.',
      }),
      question('X1', 'bare id'),
      question('crossings.X1', 'short path'),
      question('crossings.X1', 'confirmed', { resolution_status: 'connected' }),
      question('X1', 'confirmed disconnected', { resolution_status: 'disconnected' }),
      question('X1', 'unexpected status', { resolution_status: 'not-a-status' }),
      question('x1', 'wrong case'),
      question('crossings.X1.other', 'not exact'),
      question('observations.wires.X1', 'wire'),
    ],
  );
  const [x2, x1] = listCrossingReview(input);
  assert.equal(x2.id, 'X2');
  assert.deepEqual(x2.questions, []);
  assert.deepEqual(x1.xy, [-15, 2500.75]);
  assert.deepEqual(x1.questions, [
    { question: 'full path', alternatives: ['no', 'yes'], resolvingEvidence: 'Crop both wires.' },
    { question: 'bare id', alternatives: [], resolvingEvidence: undefined },
    { question: 'short path', alternatives: [], resolvingEvidence: undefined },
  ]);
});

test('previously confirmed crossings stay reviewable for reconfirmation', () => {
  const input = ir([
    crossing('X1', { resolution: 'connected', user_confirmation: { kind: 'user-confirmation' } }),
    crossing('X2', { resolution: 'disconnected' }),
    crossing('X3', { resolution: 'connected', user_confirmation: { kind: 'user-confirmation' } }),
    crossing('X3', { resolution: 'connected', user_confirmation: { kind: 'user-confirmation' } }),
  ]);
  const review = listCrossingReview(input);
  assert.deepEqual(
    review.map(({ id, reconfirmation }) => [id, reconfirmation]),
    [['X1', true]],
  );
  assert.equal(review[0].questions.length, 0);
});

test('omits duplicate IDs even across resolutions and rejects ambiguous target aliases', () => {
  const result = listCrossingReview(
    ir(
      [
        crossing('duplicate'),
        crossing('duplicate'),
        crossing('mixed'),
        crossing('mixed', { resolution: 'connected' }),
        crossing('X'),
        crossing('crossings.X'),
        crossing('done', { resolution: 'disconnected' }),
      ],
      [
        question('duplicate', 'not uniquely owned'),
        question('crossings.X', 'alias collision'),
        question('observations.crossings.X', 'exact full path'),
        question('observations.crossings.crossings.X', 'exact full path for dotted ID'),
      ],
    ),
  );
  assert.deepEqual(
    result.map(({ id, questions }) => [id, questions.map((q) => q.question)]),
    [
      ['X', ['exact full path']],
      ['crossings.X', ['exact full path for dotted ID']],
    ],
  );
});

test('an unselectable or resolved row still participates in target ownership', () => {
  const projected = listCrossingReview(
    ir(
      [
        crossing('crossings. X'),
        crossing(' X'),
        crossing('crossings.Y'),
        crossing('Y', { resolution: 'connected' }),
      ],
      [
        question('crossings. X', 'collides with an unselectable ID'),
        question('crossings.Y', 'collides with a resolved ID'),
        question('observations.crossings.crossings.Y', 'only this target has one owner'),
      ],
    ),
  );
  assert.deepEqual(
    projected.map(({ id, questions }) => [id, questions.map(({ question }) => question)]),
    [
      ['crossings. X', []],
      ['crossings.Y', ['only this target has one owner']],
    ],
  );
});

test('reads only own structured observations and does not coerce malformed fields', () => {
  const inherited = Object.create(crossing('inherited'));
  const input = ir(
    [
      null,
      [],
      crossing('  '),
      crossing(4),
      inherited,
      crossing('tag', { xy: ['10', 5], wire_a: { id: 'W1' }, dot: false, geometry: 2 }),
      crossing('extra', { xy: [1, 2, 3] }),
      crossing('infinite', { xy: [0, Infinity] }),
      crossing('sparse', { xy: Array(2) }),
      crossing('still-unconfirmed', { resolution: 'unresolved' }),
      crossing(' padded-id '),
    ],
    [
      question('tag', 'literal question', {
        alternatives: 'not an array',
        resolvingEvidence: 'not a source field',
      }),
    ],
  );
  input.crossings = [crossing('not-an-observation')];
  Object.defineProperty(input.observations.crossings[5], 'reason', {
    get() {
      throw new Error('accessor must not run');
    },
  });
  const review = listCrossingReview(input);
  assert.deepEqual(
    review.map(({ id, xy }) => [id, xy]),
    [
      ['tag', undefined],
      ['extra', undefined],
      ['infinite', undefined],
      ['sparse', undefined],
    ],
  );
  assert.deepEqual(review[0], {
    id: 'tag',
    xy: undefined,
    wireA: undefined,
    wireB: undefined,
    geometry: undefined,
    dot: undefined,
    bridge: undefined,
    reason: undefined,
    questions: [{ question: 'literal question', alternatives: [], resolvingEvidence: undefined }],
  });
  assert.deepEqual(listCrossingReview({ observations: { crossings: { id: 'X' } } }), []);
  assert.deepEqual(listCrossingReview(undefined), []);
});

test('projection does not mutate or expose the original coordinate or alternatives arrays', () => {
  const xy = Object.freeze([10, 50]);
  const alternatives = Object.freeze(['a', 'b']);
  const sourceCrossing = Object.freeze(crossing('X', { xy, reason: 'Source reason.' }));
  const sourceQuestion = Object.freeze(question('X', 'Question?', { alternatives }));
  const input = Object.freeze({
    observations: Object.freeze({ crossings: Object.freeze([sourceCrossing]) }),
    uncertainties: Object.freeze([sourceQuestion]),
  });
  const [review] = listCrossingReview(input);
  review.xy[0] = 0;
  review.questions[0].alternatives.push('invented');
  assert.deepEqual(sourceCrossing.xy, [10, 50]);
  assert.deepEqual(sourceQuestion.alternatives, ['a', 'b']);
  assert.equal(sourceCrossing.resolution, 'ambiguous');
});
