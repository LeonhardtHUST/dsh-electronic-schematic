#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TextDecoder } from 'node:util';
import { parseUniqueJson } from '../src/core/json-text.js';
import { executionPolicy } from '../src/render/executor.js';
import { readBounded } from './bounded-read.mjs';

const { backends, sourceLimitBytes, artifactLimitBytes } = executionPolicy();
const invalid = () => {
  throw Object.assign(new Error('LABEL_READBACK_INVALID'), { code: 'LABEL_READBACK_INVALID' });
};
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
function exact(value, fields) {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === fields.length &&
    fields.every((key) => Object.hasOwn(value, key))
  );
}
function label(value) {
  if (typeof value !== 'string' || !value.length || value.length > 128 || value !== value.trim())
    return false;
  for (const char of value) {
    const cp = char.codePointAt(0);
    if (cp < 32 || (cp >= 127 && cp <= 159) || (cp >= 0xd800 && cp <= 0xdfff)) return false;
  }
  return true;
}
function validate(data) {
  if (
    !exact(data, ['schema_version', 'artifact_sha256', 'terminals', 'reference_ground_label']) ||
    data.schema_version !== 'schematic-label-observations/1.0' ||
    typeof data.artifact_sha256 !== 'string' ||
    data.artifact_sha256.length !== 64 ||
    !/^[0-9a-f]{64}$/.test(data.artifact_sha256) ||
    !Array.isArray(data.terminals) ||
    data.terminals.length < 1 ||
    data.terminals.length > 256 ||
    !label(data.reference_ground_label)
  )
    invalid();
  const seen = new Set();
  for (const terminal of data.terminals) {
    if (
      !exact(terminal, ['component_id', 'terminal_id', 'net_label']) ||
      !Object.values(terminal).every(label)
    )
      invalid();
    const key = JSON.stringify([terminal.component_id, terminal.terminal_id]);
    if (seen.has(key)) invalid();
    seen.add(key);
  }
  if (!data.terminals.some((terminal) => terminal.net_label === data.reference_ground_label))
    invalid();
}

/** Converts caller-transcribed labels only; does not inspect an image or establish execution. */
export function main(args) {
  if (
    !Array.isArray(args) ||
    args.length !== 4 ||
    args.some((arg) => typeof arg !== 'string' || !arg.length) ||
    !backends.includes(args[0])
  )
    invalid();
  let source, artifact, data;
  try {
    const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
    const json = utf8.decode(readBounded(args[3], 64 * 1024, 'observations'));
    if (json.startsWith('\uFEFF')) invalid();
    data = parseUniqueJson(json);
    validate(data);
    source = readBounded(args[1], sourceLimitBytes, 'source');
    utf8.decode(source); // Validate without normalizing BOM or line endings in the digest.
    artifact = readBounded(args[2], artifactLimitBytes, 'artifact');
  } catch {
    invalid();
  }
  const artifact_sha256 = sha256(artifact);
  if (artifact_sha256 !== data.artifact_sha256)
    throw Object.assign(new Error('LABEL_READBACK_ARTIFACT_MISMATCH'), {
      code: 'LABEL_READBACK_ARTIFACT_MISMATCH',
    });
  const groups = new Map();
  for (const { component_id, terminal_id, net_label } of data.terminals) {
    if (!groups.has(net_label))
      groups.set(net_label, {
        terminals: [],
        referenceGround: net_label === data.reference_ground_label,
      });
    groups.get(net_label).terminals.push([component_id, terminal_id]);
  }
  return {
    schema_version: 'schematic-readback/1.0',
    backend: args[0],
    source_sha256: sha256(source),
    artifact_sha256,
    groups: [...groups.values()],
  };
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
    process.stdout.write(`${JSON.stringify(main(process.argv.slice(2)))}\n`);
  } catch (error) {
    const mismatch = error?.code === 'LABEL_READBACK_ARTIFACT_MISMATCH';
    process.stderr.write(
      `${mismatch ? 'LABEL_READBACK_ARTIFACT_MISMATCH' : 'LABEL_READBACK_INVALID'}\n`,
    );
    process.exitCode = mismatch ? 2 : 1;
  }
}
