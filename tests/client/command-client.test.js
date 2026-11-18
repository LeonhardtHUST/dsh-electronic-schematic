import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createCommands } from '../../src/client/command-client.js';

function successRemote({ commandId = 'cmd-1', text } = {}) {
  return {
    ok: true,
    value: {
      commandId,
      result: { kind: 'success', text },
    },
  };
}

test('createCommands 发送 /schematic 行并解包结果', async () => {
  const calls = [];
  const ctx = {
    remote: {
      commands: {
        async execute(...args) {
          calls.push(args);
          return successRemote({
            text: JSON.stringify({ ok: true, data: { valid: true } }),
          });
        },
      },
    },
  };
  const commands = createCommands(ctx);
  const request = { action: 'validate', ir: { a: 1 } };
  const result = await commands.execute('session-1', request);
  assert.deepEqual(calls, [['session-1', '/schematic {"action":"validate","ir":{"a":1}}', []]]);
  assert.deepEqual(result, { ok: true, data: { valid: true }, commandId: 'cmd-1' });
});

test('createCommands 透传 Reader 图片附件', async () => {
  let received;
  const ctx = {
    remote: {
      commands: {
        async execute(_sessionId, _line, attachments) {
          received = attachments;
          return successRemote({ text: JSON.stringify({ ok: true, data: { ir: {} } }) });
        },
      },
    },
  };
  const attachment = {
    type: 'image',
    mediaType: 'image/png',
    data: 'iVBORw0KGgo=',
    name: 'photo.png',
  };
  const result = await createCommands(ctx).execute(
    'session-1',
    { action: 'reader', prompt: '读取' },
    [attachment],
  );
  assert.deepEqual(received, [attachment]);
  assert.equal(result.ok, true);
});

test('createCommands 拒绝空会话与缺失 Remote', async () => {
  assert.equal(
    (await createCommands({}).execute('', { action: 'status' })).error.code,
    'NO_SESSION',
  );
  assert.equal(
    (await createCommands({}).execute('session-1', { action: 'status' })).error.code,
    'REMOTE_UNAVAILABLE',
  );
});

test('createCommands 吞掉传输异常并给出错误码', async () => {
  const ctx = {
    remote: {
      commands: {
        async execute() {
          throw new Error('socket closed');
        },
      },
    },
  };
  const result = await createCommands(ctx).execute('session-1', { action: 'status' });
  assert.deepEqual(result, {
    ok: false,
    error: { code: 'REMOTE_FAILED', message: 'socket closed' },
  });
});

test('createCommands 透传 Host 业务错误', async () => {
  const ctx = {
    remote: {
      commands: {
        async execute() {
          return successRemote({
            text: JSON.stringify({
              ok: false,
              error: { code: 'POLICY_DENIED', message: 'not allowed' },
            }),
          });
        },
      },
    },
  };
  const result = await createCommands(ctx).execute('session-1', { action: 'netlist' });
  assert.deepEqual(result, {
    ok: false,
    error: { code: 'POLICY_DENIED', message: 'not allowed' },
  });
});
