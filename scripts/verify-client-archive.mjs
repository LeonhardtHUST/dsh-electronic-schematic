#!/usr/bin/env node
/** Offline evidence check for the two sanitized client archives, not native ENET authentication. */
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { TextDecoder } from 'node:util';
import { fileURLToPath } from 'node:url';
import { parseUniqueJson } from '../src/core/json-text.js';
import { readBounded } from './bounded-read.mjs';
import { compareGroups, groupsFromEnet } from './verify-client-netlist.mjs';

const roots = {
  'single-page': 'eda-client-netlist',
  'bound-two-page': 'eda-client-two-page',
};
// Fixed fixture intent: expected type and explicit library footprint, not
// inferred from the letter in a recovered designator or from the client record.
const inventory = {
  'single-page': {
    C1: ['CAP', 'C0603'],
    L1: ['IND', 'L0603'],
    R1: ['RES', 'R0603'],
    R2: ['RES', 'R0603'],
  },
  'bound-two-page': {
    R1: ['RES', 'R0603'],
    R2: ['RES', 'R0603'],
    R3: ['RES', 'R0603'],
    R4: ['RES', 'R0603'],
  },
};
const projections = {
  'single-page': { project: 'dsh-passive-fixture', pages: ['P1'] },
  'bound-two-page': { project: 'dsh-flat-passive-fixture', pages: ['RootSheet', 'BranchSheet'] },
};
const INVALID = 'CLIENT_ARCHIVE_INVALID';
const sha256 = /^[0-9a-f]{64}$/u;
const require = (condition) => {
  if (!condition) throw Object.assign(new Error(INVALID), { code: INVALID });
};

export function checkClientArchive(name, { document, expected, manifest }) {
  require(Object.hasOwn(inventory, name));
  require(document?.version === '2.0.0' && Array.isArray(document.components));
  require(manifest?.schema_version === 'eda-client-netlist/1.0');
  const actual = groupsFromEnet(document);
  const groups = compareGroups(actual, expected);
  const observed = compareGroups(actual, manifest.observed ?? manifest.verification?.groups);
  const parts = new Map(
    document.components.map(({ ref, device, footprint, pins }) => [
      ref,
      { device, footprint, pins },
    ]),
  );
  const oracle = inventory[name];
  const mismatchedParts = Object.entries(oracle)
    .filter(([id, [device, footprint]]) => {
      const part = parts.get(id);
      return (
        !part ||
        part.device !== device ||
        part.footprint !== footprint ||
        Object.keys(part.pins).length !== 2 ||
        !Object.hasOwn(part.pins, '1') ||
        !Object.hasOwn(part.pins, '2')
      );
    })
    .map(([id]) => id);
  const extraPartCount = [...parts.keys()].filter((id) => !Object.hasOwn(oracle, id)).length;
  const raw = document.raw;
  const matchingMetadata =
    Number.isSafeInteger(raw?.bytes) &&
    raw.bytes > 0 &&
    typeof raw.sha256 === 'string' &&
    raw.sha256.length === 64 &&
    sha256.test(raw.sha256) &&
    manifest.read?.version === document.version &&
    manifest.export_file?.matches_api_read === true &&
    [manifest.read, manifest.export_file].every(
      (item) => item.bytes === raw.bytes && item.sha256 === raw.sha256,
    );
  const packagesMatch = mismatchedParts.length === 0 && extraPartCount === 0;
  const { project, pages } = projections[name];
  const recordedPages = manifest.project?.pages;
  const projectionMatches =
    manifest.project?.name === project &&
    manifest.export_file?.name === `${project}.enet` &&
    Array.isArray(recordedPages) &&
    recordedPages.length === pages.length &&
    pages.every((page, i) => recordedPages[i] === page);
  const { export_file: file } = manifest;
  // No historical counts for the single-page export. The two-page archive
  // explicitly records that all exported components are identified devices.
  const exportInventoryMatches =
    name === 'single-page'
      ? null
      : file?.components === parts.size &&
        file.with_designator === parts.size &&
        file.without_designator === 0 &&
        file.hash_prefixed_designators === 0 &&
        file.pinless_components === 0;
  const manifestGroupsMatch = observed.matches && manifest.verification?.matches === true;
  return {
    scope: 'fixed-sanitized-client-archive-consistency-only',
    fixture: name,
    groups_match: groups.matches,
    manifest_groups_match: manifestGroupsMatch,
    component_metadata_matches: packagesMatch,
    recorded_raw_metadata_matches: matchingMetadata,
    recorded_projection_matches: projectionMatches,
    recorded_export_inventory_matches: exportInventoryMatches,
    mismatched_parts: mismatchedParts.sort(),
    extra_part_count: extraPartCount,
    matches:
      groups.matches &&
      manifestGroupsMatch &&
      packagesMatch &&
      matchingMetadata &&
      projectionMatches &&
      exportInventoryMatches !== false,
  };
}

export function verifyClientArchive(name) {
  require(Object.hasOwn(roots, name));
  const root = new URL(`../docs/evidence/${roots[name]}/`, import.meta.url);
  const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  const read = (filename) => {
    const bytes = readBounded(new URL(filename, root), 64 * 1024, 'client archive');
    return {
      sha256: createHash('sha256').update(bytes).digest('hex'),
      data: parseUniqueJson(utf8.decode(bytes)),
    };
  };
  const document = read('enet-sanitized.json');
  const expected = read('groups.expected.json');
  const manifest = read('manifest.json').data;
  const report = checkClientArchive(name, {
    document: document.data,
    expected: expected.data,
    manifest,
  });
  const bound =
    name === 'single-page'
      ? manifest.evidence?.sanitized_sha256 === document.sha256 &&
        manifest.evidence?.expected_sha256 === expected.sha256
      : null; // The historical two-page manifest does not carry these two digests.
  return {
    ...report,
    sanitized_sha256: document.sha256,
    expected_sha256: expected.sha256,
    recorded_sanitized_digests_match: bound,
    matches: report.matches && bound !== false,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    require(process.argv.length === 3);
    const result = verifyClientArchive(process.argv[2]);
    console.log(JSON.stringify(result, null, 2));
    process.exitCode = result.matches ? 0 : 2;
  } catch {
    console.error(INVALID);
    process.exitCode = 1;
  }
}
