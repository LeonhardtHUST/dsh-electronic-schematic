import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  makePageFixture,
  verifyBoundaryCases,
  verifyPageFixture,
} from './benchmark-page-connectivity.mjs';

import { summarize } from './benchmark-topology.mjs';

const input = fileURLToPath(
  new URL('../docs/evidence/page-connectivity/wrapper.json', import.meta.url),
);
const expected = JSON.parse(
  readFileSync(
    new URL('../docs/evidence/page-connectivity/groups.expected.json', import.meta.url),
    'utf8',
  ),
);
const script = fileURLToPath(new URL('./page-connectivity.mjs', import.meta.url));
const run = (...args) =>
  spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', timeout: 15_000 });

function invalid(result, expectedCode = 'PAGE_CONNECTIVITY_INVALID') {
  assert.ifError(result.error);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr, `${expectedCode}\n`);
}

test('offline CLI projects ten terminals in the fixed three-instance circuit', () => {
  const before = readFileSync(input);
  const result = run(input);
  assert.ifError(result.error);
  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  assert.deepEqual(JSON.parse(result.stdout), expected);
  assert.deepEqual(readFileSync(input), before);
});

test('offline CLI accepts 16 instances at the local net cap and preserves every terminal class', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'page-connectivity-benchmark-test-'));
  const file = join(dir, 'fixture.json');
  t.after(() => {
    unlinkSync(file);
    rmdirSync(dir);
  });
  const fixture = makePageFixture(16, 127);
  const before = JSON.stringify(fixture);
  writeFileSync(file, before);
  const result = run(file);
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  verifyPageFixture(JSON.parse(result.stdout), 16, 127);
  assert.equal(readFileSync(file, 'utf8'), before);
  verifyBoundaryCases(fixture);
});

test('CLI benchmark archive replays fixtures and reports nearest-rank statistics', (t) => {
  const archive = JSON.parse(
    readFileSync(
      new URL(
        '../docs/evidence/page-connectivity/cli-benchmark.measurements.json',
        import.meta.url,
      ),
      'utf8',
    ),
  );
  assert.equal(archive.schema_version, 'page-connectivity-cli-benchmark/1.0');
  assert.equal(archive.process_strategy, 'fresh-node-per-sample-no-cache-flush');
  assert.equal(archive.sample_count, 11);
  assert.equal(archive.warmup_count, 0);
  assert.deepEqual(
    archive.fixtures.map(({ instances, terminals, groups }) => [instances, terminals, groups]),
    [
      [2, 32, 16],
      [8, 512, 250],
      [16, 4064, 2018],
    ],
  );
  const temp = realpathSync(tmpdir());
  const dir = mkdtempSync(join(temp, 'page-connectivity-replay-'));
  const file = join(dir, 'fixture.json');
  t.after(() => {
    assert.equal(realpathSync(dir), dir);
    assert.equal(dirname(dir), temp);
    assert.match(basename(dir), /^page-connectivity-replay-[A-Za-z0-9]+$/u);
    assert.equal(realpathSync(file), file);
    unlinkSync(file);
    rmdirSync(dir);
  });
  const hash = (data) => createHash('sha256').update(data).digest('hex');
  for (const [index, { instances, components, raw_ms, ...row }] of archive.fixtures.entries()) {
    assert.equal(raw_ms.length, archive.sample_count);
    const { p50_ms, p95_ms } = summarize(raw_ms);
    assert.equal(p50_ms, row.p50_ms);
    assert.equal(p95_ms, row.p95_ms);
    const report = makePageFixture(instances, [8, 32, 127][index]);
    const source = JSON.stringify(report);
    assert.equal(Buffer.byteLength(source), row.input_bytes);
    assert.equal(hash(source), row.input_sha256);
    writeFileSync(file, source);
    const result = run(file);
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, '');
    verifyPageFixture(JSON.parse(result.stdout), instances, components / instances);
    assert.equal(Buffer.byteLength(result.stdout), row.stdout_bytes);
    assert.equal(hash(result.stdout), row.stdout_sha256);
  }
});

test('CLI enforces aggregate terminal and observation limits without returning partial groups', (t) => {
  const temp = realpathSync(tmpdir());
  const dir = mkdtempSync(join(temp, 'page-connectivity-limits-'));
  const file = join(dir, 'fixture.json');
  t.after(() => {
    assert.equal(realpathSync(dir), dir);
    assert.equal(dirname(dir), temp);
    assert.match(basename(dir), /^page-connectivity-limits-[A-Za-z0-9]+$/u);
    assert.equal(realpathSync(file), file);
    unlinkSync(file);
    rmdirSync(dir);
  });

  const fixture = makePageFixture(16, 127);
  for (const { ir } of fixture.instances) {
    ir.components.push({ id: 'R128', type: 'passive.resistor', terminals: { 1: 'GND', 2: 'REF' } });
    for (let i = 0; i < 127; i++) ir.observations.wires.push({ id: `unlabelled${i}` });
    ir.observations.crossings.push({
      id: 'bridge',
      wire_a: 'input0',
      wire_b: 'input1',
      geometry: 'X',
      bridge: 'present',
      resolution: 'disconnected',
    });
  }
  const attempt = () => {
    const serialized = JSON.stringify(fixture);
    assert.ok(Buffer.byteLength(serialized) < 2 * 1024 * 1024);
    writeFileSync(file, serialized);
    const result = run(file);
    assert.equal(readFileSync(file, 'utf8'), serialized);
    return result;
  };
  assert.equal(
    fixture.instances.reduce(
      (sum, { ir }) =>
        sum + ir.components.reduce((n, { terminals }) => n + Object.keys(terminals).length, 0),
      0,
    ),
    4096,
  );
  assert.equal(
    fixture.instances.reduce((sum, { ir: { observations } }) => sum + observations.wires.length, 0),
    4080,
  );
  assert.equal(
    fixture.instances.reduce(
      (sum, { ir: { observations } }) => sum + observations.crossings.length,
      0,
    ),
    16,
  );
  const exact = attempt();
  assert.ifError(exact.error);
  assert.equal(exact.status, 0, exact.stderr);
  assert.equal(exact.stderr, '');
  const output = JSON.parse(exact.stdout);
  const extra = [];
  for (const group of output.groups) {
    group.terminals = group.terminals.filter((tuple) => {
      const [path, reference, pin] = tuple;
      if (reference !== 'R128') return true;
      // The added resistor is on that page's existing GND and the common REF.
      assert.ok(pin === '1' || pin === '2');
      assert.equal(group.referenceGround, pin === '2');
      assert.ok(
        group.terminals.some(
          ([otherPath, ref, p]) =>
            JSON.stringify(otherPath) === JSON.stringify(path) && ref === 'R1' && p === pin,
        ),
      );
      extra.push(JSON.stringify(tuple));
      return false;
    });
  }
  assert.equal(extra.length, 32);
  assert.equal(new Set(extra).size, 32);
  verifyPageFixture(output, 16, 127);

  const { ir } = fixture.instances.at(-1);
  // A third numbered terminal on the synthetic instance tests exactly +1,
  // not simulator/physical support for a three-terminal device.
  ir.components.at(-1).terminals['3'] = 'REF';
  invalid(attempt());
  delete ir.components.at(-1).terminals['3'];
  ir.observations.wires.push({ id: 'one-more-wire' });
  invalid(attempt());
  ir.observations.wires.pop();
  ir.observations.crossings.push({
    ...ir.observations.crossings[0],
    id: 'one-more-crossing',
    xy: [10, 15],
  });
  invalid(attempt());
});

test('wrapper CLI rejects duplicate decoded JSON keys and excessive nesting without echo', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'page-connectivity-test-'));
  const file = join(dir, 'private-name.json');
  const original = readFileSync(input, 'utf8');
  writeFileSync(file, original);
  t.after(() => {
    unlinkSync(file);
    rmdirSync(dir);
  });
  // Punctuation within quoted metadata is not mistaken for structural tokens.
  const quoted = JSON.parse(original);
  quoted.instances[0].ir.source.reference = '{ "duplicate-looking": ["]", ":"] }';
  writeFileSync(file, JSON.stringify(quoted));
  const ok = run(file);
  assert.ifError(ok.error);
  assert.equal(ok.status, 0);
  assert.deepEqual(JSON.parse(ok.stdout), expected);
  writeFileSync(
    file,
    original.replace(
      '"read_status": "born-digital",',
      '"read_stat\\u0075s": "private-status", "read_status": "born-digital",',
    ),
  );
  invalid(run(file));
  writeFileSync(
    file,
    original.replace(
      '"kind": "generated"',
      `"kind":"generated","nested":${'['.repeat(60)}0${']'.repeat(60)}`,
    ),
  );
  invalid(run(file));
  writeFileSync(
    file,
    original.replace('"read_status": "born-digital"', '"read_status": "provisional"'),
  );
  invalid(run(file), 'PAGE_CONNECTIVITY_UNRESOLVED');
  invalid(run(file, 'private-extra-arg'));
});
