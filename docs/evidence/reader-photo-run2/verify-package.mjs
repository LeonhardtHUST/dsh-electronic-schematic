import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [packageRoot] = process.argv.slice(2);
assert.equal(process.argv.length, 3, 'Pass the unpacked candidate package root.');
const load = (path) => import(pathToFileURL(resolve(packageRoot, path)).href);
const read = (path) => readFileSync(new URL(path, import.meta.url));
const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const { data } = JSON.parse(read('result.json'));
const { ir } = data;
const { createOperations } = await load('src/host/operations.js');
const { normalizePluginConfig } = await load('src/host/config.js');
const { readSampleImages } = await load('src/host/reader.js');
const { data: image } = readSampleImages(['reader-photo/input.png'])[0];
assert.equal(sha256(Buffer.from(image, 'base64')), ir.source.sha256);

// No DSH or LLM service, runner, or browser. Exercise the packaged Host operation layer.
const config = normalizePluginConfig({});
const { operate } = createOperations({ ctx: {}, active: new Set(), readConfig: () => config });
const validated = await operate({ action: 'validate', ir });
assert.equal(validated.ok, true, validated.error?.message);
const rendered = await operate({
  action: 'render',
  ir,
  options: { preset: 'default', backend: 'svg' },
});
assert.equal(rendered.ok, true, rendered.error?.message);
const { svg, report } = rendered.data;
assert.equal(`${svg}\n`, read('preview.svg').toString('utf8'));
assert.equal(report.topology_fingerprint, validated.data.topology_fingerprint);
assert.deepEqual(report.unresolved_crossings, ['X1', 'X2']);
assert.equal(report.read_status, 'provisional');

const netlist = await operate({ action: 'netlist', ir });
assert.equal(netlist.ok, false);
assert.match(netlist.error.message, /unresolved crossings: X1, X2/);
const strict = await operate({
  action: 'render',
  ir,
  options: { preset: 'gbt-strict', backend: 'svg' },
});
assert.equal(strict.error?.code, 'SYMBOL_UNVERIFIED');

console.log(
  JSON.stringify(
    {
      scope: 'packaged-host-operations-offline',
      photo_sha256: ir.source.sha256,
      svg_sha256: sha256(`${svg}\n`),
      topology_fingerprint: report.topology_fingerprint,
      candidate_terminals: report.components.length,
      unresolved_crossings: report.unresolved_crossings,
      netlist: 'refused',
      strict: strict.error.code,
      provider_requests: 0,
      browser_exercised: false,
    },
    null,
    2,
  ),
);
