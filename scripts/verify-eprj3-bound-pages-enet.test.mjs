import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { verifyBoundPagesEnet } from './verify-eprj3-bound-pages-enet.mjs';

// Synthetic examples modeled on lceda-connect 0.4.4's JLCEDA reader fields.
// These bytes are not emitted by, or evidence about, an EasyEDA client.
const component = (ref, a, b) => ({
  props: { Designator: ref },
  pinInfoMap: { 1: { net: a }, 2: { net: b } },
});
const fixture = () => ({
  version: '2.0.0',
  projectId: 'synthetic-only',
  components: {
    one: component('R1', 'NET_1', 'NET_4'),
    two: component('R2', 'NET_4', 'REF'),
    three: component('R3', 'NET_1', 'NET_2'),
    four: component('R4', 'NET_2', 'REF'),
  },
});

test('checks eight pins over the two pages without disclosing project identity', () => {
  const input = fixture();
  const before = structuredClone(input);
  const r = verifyBoundPagesEnet(input);
  assert.equal(r.names_and_topology_match, true);
  assert.equal(r.topology_matches, true);
  assert.equal(r.observed_terminals, 8);
  assert.ok(!JSON.stringify(r).includes(input.projectId));
  assert.deepEqual(input, before);
});

test('split shared signal and accidentally shorted local GND groups are distinct failures', () => {
  const input = fixture();
  input.components.three.pinInfoMap[1].net = 'PRIVATE_TEST_PORT';
  input.components.three.pinInfoMap[2].net = 'NET_4';
  input.components.four.pinInfoMap[1].net = 'NET_4';
  const r = verifyBoundPagesEnet(input);
  assert.equal(r.topology_matches, false);
  assert.deepEqual(r.split_groups, ['NET_1']);
  assert.deepEqual(r.merged_groups, [['NET_2', 'NET_4']]);
  assert.deepEqual(r.renamed_or_reassigned, ['R3.1', 'R3.2', 'R4.1']);
  assert.ok(!JSON.stringify(r).includes('PRIVATE_TEST_PORT'));
});

test('preserved connectivity with uniformly renamed networks is not a named match', () => {
  const input = fixture();
  for (const part of Object.values(input.components)) {
    for (const pin of Object.values(part.pinInfoMap)) pin.net = `renamed_${pin.net}`;
  }
  const r = verifyBoundPagesEnet(input);
  assert.equal(r.topology_matches, true);
  assert.equal(r.names_and_topology_match, false);
  assert.equal(r.renamed_or_reassigned.length, 8);
});

test('missing page, floating pin, unexpected terminal or part do not pass', () => {
  const input = fixture();
  delete input.components.three;
  delete input.components.four;
  input.components.one.pinInfoMap[2].net = '';
  input.components.two.pinInfoMap[7] = { net: 'REF' };
  input.components.other = { props: { Designator: 'C1' }, pinInfoMap: { 1: { net: 'REF' } } };
  const r = verifyBoundPagesEnet(input);
  assert.equal(r.topology_matches, false);
  assert.deepEqual(r.missing, ['R3.1', 'R3.2', 'R4.1', 'R4.2']);
  assert.deepEqual(r.unconnected, ['R1.2']);
  // R2's unexpected seventh pin plus the unexpected C1 part both count.
  assert.equal(r.extra_terminal_count, 2);
  assert.equal(r.extra_designator_count, 1);
});

test('invalid ENET versions, duplicate references, and unknown pin map shapes are rejected', () => {
  for (const mutate of [
    (d) => {
      d.version = 2;
    },
    (d) => {
      d.components = [];
    },
    (d) => {
      d.components.four.props.Designator = 'R2';
    },
    (d) => {
      d.components.four.pinInfoMap = [];
    },
    (d) => {
      d.components.four.pinInfoMap[1].net = false;
    },
  ]) {
    const input = fixture();
    mutate(input);
    assert.throws(() => verifyBoundPagesEnet(input), /BOUND_PAGES_ENET_UNSUPPORTED/);
  }
});

test('CLI binds raw bytes and returns distinct exit codes for mismatch and unreadable input', (t) => {
  const cli = fileURLToPath(new URL('./verify-eprj3-bound-pages-enet.mjs', import.meta.url));
  const root = realpathSync(tmpdir());
  const dir = mkdtempSync(join(root, 'schematic-enet-test-'));
  t.after(() => {
    const target = realpathSync(dir);
    assert.equal(target, dir);
    assert.equal(dirname(target), root);
    assert.match(basename(target), /^schematic-enet-test-[a-zA-Z0-9]+$/);
    rmSync(target, { recursive: true });
  });
  const input = fixture();
  const good = join(dir, 'synthetic.enet');
  writeFileSync(good, JSON.stringify(input));
  const bad = join(dir, 'synthetic-split.enet');
  input.components.three.pinInfoMap[1].net = 'NET_OTHER';
  writeFileSync(bad, JSON.stringify(input));
  const malformed = join(dir, 'private-invalid.enet');
  writeFileSync(
    malformed,
    JSON.stringify(input).replace('"net":"NET_1"', '"net":"NET_1","net":"DUPLICATE"'),
  );
  const run = (file, ...args) =>
    spawnSync(process.execPath, [cli, file, ...args], { encoding: 'utf8', timeout: 60_000 });
  const matched = run(good);
  assert.equal(matched.status, 0, matched.stderr);
  assert.match(JSON.parse(matched.stdout).artifact_sha256, /^[0-9a-f]{64}$/u);

  const encoded = '\uFEFF' + JSON.stringify(fixture());
  const expectedDigest = createHash('sha256').update(encoded, 'utf8').digest('hex');
  writeFileSync(good, encoded);
  const pinned = run(good, '--expected-sha256', expectedDigest);
  assert.equal(pinned.status, 0, pinned.stderr);
  assert.equal(JSON.parse(pinned.stdout).artifact_sha256, expectedDigest);
  assert.equal(JSON.parse(pinned.stdout).artifact_sha256_matches, true);
  assert.equal(JSON.parse(pinned.stdout).names_and_topology_match, true);

  for (const variant of [encoded + '\n', Buffer.from([0xff])]) {
    writeFileSync(good, variant);
    const notSameBytes = run(good, '--expected-sha256', expectedDigest);
    assert.equal(notSameBytes.status, 2, notSameBytes.stderr);
    assert.deepEqual(JSON.parse(notSameBytes.stdout), {
      scope: 'native-enet-bytes-only',
      artifact_sha256: createHash('sha256').update(variant).digest('hex'),
      artifact_sha256_matches: false,
      reason: 'artifact-digest-mismatch',
    });
  }
  writeFileSync(good, encoded + '\n');
  assert.equal(
    run(good).status,
    0,
    'content-only verification can still accept trailing whitespace',
  );
  writeFileSync(good, '\uFEFF' + encoded);
  const doubleBom = run(good);
  assert.equal(doubleBom.status, 1, doubleBom.stderr);
  assert.equal(doubleBom.stdout, '');
  const invalidPin = run(good, '--expected-sha256', `${expectedDigest}\n`);
  assert.equal(invalidPin.status, 1, invalidPin.stderr);
  assert.equal(invalidPin.stdout, '');

  const mismatch = run(bad);
  assert.equal(mismatch.status, 2, mismatch.stderr);
  assert.deepEqual(JSON.parse(mismatch.stdout).split_groups, ['NET_1']);
  const rejected = run(malformed);
  assert.equal(rejected.status, 1);
  assert.equal(rejected.stdout, '');
  assert.equal(rejected.stderr, 'BOUND_PAGES_ENET_UNSUPPORTED\n');

  const hidden = fixture();
  hidden.components.extra = component('#PWR01', 'SECRET_UNKNOWN_LABEL', 'NET_1');
  const hiddenPath = join(dir, 'unidentified-device.enet');
  writeFileSync(hiddenPath, JSON.stringify(hidden));
  const unsupported = run(hiddenPath);
  assert.equal(unsupported.status, 1);
  assert.equal(unsupported.stdout, '');
  assert.equal(unsupported.stderr, 'BOUND_PAGES_ENET_UNSUPPORTED\n');
});

test('the archived rebuilt fixture ENET still matches the fixed eight terminals', () => {
  const file = fileURLToPath(
    new URL(
      '../docs/evidence/eda-client-two-page-rebuild-2026-12-06/dsh-flat-passive-fixture.enet',
      import.meta.url,
    ),
  );
  const bytes = readFileSync(file);
  assert.equal(bytes.length, 7678);
  assert.equal(
    createHash('sha256').update(bytes).digest('hex'),
    '07417d39a5547bc720897f5fbaa3bd8bcdf54268683646438d7b6d8cfe1f62e5',
  );
  const result = verifyBoundPagesEnet(JSON.parse(bytes.toString('utf8')));
  assert.equal(result.names_and_topology_match, true);
  assert.equal(result.topology_matches, true);
  assert.equal(result.observed_terminals, 8);
  assert.deepEqual(result.missing, []);
  assert.deepEqual(result.renamed_or_reassigned, []);
});

test('fixture annotation shapes are counted, not treated as device terminals', () => {
  const input = fixture();
  input.components.port = { props: {}, pinInfoMap: { 1: { net: 'NET_1' } } };
  input.components.power = { props: { Designator: '#PWR01' }, pinInfoMap: { 1: { net: 'NET_4' } } };
  input.components.flag = { props: { Designator: 'REF' }, pinInfoMap: {} };
  const r = verifyBoundPagesEnet(input);
  assert.equal(r.names_and_topology_match, true);
  assert.equal(r.ignored_components, 3, 'port, #PWR symbol, and the pinless REF flag');
  assert.equal(r.ignored_terminals, 2);
  assert.equal(r.extra_designator_count, 0, 'pinless flags are not device designators');
  assert.equal(r.pinless_devices, 0);
});

test('an unnamed or hash-prefixed multi-pin record cannot masquerade as an annotation', () => {
  for (const ref of [undefined, null, '', '#PWR01']) {
    for (const nets of [
      ['NET_1', 'NET_4'],
      ['REF', 'REF'],
      ['', 'NET_1'],
    ]) {
      const input = fixture();
      input.components.unknown = component(ref, ...nets);
      if (ref === undefined) delete input.components.unknown.props.Designator;
      assert.throws(() => verifyBoundPagesEnet(input), /BOUND_PAGES_ENET_UNSUPPORTED/);
    }
  }
});

test('an extra pinless named part or a pinless expected resistor cannot pass', () => {
  const input = fixture();
  input.components.extra = { props: { Designator: 'R5' }, pinInfoMap: {} };
  let result = verifyBoundPagesEnet(input);
  assert.equal(result.names_and_topology_match, false);
  assert.equal(result.extra_designator_count, 1);
  assert.equal(result.pinless_devices, 1);
  assert.equal(result.ignored_components, 0);
  input.components.two.pinInfoMap = {};
  result = verifyBoundPagesEnet(input);
  assert.deepEqual(result.missing, ['R2.1', 'R2.2']);
  assert.equal(result.pinless_devices, 2);
});

test('rejects pinless duplicate device identities in either order', () => {
  const input = fixture();
  const duplicate = { props: { Designator: 'R1' }, pinInfoMap: {} };
  for (const components of [
    { duplicate, ...input.components },
    { ...input.components, duplicate },
  ])
    assert.throws(
      () => verifyBoundPagesEnet({ ...input, components }),
      /BOUND_PAGES_ENET_UNSUPPORTED/,
    );
});

test('records with malformed pins cannot be hidden by an annotation identity', () => {
  for (const ref of [undefined, '#PWR01']) {
    const input = fixture();
    input.components.bad = {
      props: ref === undefined ? {} : { Designator: ref },
      pinInfoMap: { 1: { net: false } },
    };
    assert.throws(() => verifyBoundPagesEnet(input), /BOUND_PAGES_ENET_UNSUPPORTED/);
  }
});
