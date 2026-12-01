#!/usr/bin/env node
/** Offline circuit authoring for an explicit, small R/L/C/DC-V text format. */
import { resolve } from 'node:path';
import { TextDecoder } from 'node:util';
import { fileURLToPath } from 'node:url';
import { MAX_PASSIVE_TEXT_BYTES, parsePassiveText } from '../src/core/passive-text.js';
import { renderSchematic } from '../src/render/index.js';
import { readBounded } from './bounded-read.mjs';

const BACKENDS = ['svg', 'circuitikz', 'schemdraw'];
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [file, backend = 'svg'] = process.argv.slice(2);
    if (!file || process.argv.length > 4 || !BACKENDS.includes(backend))
      throw new Error('PASSIVE_TEXT_UNSUPPORTED');
    const source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
      readBounded(file, MAX_PASSIVE_TEXT_BYTES, 'circuit text'),
    );
    const ir = parsePassiveText(source);
    const render = renderSchematic(ir, { backend, preset: 'default' });
    console.log(
      JSON.stringify(
        {
          schema_version: 'schematic-passive-drawing/1.0',
          scope: 'offline-preview-and-source-only',
          ir,
          render,
        },
        null,
        2,
      ),
    );
  } catch {
    console.error('PASSIVE_TEXT_UNSUPPORTED');
    process.exitCode = 1;
  }
}
