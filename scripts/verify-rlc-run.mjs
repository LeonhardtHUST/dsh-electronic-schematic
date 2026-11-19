#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { executionPolicy } from '../src/render/executor.js';
import { main as verifyReceipt } from './verify-render-receipt.mjs';
import { main as verifyReadback } from './verify-rlc-readback.mjs';

const fail = () => {
  throw Object.assign(new Error('Invalid RLC run check input.'), { code: 'RLC_RUN_INVALID' });
};

/** Joins supplied byte and group checks; does not establish execution provenance. */
export function main(args) {
  if (
    !Array.isArray(args) ||
    args.length !== 5 ||
    args.some((arg) => typeof arg !== 'string' || !arg.length) ||
    !executionPolicy().backends.includes(args[0])
  )
    fail();
  const [backend, receiptPath, sourcePath, artifactPath, readbackPath] = args;
  const report = (reason) => ({
    schema_version: 'rlc-run-check/1.0',
    scope: 'supplied-receipt-and-groups-only',
    backend,
    matches: reason === null,
    reason,
  });
  let execution;
  try {
    execution = verifyReceipt([receiptPath, sourcePath, artifactPath]);
  } catch {
    fail();
  }
  if (!execution.matches) return report('execution-bytes-mismatch');
  if (execution.backend !== backend) return report('backend-mismatch');
  // This is a declaration check only, not SVG parsing or format certification.
  if (execution.format !== 'svg') return report('format-not-svg');
  let readback;
  try {
    readback = verifyReadback([backend, sourcePath, artifactPath, readbackPath]);
  } catch (error) {
    if (error?.code === 'READBACK_EVIDENCE_MISMATCH') return report('readback-mismatch');
    fail();
  }
  if (!readback.matches) return report('readback-mismatch');
  if (
    execution.source_sha256 !== readback.source_sha256 ||
    execution.artifact_sha256 !== readback.artifact_sha256
  )
    return report('cross-check-digest-mismatch');
  return report(null);
}

function direct() {
  try {
    return (
      !!process.argv[1] &&
      realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url))
    );
  } catch {
    return false;
  }
}
if (direct()) {
  try {
    const result = main(process.argv.slice(2));
    process.stdout.write(`${JSON.stringify(result)}\n`);
    process.exitCode = result.matches ? 0 : 2;
  } catch {
    process.stderr.write('verify-rlc-run: RLC_RUN_INVALID\n');
    process.exitCode = 1;
  }
}
