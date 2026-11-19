import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { test } from 'node:test';
import { main as verifyReceipt } from '../../scripts/verify-render-receipt.mjs';
import { resultDownloads } from '../../src/client/helpers.js';

const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const artifact = Buffer.from([0, 127, 128, 255]);
const source = '\uFEFFfixture Ω 😃\r\n';
const prefix = 'dsh-client-receipt-';

function data(backend = 'schemdraw') {
  return {
    backend,
    format: backend === 'schemdraw' ? 'svg' : 'pdf',
    source_format: backend === 'schemdraw' ? 'py' : 'tex',
    source_execution: 'executed',
    version: 'mock renderer',
    bytes: artifact.length,
    source_bytes: Buffer.byteLength(source),
    sha256: digest(artifact),
    source_sha256: digest(source),
    source,
    artifact_base64: artifact.toString('base64'),
    request_agent: 'private agent',
    job: { id: 'private job' },
    report: { private_trace: 'private trace' },
    arbitrary: 'private arbitrary',
  };
}

for (const backend of ['schemdraw', 'circuitikz']) {
  test(`${backend} receipt download preserves only the byte-check fields and works with the offline CLI`, (t) => {
    const input = data(backend);
    const [output, copiedSource, receipt] = resultDownloads('render_execute', input);
    assert.deepEqual(
      [output.kind, copiedSource.kind, receipt.kind],
      ['artifact', 'source', 'receipt'],
    );
    assert.equal(receipt.filename, 'execution-data.json');
    assert.match(receipt.mimeType, /^application\/json(?:;.*)?$/);
    const {
      request_agent: _agent,
      job: _job,
      report: _report,
      arbitrary: _arbitrary,
      ...expected
    } = input;
    assert.deepEqual(JSON.parse(receipt.text), expected);
    const root = realpathSync(tmpdir());
    const dir = realpathSync(mkdtempSync(join(root, prefix)));
    t.after(() => {
      assert.equal(dirname(dir), root);
      assert.ok(basename(dir).startsWith(prefix));
      rmSync(dir, { recursive: true });
    });
    const paths = [receipt, copiedSource, output].map((file) => {
      const path = join(dir, file.filename);
      writeFileSync(path, file.bytes ?? file.text, { flag: 'wx' });
      return path;
    });
    const checked = verifyReceipt(paths);
    assert.equal(checked.matches, true);
    assert.equal(checked.scope, 'supplied-receipt-bytes-only');
    assert.equal(checked.source_sha256, input.source_sha256);
    assert.equal(checked.artifact_sha256, input.sha256);
  });
}

for (const [field, value] of [
  ['version', undefined],
  ['version', ' '],
  ['version', ' untrimmed '],
  ['version', 'v'.repeat(201)],
  ['source_bytes', undefined],
  ['source_bytes', source.length],
  ['source_bytes', 1_000_001],
  ['sha256', 'A'.repeat(64)],
  ['source_sha256', `${'a'.repeat(64)}\n`],
]) {
  test(`invalid ${field} omits the receipt while preserving the original two downloads`, () => {
    assert.deepEqual(
      resultDownloads('render_execute', { ...data(), [field]: value }).map(({ kind }) => kind),
      ['artifact', 'source'],
    );
  });
}

test('a non-lossless source string cannot be offered as receipt data', () => {
  assert.deepEqual(
    resultDownloads('render_execute', { ...data(), source: '\ud800', source_bytes: 3 }).map(
      ({ kind }) => kind,
    ),
    ['artifact', 'source'],
  );
});

test('a Client without the Unicode check still offers the existing two downloads', () => {
  const descriptor = Object.getOwnPropertyDescriptor(String.prototype, 'isWellFormed');
  assert.ok(descriptor);
  try {
    Object.defineProperty(String.prototype, 'isWellFormed', { ...descriptor, value: undefined });
    assert.deepEqual(
      resultDownloads('render_execute', data()).map(({ kind }) => kind),
      ['artifact', 'source'],
    );
  } finally {
    Object.defineProperty(String.prototype, 'isWellFormed', descriptor);
  }
});

test('invalid artifact or preview data cannot create an execution receipt download', () => {
  assert.deepEqual(
    resultDownloads('render_execute', { ...data(), artifact_base64: 'AH+A/x==' }),
    [],
  );
  assert.deepEqual(
    resultDownloads('render_execute', { ...data(), source_execution: 'not-executed' }),
    [],
  );
  assert.ok(!resultDownloads('render', data()).some(({ kind }) => kind === 'receipt'));
});

test('structurally valid caller digest is copied, not claimed verified by the Client', () => {
  const input = { ...data(), sha256: '0'.repeat(64) };
  const receipt = resultDownloads('render_execute', input).find(({ kind }) => kind === 'receipt');
  assert.equal(JSON.parse(receipt.text).sha256, input.sha256);
});
