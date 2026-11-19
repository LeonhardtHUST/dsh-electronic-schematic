#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TextDecoder } from 'node:util';

import { readBounded } from './bounded-read.mjs';

import { executionPolicy } from '../src/render/executor.js';
import { verifyReadbackEvidence } from '../src/render/readback-evidence.js';

const FIXTURE = new URL('../tests/fixtures/rlc-series-parallel.ir.json', import.meta.url);
const { backends, sourceLimitBytes, artifactLimitBytes } = executionPolicy();
const evidenceLimitBytes = 64 * 1024;
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

export function main(args) {
  if (args.length !== 4 || !backends.includes(args[0])) {
    throw new Error(
      'usage: verify-rlc-readback.mjs <circuitikz|schemdraw> <source-file> <artifact-file> <evidence-file>',
    );
  }
  const [backend, sourcePath, artifactPath, evidencePath] = args;
  const ir = JSON.parse(utf8.decode(readBounded(FIXTURE, evidenceLimitBytes, 'RLC fixture')));
  // Keep a leading UTF-8 BOM, if present, in the source hash. Invalid UTF-8 must
  // not be normalized into a different byte sequence by replacement characters.
  const source = utf8.decode(readBounded(sourcePath, sourceLimitBytes, 'source'));
  const artifact = readBounded(artifactPath, artifactLimitBytes, 'artifact');
  const evidence = JSON.parse(
    utf8.decode(readBounded(evidencePath, evidenceLimitBytes, 'evidence')),
  );
  return {
    schema_version: 'rlc-readback-check/1.0',
    scope: 'supplied-groups-only',
    ...verifyReadbackEvidence({ ir, backend, source, artifact, evidence }),
  };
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
    // Do not print JSON parser excerpts or filesystem paths from the evidence.
    const message =
      error instanceof SyntaxError
        ? 'invalid JSON input'
        : error?.code
          ? String(error.code)
          : String(error?.message ?? error);
    process.stderr.write(`verify-rlc-readback: ${message}\n`);
    process.exitCode = 1;
  }
}
