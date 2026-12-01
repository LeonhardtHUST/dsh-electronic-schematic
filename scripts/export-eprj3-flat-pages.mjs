#!/usr/bin/env node
/** Bounded, offline flattening to a two-sheet passive sidecar design. */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertSafeData } from '../src/core/data.js';
import { readUniqueJson } from './bounded-read.mjs';
import { readPassiveSheet } from './export-eprj3-design.mjs';
import { resolvePageConnectivity } from './page-connectivity.mjs';

const CODE = 'EPRJ3_FLAT_PAGES_UNSUPPORTED';
const key = JSON.stringify;
const order = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const fail = () => {
  throw Object.assign(new Error(CODE), { code: CODE });
};

export function toFlatPassiveDesign(document, footprintRows) {
  try {
    assertSafeData(document);
    assertSafeData(footprintRows);
    if (
      !Array.isArray(document?.instances) ||
      document.instances.length !== 2 ||
      !Array.isArray(footprintRows) ||
      footprintRows.length !== 2
    )
      fail();
    const packages = new Map(
      footprintRows.map((row) => {
        if (
          !row ||
          Object.keys(row).length !== 2 ||
          !Array.isArray(row.path) ||
          !Object.hasOwn(row, 'footprints')
        )
          fail();
        return [key(row.path), row.footprints];
      }),
    );
    if (packages.size !== 2) fail();
    if (
      document.instances.some(
        (item) =>
          !Array.isArray(item?.ir?.components) ||
          item.ir.components.length < 2 ||
          item.ir.components.length > 8,
      )
    )
      fail();
    const { groups } = resolvePageConnectivity(document);
    const pages = document.instances.toSorted((a, b) => a.path.length - b.path.length);
    if (
      groups.filter((group) => group.referenceGround).length !== 1 ||
      groups.some((group) => group.terminals.length < 2)
    )
      fail();
    const terminalNet = new Map();
    groups.forEach(({ terminals, referenceGround }, index) => {
      const name = referenceGround ? 'REF' : `NET_${index + 1}`;
      for (const terminal of terminals) terminalNet.set(key(terminal), name);
    });
    const counters = new Map();
    const design = {
      name: 'dsh-flat-passive-fixture',
      sheet: { schematic: 'Schematic1', name: 'P1' },
      sheets: 2,
      sheetNames: ['RootSheet', 'BranchSheet'],
      skipPcb: true,
      powers: { REF: 'down' },
      blocks: [],
      parts: [],
    };
    const partMap = [];
    for (const [pageIndex, { path, ir }] of pages.entries()) {
      const packagesForPage = packages.get(key(path));
      const { parts } = readPassiveSheet(ir, packagesForPage);
      const ids = [];
      for (const part of parts.toSorted((a, b) => order(a.id, b.id))) {
        const prefix = part.id[0];
        const index = (counters.get(prefix) ?? 0) + 1;
        counters.set(prefix, index);
        const id = `${prefix}${index}`;
        const pins = Object.fromEntries(
          ['1', '2'].map((pin) => {
            const name = terminalNet.get(key([path, part.id, pin]));
            if (!name) fail();
            return [pin, name];
          }),
        );
        ids.push(id);
        design.parts.push({ ...part, id, pins });
        partMap.push({
          path: [...path],
          source_id: part.id,
          target_id: id,
          sheet: design.sheetNames[pageIndex],
        });
      }
      design.blocks.push({
        title: pageIndex === 0 ? 'ROOT' : 'BRANCH',
        sheet: pageIndex + 1,
        parts: ids,
      });
    }
    return { scope: 'explicit-bindings-flattened-to-two-sheets', design, part_map: partMap };
  } catch {
    fail();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.length !== 4) fail();
    const [wrapper, footprints] = process.argv.slice(2);
    const result = toFlatPassiveDesign(
      readUniqueJson(wrapper, 512 * 1024, 'page wrapper'),
      readUniqueJson(footprints, 4096, 'footprint rows'),
    );
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } catch {
    console.error(CODE);
    process.exitCode = 1;
  }
}
