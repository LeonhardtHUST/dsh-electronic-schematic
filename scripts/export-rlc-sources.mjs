#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderSchematic } from '../src/render/index.js';

const FIXTURE = new URL('../tests/fixtures/rlc-series-parallel.ir.json', import.meta.url);
const FIXTURE_FILE = 'tests/fixtures/rlc-series-parallel.ir.json';
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

// Fixed input and destinations only. This prepares source; no backend is probed
// or executed, and importing the module never creates artifacts.
export function main() {
  if (arguments.length !== 0)
    throw new Error('this generator takes no arguments; the input IR is fixed');
  const fixtureBytes = readFileSync(FIXTURE);
  const ir = JSON.parse(fixtureBytes.toString('utf8'));
  const outputs = [
    ['circuitikz', 'diagram.tex', 'tex'],
    ['schemdraw', 'diagram.py', 'py'],
  ].map(([backend, file, format]) => {
    const rendered = renderSchematic(ir, { backend, preset: 'default' });
    if (rendered.format !== format || typeof rendered.source !== 'string' || !rendered.source) {
      throw new Error(`${backend} did not return the expected source format`);
    }
    return { backend, file, bytes: Buffer.from(rendered.source, 'utf8') };
  });
  // Generate both sources before making any directory, then create a fresh
  // directory atomically and write every fixed filename exclusively.
  const directory = mkdtempSync(join(tmpdir(), 'dsh-rlc-sources-'));
  const receipt = {
    schema_version: 'rlc-sources/1.0',
    directory,
    receipt_file: 'receipt.json',
    fixture: { file: FIXTURE_FILE, bytes: fixtureBytes.length, sha256: sha256(fixtureBytes) },
    preset: 'default',
    source_execution: 'not-executed',
    artifacts: outputs.map(({ backend, file, bytes }) => ({
      backend,
      file,
      bytes: bytes.length,
      sha256: sha256(bytes),
      source_execution: 'not-executed',
    })),
  };
  for (const { file, bytes } of outputs)
    writeFileSync(join(directory, file), bytes, { flag: 'wx' });
  writeFileSync(join(directory, receipt.receipt_file), `${JSON.stringify(receipt, null, 2)}\n`, {
    encoding: 'utf8',
    flag: 'wx',
  });
  return receipt;
}

function isDirectInvocation() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}
if (isDirectInvocation()) {
  try {
    if (process.argv.length !== 2)
      throw new Error('this generator takes no arguments; the input IR is fixed');
    process.stdout.write(`${JSON.stringify(main())}\n`);
  } catch (error) {
    process.stderr.write(`export-rlc-sources: ${String(error?.message ?? error)}\n`);
    process.exitCode = 1;
  }
}
