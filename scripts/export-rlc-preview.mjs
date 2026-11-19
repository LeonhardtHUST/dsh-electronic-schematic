#!/usr/bin/env node
/**
 * Fixed-input RLC browser smoke artifact generator.
 *
 * Reads only `tests/fixtures/rlc-series-parallel.ir.json`, renders the fixed
 * SVG/default backend through `src/render/index.js`, and writes `diagram.svg`
 * into a brand-new unique directory under the system temp directory. It then
 * prints a single readable JSON object with the file URL and SHA-256 so a
 * browser check can open the artifact.
 *
 * Importing this module has no side effects: all work happens in `main()`,
 * which runs only when the file is executed directly and never under the
 * node:test harness. It starts no browser, network request, Host, or backend.
 */
import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { renderSchematic } from '../src/render/index.js';

const SCRIPT_PATH = fileURLToPath(import.meta.url);
const FIXTURE_PATH = resolve(dirname(SCRIPT_PATH), '../tests/fixtures/rlc-series-parallel.ir.json');

function isDirectInvocation() {
  const entry = process.argv[1];
  if (entry === undefined || entry === '') return false;
  const candidate = isAbsolute(entry) ? entry : resolve(entry);
  try {
    return realpathSync(candidate) === realpathSync(SCRIPT_PATH);
  } catch {
    return candidate === SCRIPT_PATH;
  }
}

/**
 * Render the fixed fixture and write it into a unique temp directory.
 * @returns {{url: string, sha256: string}} the artifact metadata.
 */
export function main() {
  if (process.env.NODE_TEST_CONTEXT !== undefined) {
    return undefined;
  }
  const ir = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'));
  const result = renderSchematic(ir, { backend: 'svg', preset: 'default' });
  if (typeof result.svg !== 'string' || result.svg === '') {
    throw new Error('render did not return an SVG document');
  }

  // mkdtempSync atomically creates a new directory; the artifact then uses
  // the exclusive wx flag so an existing file is never overwritten.
  const directory = mkdtempSync(join(tmpdir(), 'dsh-rlc-preview-'));
  const file = join(directory, 'diagram.svg');
  writeFileSync(file, result.svg, { encoding: 'utf8', flag: 'wx' });

  const sha256 = createHash('sha256').update(result.svg, 'utf8').digest('hex');
  return { url: pathToFileURL(file).href, sha256 };
}

if (isDirectInvocation()) {
  try {
    if (process.argv.length > 2) {
      throw new Error('this generator takes no arguments; the input IR is fixed');
    }
    const output = main();
    if (output !== undefined) process.stdout.write(`${JSON.stringify(output)}\n`);
  } catch (error) {
    process.stderr.write(`export-rlc-preview: ${String(error?.message ?? error)}\n`);
    process.exitCode = 1;
  }
}
