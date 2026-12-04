#!/usr/bin/env node
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TextDecoder } from 'node:util';
import { parseUniqueJson } from '../src/core/json-text.js';
import { executionPolicy } from '../src/render/executor.js';
import { readBounded } from './bounded-read.mjs';

const policy = executionPolicy();
// Mirrors the current executor allowlist; policy exposes backend names only.
const formats = { circuitikz: ['pdf', 'svg', 'png'], schemdraw: ['svg', 'png'] };
const sourceFormats = { circuitikz: 'tex', schemdraw: 'py' };
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const fail = (code) => {
  throw Object.assign(new Error('Receipt verification failed.'), { code });
};
const size = (value, limit) => Number.isSafeInteger(value) && value > 0 && value <= limit;
const hash = (value) =>
  typeof value === 'string' && value.length === 64 && /^[a-f0-9]{64}$/.test(value);
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/** Only compares supplied bytes. It does not establish execution or provenance. */
export function verifyReceiptFiles(args) {
  if (
    !Array.isArray(args) ||
    args.length !== 3 ||
    args.some((arg) => typeof arg !== 'string' || !arg.length)
  )
    fail('RECEIPT_USAGE');
  let receipt, source, artifact;
  try {
    const raw = readBounded(args[0], 18 * 1024 * 1024, 'receipt');
    const json = utf8.decode(raw);
    if (json.startsWith('\uFEFF')) fail('RECEIPT_INVALID');
    receipt = parseUniqueJson(json);
  } catch {
    fail('RECEIPT_INVALID');
  }
  if (
    !record(receipt) ||
    receipt.source_execution !== 'executed' ||
    !policy.backends.includes(receipt.backend) ||
    !Object.hasOwn(formats, receipt.backend) ||
    !formats[receipt.backend].includes(receipt.format) ||
    receipt.source_format !== sourceFormats[receipt.backend] ||
    typeof receipt.version !== 'string' ||
    !receipt.version.length ||
    receipt.version !== receipt.version.trim() ||
    receipt.version.length > 200 ||
    !size(receipt.source_bytes, policy.sourceLimitBytes) ||
    !size(receipt.bytes, policy.artifactLimitBytes) ||
    !hash(receipt.source_sha256) ||
    !hash(receipt.sha256) ||
    typeof receipt.source !== 'string' ||
    typeof receipt.artifact_base64 !== 'string' ||
    receipt.source.length > policy.sourceLimitBytes ||
    receipt.artifact_base64.length !== 4 * Math.ceil(receipt.bytes / 3)
  )
    fail('RECEIPT_INVALID');
  const declaredSource = Buffer.from(receipt.source, 'utf8');
  let declaredArtifact;
  try {
    // Roundtrip rejects unpaired surrogates and non-canonical base64 encodings.
    if (
      utf8.decode(declaredSource) !== receipt.source ||
      declaredSource.length !== receipt.source_bytes ||
      receipt.artifact_base64.length > Math.ceil(policy.artifactLimitBytes / 3) * 4
    )
      fail('RECEIPT_INVALID');
    declaredArtifact = Buffer.from(receipt.artifact_base64, 'base64');
    if (
      declaredArtifact.toString('base64') !== receipt.artifact_base64 ||
      declaredArtifact.length !== receipt.bytes
    )
      fail('RECEIPT_INVALID');
  } catch {
    fail('RECEIPT_INVALID');
  }
  try {
    source = readBounded(args[1], policy.sourceLimitBytes, 'source');
    artifact = readBounded(args[2], policy.artifactLimitBytes, 'artifact');
  } catch {
    fail('RECEIPT_IO');
  }
  try {
    utf8.decode(source);
  } catch {
    fail('RECEIPT_INVALID');
  }
  const source_sha256 = digest(source),
    artifact_sha256 = digest(artifact);
  const report = {
    schema_version: 'render-receipt-check/1.0',
    scope: 'supplied-receipt-bytes-only',
    backend: receipt.backend,
    format: receipt.format,
    source_sha256,
    artifact_sha256,
    source_bytes: source.length,
    artifact_bytes: artifact.length,
    matches:
      source.equals(declaredSource) &&
      artifact.equals(declaredArtifact) &&
      source_sha256 === receipt.source_sha256 &&
      artifact_sha256 === receipt.sha256,
  };
  return { report, source, artifact };
}

export function main(args) {
  return verifyReceiptFiles(args).report;
}

function isDirectInvocation() {
  try {
    return (
      !!process.argv[1] &&
      realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url))
    );
  } catch {
    return false;
  }
}
if (isDirectInvocation()) {
  try {
    const result = main(process.argv.slice(2));
    process.stdout.write(`${JSON.stringify(result)}\n`);
    process.exitCode = result.matches ? 0 : 2;
  } catch (error) {
    const code = ['RECEIPT_USAGE', 'RECEIPT_INVALID', 'RECEIPT_IO'].includes(error?.code)
      ? error.code
      : 'RECEIPT_INVALID';
    process.stderr.write(`verify-render-receipt: ${code}\n`);
    process.exitCode = 1;
  }
}
