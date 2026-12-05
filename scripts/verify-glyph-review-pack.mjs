#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { opendirSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TextDecoder } from 'node:util';
import { parseUniqueJson } from '../src/core/json-text.js';
import { readBounded } from './bounded-read.mjs';
import {
  REVIEW_PACK_FILES,
  REVIEW_PACK_SCHEMA,
  REVIEW_PACK_SCOPE,
} from './glyph-review-pack-format.mjs';

const files = Object.values(REVIEW_PACK_FILES);
const expectedMembers = new Set([...files, 'CHECKLIST.md', 'manifest.json']);
const METADATA_LIMIT = 64 * 1024;
const SVG_LIMIT = 256 * 1024;
const fail = (code) => {
  throw Object.assign(new Error('Review pack verification failed.'), { code });
};

const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const isSha256 = (value) =>
  typeof value === 'string' && value.length === 64 && /^[0-9a-f]{64}$/u.test(value);

function requireMemberRoster(root) {
  const directory = opendirSync(root);
  const remaining = new Set(expectedMembers);
  try {
    for (let member; (member = directory.readSync()) !== null;) {
      if (!remaining.delete(member.name)) fail('PACK_MEMBERS_INVALID');
    }
  } finally {
    directory.closeSync();
  }
  if (remaining.size) fail('PACK_IO');
}

/** Check the fixed member roster and bytes; an optional digest must come from outside the pack. */
export function verifyGlyphReviewPack(directory, { manifestSha256 } = {}) {
  if (
    typeof directory !== 'string' ||
    !directory.trim() ||
    (manifestSha256 !== undefined && !isSha256(manifestSha256))
  )
    fail('PACK_USAGE');
  let root;
  try {
    root = realpathSync(resolve(directory));
    requireMemberRoster(root);
  } catch (error) {
    if (error.code === 'PACK_MEMBERS_INVALID') throw error;
    fail('PACK_IO');
  }
  let manifest;
  let manifestCheck;
  try {
    const bytes = readBounded(join(root, 'manifest.json'), METADATA_LIMIT, 'manifest');
    manifest = parseUniqueJson(
      new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes),
    );
    if (manifestSha256 !== undefined) {
      const sha256 = digest(bytes);
      manifestCheck = { sha256, matches: sha256 === manifestSha256 };
    }
  } catch {
    fail('PACK_MANIFEST_INVALID');
  }
  if (
    manifest?.schema_version !== REVIEW_PACK_SCHEMA ||
    manifest.scope !== REVIEW_PACK_SCOPE ||
    manifest.runtime_release !== false ||
    !Array.isArray(manifest.cases) ||
    manifest.cases.length !== files.length
  )
    fail('PACK_MANIFEST_INVALID');

  const byFile = new Map();
  for (const item of manifest.cases) {
    if (
      !files.includes(item?.file) ||
      byFile.has(item.file) ||
      !Number.isSafeInteger(item.bytes) ||
      item.bytes < 1 ||
      item.bytes > SVG_LIMIT ||
      !isSha256(item.sha256)
    ) {
      fail('PACK_MANIFEST_INVALID');
    }
    byFile.set(item.file, item);
  }

  let checked;
  try {
    // The checklist is editable and only required to exist as a regular file.
    readBounded(join(root, 'CHECKLIST.md'), METADATA_LIMIT, 'checklist');
    checked = files.map((file) => {
      const expected = byFile.get(file);
      const body = readBounded(join(root, file), SVG_LIMIT, 'review SVG');
      const sha256 = digest(body);
      return {
        file,
        bytes: body.length,
        sha256,
        matches: body.length === expected.bytes && sha256 === expected.sha256,
      };
    });
  } catch {
    fail('PACK_IO');
  }
  return {
    schema_version: 'glyph-review-pack-check/1.0',
    scope: manifestCheck
      ? 'pinned-manifest-and-svg-bytes-only'
      : 'supplied-manifest-and-svg-bytes-only',
    runtime_release: false,
    matches: (manifestCheck?.matches ?? true) && checked.every(({ matches }) => matches),
    ...(manifestCheck ? { manifest: manifestCheck } : {}),
    files: checked,
  };
}

async function verifyLocalReplay(directory) {
  let local;
  try {
    // Read the fixed case list from the installed repo, not the supplied pack.
    // The import is lazy so byte-only verification need not load the renderer.
    const { prepareGlyphReviewPack } = await import('./export-glyph-review-pack.mjs');
    local = prepareGlyphReviewPack();
  } catch {
    fail('PACK_REPLAY_FAILED');
  }
  const result = verifyGlyphReviewPack(directory, { manifestSha256: local.manifest_sha256 });
  const expected = new Map(local.manifest.cases.map((item) => [item.file, item]));
  const comparisons = result.files.map(({ file, bytes, sha256 }) => ({
    file,
    matches: expected.get(file)?.bytes === bytes && expected.get(file)?.sha256 === sha256,
  }));
  return {
    ...result,
    scope: 'local-fixed-recipe-and-svg-bytes-only',
    matches: result.matches && comparisons.every(({ matches }) => matches),
    local_replay: { manifest_sha256: local.manifest_sha256, files: comparisons },
  };
}

function isDirectInvocation() {
  try {
    return (
      !!process.argv[1] && realpathSync(resolve(process.argv[1])) === fileURLToPath(import.meta.url)
    );
  } catch {
    return false;
  }
}

if (isDirectInvocation()) {
  try {
    const args = process.argv.slice(2);
    const replay = args.length === 2 && args[1] === '--replay-local';
    if (!replay && args.length !== 1 && !(args.length === 3 && args[1] === '--manifest-sha256'))
      fail('PACK_USAGE');
    const result = replay
      ? await verifyLocalReplay(args[0])
      : verifyGlyphReviewPack(args[0], { manifestSha256: args[2] });
    process.stdout.write(`${JSON.stringify(result)}\n`);
    process.exitCode = result.matches ? 0 : 2;
  } catch (error) {
    process.stderr.write(`verify-glyph-review-pack: ${error.code ?? 'PACK_IO'}\n`);
    process.exitCode = 1;
  }
}
