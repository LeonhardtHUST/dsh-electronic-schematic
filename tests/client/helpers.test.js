import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  POWER_OVERRIDES,
  ROLE_NAMES,
  buildCrossingConfirmation,
  buildExecutionConfirmRequest,
  buildExecutionRenderRequest,
  buildPowerOptions,
  buildPowerPresentation,
  buildPresetOptions,
  buildReaderOptions,
  buildRenderOptions,
  buildRoleOptions,
  buildSaveSettingsOptions,
  buildSchematicLine,
  buildSchematicRequest,
  executionExpiryText,
  executionGrantExpired,
  mediaTypeForFileName,
  normalizeImageAttachment,
  parseIrText,
  parseSubagentIds,
  pickDefaultSessionId,
  pickSessionRows,
  readExecutionGrant,
  resultDownload,
  resultDownloads,
  settingsConfigOf,
  stripDataUrlPrefix,
  summarizeResult,
  unwrapRemoteResult,
} from '../../src/client/helpers.js';

const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

test('buildSchematicLine 生成 /schematic 加 JSON 行', () => {
  const line = buildSchematicLine({ action: 'status' });
  assert.equal(line, '/schematic {"action":"status"}');
});

test('buildSchematicRequest 只保留传入的字段', () => {
  assert.deepEqual(buildSchematicRequest({ action: 'validate' }), { action: 'validate' });
  const ir = { schema_version: '0.4.0' };
  assert.deepEqual(buildSchematicRequest({ action: 'validate', ir }), {
    action: 'validate',
    ir,
  });
  assert.deepEqual(
    buildSchematicRequest({ action: 'reader', prompt: '读取', options: { goal: 'x' } }),
    { action: 'reader', prompt: '读取', options: { goal: 'x' } },
  );
});

test('交点确认使用当前修订号和用户填写的复核说明', () => {
  const draft = { crossingId: ' x1 ', resolution: 'connected', note: ' 人工复核 ' };
  const state = { revision: 2, hash: 'hash-2' };
  assert.deepEqual(buildCrossingConfirmation(state, draft), {
    ok: true,
    value: {
      crossingId: 'x1',
      resolution: 'connected',
      note: '人工复核',
      evidence: { kind: 'user-confirmation', note: '人工复核' },
      expectedRevision: 2,
      expectedHash: 'hash-2',
    },
  });
  assert.deepEqual(buildCrossingConfirmation(null, draft), {
    ok: false,
    code: 'IR_REVISION_REQUIRED',
  });
  assert.deepEqual(buildCrossingConfirmation(state, { ...draft, note: ' ' }), {
    ok: false,
    code: 'IR_EVIDENCE_REQUIRED',
  });
});

test('parseIrText 接受对象并拒绝无效内容', () => {
  assert.deepEqual(parseIrText('{"a":1}'), { ok: true, ir: { a: 1 } });
  assert.equal(parseIrText('  ').error.code, 'IR_EMPTY');
  assert.equal(parseIrText('{oops').error.code, 'IR_INVALID_JSON');
  assert.equal(parseIrText('[]').error.code, 'IR_NOT_OBJECT');
  assert.equal(parseIrText('null').error.code, 'IR_NOT_OBJECT');
});

test('stripDataUrlPrefix 剥离 data URL 前缀', () => {
  assert.deepEqual(stripDataUrlPrefix(`data:image/png;base64,${PNG_BASE64}`), {
    mediaType: 'image/png',
    base64: PNG_BASE64,
  });
  assert.deepEqual(stripDataUrlPrefix(PNG_BASE64), {
    mediaType: undefined,
    base64: PNG_BASE64,
  });
});

test('mediaTypeForFileName 按扩展名识别图片类型', () => {
  assert.equal(mediaTypeForFileName('a.PNG'), 'image/png');
  assert.equal(mediaTypeForFileName('photo.jpeg'), 'image/jpeg');
  assert.equal(mediaTypeForFileName('x.webp'), 'image/webp');
  assert.equal(mediaTypeForFileName('x.gif'), 'image/gif');
  assert.equal(mediaTypeForFileName('x.txt'), undefined);
});

test('normalizeImageAttachment 生成命令附件并拒绝非法输入', () => {
  const fromDataUrl = normalizeImageAttachment({
    base64: `data:image/png;base64,${PNG_BASE64}`,
    name: 'photo.png',
  });
  assert.equal(fromDataUrl.ok, true);
  assert.deepEqual(fromDataUrl.attachment, {
    type: 'image',
    mediaType: 'image/png',
    data: PNG_BASE64,
    name: 'photo.png',
  });

  assert.equal(normalizeImageAttachment({ base64: '' }).error.code, 'IMAGE_EMPTY');
  assert.equal(normalizeImageAttachment({ base64: PNG_BASE64 }).error.code, 'IMAGE_TYPE_UNKNOWN');
  assert.equal(
    normalizeImageAttachment({ base64: PNG_BASE64, mediaType: 'image/tiff' }).error.code,
    'IMAGE_TYPE_UNSUPPORTED',
  );
  assert.equal(
    normalizeImageAttachment({
      base64: `data:image/jpeg;base64,${PNG_BASE64}`,
      mediaType: 'image/png',
    }).error.code,
    'IMAGE_TYPE_MISMATCH',
  );
  assert.equal(
    normalizeImageAttachment({ base64: 'not base64!', mediaType: 'image/png' }).error.code,
    'IMAGE_NOT_BASE64',
  );
});

test('unwrapRemoteResult 解析成功信封', () => {
  const remote = {
    ok: true,
    value: {
      commandId: 'cmd-1',
      result: { kind: 'success', text: JSON.stringify({ ok: true, data: { valid: true } }) },
    },
  };
  assert.deepEqual(unwrapRemoteResult(remote), {
    ok: true,
    data: { valid: true },
    commandId: 'cmd-1',
  });
});

test('unwrapRemoteResult 解析 Host 业务错误', () => {
  const remote = {
    ok: true,
    value: {
      result: {
        kind: 'success',
        text: JSON.stringify({
          ok: false,
          error: { code: 'RENDER_UNAVAILABLE', message: 'no renderer' },
        }),
      },
    },
  };
  assert.deepEqual(unwrapRemoteResult(remote), {
    ok: false,
    error: { code: 'RENDER_UNAVAILABLE', message: 'no renderer' },
  });
});

test('unwrapRemoteResult 处理传输失败与空结果', () => {
  assert.equal(unwrapRemoteResult(undefined).error.code, 'REMOTE_UNAVAILABLE');
  assert.equal(
    unwrapRemoteResult({ ok: false, error: { code: 'DENIED', message: 'no' } }).error.code,
    'DENIED',
  );
  assert.equal(unwrapRemoteResult({ ok: true }).error.code, 'EMPTY_RESULT');
  assert.equal(
    unwrapRemoteResult({ ok: true, value: { result: { kind: 'error', text: 'boom' } } }).error.code,
    'COMMAND_ERROR',
  );
  assert.equal(
    unwrapRemoteResult({ ok: true, value: { result: { kind: 'success', text: 'not json' } } }).error
      .code,
    'INVALID_JSON',
  );
  assert.equal(
    unwrapRemoteResult({ ok: true, value: { result: { kind: 'success', text: '[]' } } }).error.code,
    'INVALID_PAYLOAD',
  );
});

test('resultDownload 为各动作选择产物', () => {
  assert.deepEqual(resultDownload('netlist', { netlist: '* rc\nR1 1 2 1k' }), {
    filename: 'schematic.cir',
    mimeType: 'text/plain',
    text: '* rc\nR1 1 2 1k',
  });
  assert.equal(resultDownload('render', { svg: '<svg/>' }).filename, 'schematic.svg');
  assert.equal(resultDownload('render', { source: 'x', format: 'tex' }).filename, 'schematic.tex');
  assert.equal(resultDownload('reader', { ir: { a: 1 } }).filename, 'schematic.ir.json');
  assert.equal(
    resultDownload('report', { report_version: 'x' }).filename,
    'validation-report.json',
  );
  assert.equal(resultDownload('erc', { erc_version: 'x' }).filename, 'erc-report.json');
  assert.deepEqual(
    resultDownload('components_csv', { csv: 'id,type\r\nR1,passive.resistor\r\n' }),
    {
      filename: 'components.csv',
      mimeType: 'text/csv;charset=utf-8',
      text: 'id,type\r\nR1,passive.resistor\r\n',
    },
  );
  assert.equal(resultDownload('components_csv', {}), undefined);
  assert.equal(resultDownload('simulate', { netlist: '* rc' }).filename, 'simulation-request.json');
  assert.equal(resultDownload('validate', { valid: true }).filename, 'validate.json');
  assert.equal(resultDownload('status', undefined), undefined);
});

test('渲染预览和机械源码可分别下载', () => {
  for (const format of ['tex', 'py']) {
    assert.deepEqual(resultDownloads('render', { svg: '<svg/>', source: 'fixture', format }), [
      { kind: 'preview', filename: 'schematic.svg', mimeType: 'image/svg+xml', text: '<svg/>' },
      { kind: 'source', filename: `schematic.${format}`, mimeType: 'text/plain', text: 'fixture' },
    ]);
  }
  assert.deepEqual(
    resultDownloads('render', { svg: '<svg/>', format: 'svg' }).map((file) => file.kind),
    ['preview'],
  );
  assert.deepEqual(resultDownloads('netlist', { netlist: '* fixture' }), [
    { kind: 'result', filename: 'schematic.cir', mimeType: 'text/plain', text: '* fixture' },
  ]);
});

const mockRendered = {
  backend: 'schemdraw',
  format: 'svg',
  source_format: 'py',
  source: '# fixture',
  source_execution: 'executed',
  bytes: 4,
  artifact_base64: 'AH+A/w==',
};

test('执行回执分别下载原始产物字节和对应源码', () => {
  for (const [backend, format, source_format, mimeType] of [
    ['schemdraw', 'svg', 'py', 'image/svg+xml'],
    ['schemdraw', 'png', 'py', 'image/png'],
    ['circuitikz', 'pdf', 'tex', 'application/pdf'],
  ]) {
    const [artifact, source] = resultDownloads('render_execute', {
      ...mockRendered,
      backend,
      format,
      source_format,
    });
    assert.deepEqual(artifact, {
      kind: 'artifact',
      filename: `schematic-rendered.${format}`,
      mimeType,
      bytes: new Uint8Array([0, 127, 128, 255]),
    });
    assert.deepEqual(source, {
      kind: 'source',
      filename: `schematic.${source_format}`,
      mimeType: 'text/plain',
      text: '# fixture',
    });
  }
});

test('不完整或不一致的执行回执不提供下载', () => {
  for (const patch of [
    { source_execution: 'not-executed' },
    { source: '' },
    { source_format: 'tex' },
    { format: 'pdf' },
    { backend: 'svg' },
    { bytes: 5 },
    { bytes: 0 },
    { bytes: 8 * 1024 * 1024 + 1 },
    { artifact_base64: '' },
    { artifact_base64: 'AH+A/x==' },
    { artifact_base64: 'not-data' },
  ]) {
    assert.deepEqual(
      resultDownloads('render_execute', { ...mockRendered, ...patch }),
      [],
      JSON.stringify(patch),
    );
  }
});

test('buildPresetOptions 只发送已选预设', () => {
  assert.equal(buildPresetOptions({}), undefined);
  assert.equal(buildPresetOptions({ preset: '' }), undefined);
  assert.deepEqual(buildPresetOptions({ preset: 'iec-standard' }), { preset: 'iec-standard' });
  assert.deepEqual(buildPresetOptions({ preset: 'default', includePreset: true }), {
    preset: 'default',
    includePreset: true,
  });
});

test('buildPowerOptions 过滤 auto 并校验枚举', () => {
  assert.equal(buildPowerOptions({}), undefined);
  assert.deepEqual(
    buildPowerOptions({
      context: 'digital_logic',
      overrides: { supply_pins: 'show', supply_rails: 'auto', ground_references: 'hide' },
      ir: { a: 1 },
    }),
    {
      context: 'digital_logic',
      overrides: { supply_pins: 'show', ground_references: 'hide' },
      ir: { a: 1 },
    },
  );
  assert.deepEqual(buildPowerOptions({ overrides: { external_pullups: 'hide-with-note' } }), {
    overrides: { external_pullups: 'hide-with-note' },
  });
  assert.equal(buildPowerOptions({ overrides: { unknown_key: 'show' } }), undefined);
  assert.equal(buildPowerOptions({ requireConnected: true }), undefined);
  assert.ok(POWER_OVERRIDES.supply_pins.includes('show'));
});

test('buildPowerPresentation 使用 Host 归一化字段', () => {
  assert.equal(buildPowerPresentation({}), undefined);
  assert.deepEqual(
    buildPowerPresentation({
      context: 'engineering_schematic',
      overrides: { supply_pins: 'show', supply_rails: 'auto' },
    }),
    {
      diagram_context: 'engineering_schematic',
      user_settings: { supply_pins: 'show' },
    },
  );
});

test('buildRenderOptions 组装预设、后端与电源显示', () => {
  assert.equal(buildRenderOptions({}), undefined);
  assert.deepEqual(
    buildRenderOptions({
      preset: 'gbt-strict',
      backend: 'svg',
      powerPresentation: { supply_pins: 'show' },
    }),
    { preset: 'gbt-strict', backend: 'svg', powerPresentation: { supply_pins: 'show' } },
  );
});

test('buildReaderOptions 组装识图配置（简单形状，含子代理数组被忽略）', () => {
  assert.deepEqual(buildReaderOptions({}), {});
  assert.deepEqual(
    buildReaderOptions({
      goal: '读取放大器',
      config: {
        provider: 'deepseek',
        model: 'vision',
        reasoningEffort: 'high',
        subagents: ['crossing_verifier'],
      },
      maxImages: 1,
    }),
    {
      goal: '读取放大器',
      config: { provider: 'deepseek', model: 'vision', reasoning_effort: 'high' },
      maxImages: 1,
    },
  );
});

test('buildSaveSettingsOptions 过滤未知与空值并归一化 maxImages', () => {
  assert.deepEqual(buildSaveSettingsOptions({}), { settings: {} });
  assert.deepEqual(
    buildSaveSettingsOptions({
      enabled: true,
      preset: 'gbt-strict',
      maxImages: '4',
      readerEffort: '',
      unknown: 'x',
      subagentsEnabled: false,
      allowBackendExecution: false,
    }),
    {
      settings: {
        enabled: true,
        preset: 'gbt-strict',
        maxImages: 4,
        subagentsEnabled: false,
        allowBackendExecution: false,
      },
    },
  );
});

test('settingsConfigOf 读取 flat config', () => {
  assert.deepEqual(settingsConfigOf({ config: { preset: 'default' } }), { preset: 'default' });
  assert.deepEqual(settingsConfigOf({}), {});
  assert.deepEqual(settingsConfigOf(null), {});
});

test('buildRoleOptions 使用固定角色名', () => {
  assert.equal(buildRoleOptions({}), undefined);
  assert.deepEqual(buildRoleOptions({ role: 'topology_auditor' }), { role: 'topology_auditor' });
  assert.deepEqual(
    buildRoleOptions({ role: 'render_author', goal: '绘制', ir: { a: 1 }, maxImages: 2 }),
    { role: 'render_author', goal: '绘制', ir: { a: 1 }, maxImages: 2 },
  );
});

test('ROLE_NAMES 与 host 固定的四个角色一致', () => {
  assert.deepEqual(ROLE_NAMES, [
    'crossing_verifier',
    'topology_auditor',
    'render_author',
    'render_reviewer',
  ]);
});

test('parseSubagentIds 去重并去空白', () => {
  assert.deepEqual(parseSubagentIds(' a, b ,a,, '), ['a', 'b']);
  assert.deepEqual(parseSubagentIds(undefined), []);
});

test('pickSessionRows 读取会话列表并标记主视图', () => {
  const rows = pickSessionRows({
    ids: ['s1', 's2', 's3'],
    byId: {
      s1: { id: 's1', title: 'First', running: false, retainedBy: { mainView: 0 } },
      s2: { id: 's2', title: 'Second', running: true, retainedBy: { mainView: 2 } },
      s3: { id: 's3', retainedBy: {} },
    },
  });
  assert.deepEqual(rows, [
    { id: 's1', title: 'First', running: false, main: false },
    { id: 's2', title: 'Second', running: true, main: true },
    { id: 's3', title: 's3', running: false, main: false },
  ]);
  assert.equal(pickDefaultSessionId(rows), 's2');
  assert.equal(pickDefaultSessionId([]), undefined);
  assert.deepEqual(pickSessionRows(undefined), []);
});

test('summarizeResult 给出简短状态', () => {
  assert.equal(summarizeResult('validate', { valid: false }), 'invalid');
  assert.equal(summarizeResult('validate', { valid: true }), 'valid');
  assert.equal(summarizeResult('status', { active: true }), 'active');
  assert.equal(summarizeResult('netlist', { netlist: 'x' }), 'netlist');
  assert.equal(
    summarizeResult('reader', { ir: { read_status: 'provisional' } }),
    'reader result (provisional)',
  );
});

const EXECUTION_GRANT = Object.freeze({
  token: 'a'.repeat(64),
  nonce: 'nonce-1',
  expires_at: 4102444800000,
  source_sha256: 'b'.repeat(64),
  topology_fingerprint: 'c'.repeat(64),
  backend: 'schemdraw',
  timeout_ms: 30000,
});

test('confirm 与 render 请求只用整块 grant 绑定执行', () => {
  const ir = { schema_version: '0.4.0' };
  const options = { backend: 'schemdraw' };
  const confirm = buildExecutionConfirmRequest({ ir, options });
  assert.equal(confirm.ok, true);
  assert.deepEqual(confirm.request, { action: 'confirm_execution', ir, options });
  assert.deepEqual(buildExecutionConfirmRequest({}).error.code, 'INVALID_REQUEST');
  assert.deepEqual(buildExecutionConfirmRequest({ ir: [] }).error.code, 'INVALID_REQUEST');

  const read = readExecutionGrant({ grant: EXECUTION_GRANT });
  assert.equal(read.ok, true);
  assert.equal(read.backend, 'schemdraw');
  assert.equal(read.source_sha256, EXECUTION_GRANT.source_sha256);
  assert.equal(read.topology_fingerprint, EXECUTION_GRANT.topology_fingerprint);
  assert.equal(read.expires_at, EXECUTION_GRANT.expires_at);

  const render = buildExecutionRenderRequest({ ir, options, grant: EXECUTION_GRANT });
  assert.equal(render.ok, true);
  assert.deepEqual(render.request, {
    action: 'render_execute',
    ir,
    options: { backend: 'schemdraw', grant: EXECUTION_GRANT },
  });
  // The Host binds the whole object; it must not be split into token + facts.
  assert.equal(render.request.options.grant, EXECUTION_GRANT);
  assert.equal(Object.hasOwn(render.request.options, 'facts'), false);
});

test('readExecutionGrant 拒绝缺失或无效的授权字段', () => {
  assert.equal(readExecutionGrant(undefined).error.code, 'EXECUTION_GRANT_INVALID');
  assert.equal(readExecutionGrant({}).error.code, 'EXECUTION_GRANT_INVALID');
  assert.equal(readExecutionGrant({ grant: [] }).error.code, 'EXECUTION_GRANT_INVALID');
  for (const field of ['token', 'backend', 'source_sha256', 'topology_fingerprint']) {
    const grant = { ...EXECUTION_GRANT, [field]: '' };
    assert.equal(readExecutionGrant({ grant }).error.code, 'EXECUTION_GRANT_INVALID', field);
  }
  for (const expires_at of [undefined, 0, -1, Number.NaN, '1']) {
    const grant = { ...EXECUTION_GRANT, expires_at };
    assert.equal(
      readExecutionGrant({ grant }).error.code,
      'EXECUTION_GRANT_INVALID',
      String(expires_at),
    );
  }
  assert.equal(
    buildExecutionRenderRequest({ ir: {}, grant: {} }).error.code,
    'EXECUTION_GRANT_INVALID',
  );
});

test('过期判断与展示时间稳定', () => {
  assert.equal(executionGrantExpired({ expires_at: 1000 }, 999), false);
  assert.equal(executionGrantExpired({ expires_at: 1000 }, 1000), true);
  assert.equal(executionGrantExpired({ expires_at: 1000 }, 1001), true);
  assert.equal(executionGrantExpired({}, 1), true);
  assert.equal(executionGrantExpired(null, 1), true);
  assert.equal(executionExpiryText(4102444800000), '2100-01-01T00:00:00.000Z');
  assert.equal(executionExpiryText(0), '1970-01-01T00:00:00.000Z');
  assert.equal(executionExpiryText(undefined), '');
  assert.equal(executionExpiryText('nope'), '');
});
