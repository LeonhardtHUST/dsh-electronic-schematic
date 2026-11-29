import assert from 'node:assert/strict';
import test from 'node:test';
import { childText, parseModelJson } from '../../src/host/spawn.js';

const text = (value) => ({ type: 'text', text: value });
const malformed = {
  code: 'READER_FAILED',
  message: 'model output must be a single unambiguous JSON object',
};

test('accepts raw or single fenced JSON and never extracts an object from prose', () => {
  const object = { label: 'inside { and }', lists: [{ x: 1 }, { x: 2 }] };
  const json = JSON.stringify(object);
  for (const source of [
    json,
    ` \r\n\`\`\`json\r\n${json}\r\n\`\`\`  `,
    `\`\`\`\n${json}\n\`\`\``,
  ]) {
    assert.deepEqual(parseModelJson(source), object);
  }
  for (const source of [
    `prefix ${json}`,
    `${json} suffix`,
    `${json}\n${json}`,
    `[${json}]`,
    `\`\`\`json\n${json}`,
    `\`\`\`python\n${json}\n\`\`\``,
    `\`\`\`json\n${json}\n\`\`\`\ntrailing`,
  ])
    assert.throws(() => parseModelJson(source), malformed);
});

test('rejects duplicated or escape-equivalent keys, excessive nesting and token floods', () => {
  for (const source of [
    '{"no_diagram":false,"no_diagram":true}',
    String.raw`{"outer":{"read_status":"provisional","read_st\u0061tus":"verified"}}`,
    '{"outer":' + '['.repeat(48) + '0' + ']'.repeat(48) + '}',
    '{"outer":[' + '0,'.repeat(60_000) + '0]}',
  ])
    assert.throws(() => parseModelJson(source), malformed);
});

test('handles long quoted literals without scanning malformed escape sequences repeatedly', () => {
  const payload = '\\"{[]}:'.repeat(50_000);
  assert.deepEqual(parseModelJson(JSON.stringify({ payload })), { payload });
  assert.throws(() => parseModelJson('{"payload":"' + '\\"'.repeat(250_000)), malformed);
});

test('counts separated text blocks and UTF-8 bytes before joining model output', () => {
  assert.equal(
    childText({ output: [text(' first'), { type: 'think', text: 'ignore' }, text('last ')] }),
    'first\nlast',
  );
  const length = 1024 * 1024;
  assert.equal(childText({ output: [text('a'.repeat(length))] }).length, length);
  const oversized = {
    code: 'MODEL_REPLY_TOO_LARGE',
    message: 'model reply exceeds parsing limits',
  };
  assert.throws(() => childText({ output: [text('a'.repeat(length)), text('')] }), oversized);
  assert.throws(() => childText({ output: [text('中'.repeat(350_000))] }), oversized);
  assert.throws(() => childText({ output: Array(4097).fill({ type: 'think' }) }), oversized);
});
