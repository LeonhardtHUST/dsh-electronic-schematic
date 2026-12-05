import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { renderSchematic } from '../src/render/index.js';
import { main } from './mixed-gates-evidence.mjs';
import { evidenceFor } from './readback-gate-svg.mjs';

const digest = (data) => createHash('sha256').update(data).digest('hex');
const CASE = 'circuitikz-default';
// Independently transcribed expected partition. These unit-test observations are synthetic.
const groups = () => [
  { terminals: [['U1', 'A']], referenceGround: false },
  { terminals: [['U1', 'B']], referenceGround: false },
  { terminals: [['U2', 'B']], referenceGround: false },
  {
    terminals: [
      ['U1', 'Y'],
      ['U2', 'A'],
    ],
    referenceGround: false,
  },
  {
    terminals: [
      ['U2', 'Y'],
      ['R1', '1'],
    ],
    referenceGround: false,
  },
  { terminals: [['R1', '2']], referenceGround: true },
];

function evidenceFixture(t, name = CASE) {
  const root = realpathSync(tmpdir());
  const path = mkdtempSync(join(root, 'schematic-mixed-evidence-'));
  t.after(() => {
    const target = realpathSync(path);
    assert.equal(target, path);
    assert.equal(dirname(target), root);
    assert.match(basename(target), /^schematic-mixed-evidence-[A-Za-z0-9]+$/u);
    rmSync(target, { recursive: true });
  });
  const source = join(path, 'source');
  const artifact = join(path, 'artifact');
  const observations = join(path, 'observations');
  const sourceBytes = main(['source', name]);
  const synthetic =
    '<svg xmlns="http://www.w3.org/2000/svg"><text>synthetic bytes; not backend output</text></svg>';
  const backend = main(['manifest']).candidates.find((c) => c.name === name).backend;
  const evidence = {
    schema_version: 'schematic-readback/1.0',
    backend,
    source_sha256: digest(sourceBytes),
    artifact_sha256: digest(synthetic),
    groups: groups(),
  };
  writeFileSync(source, sourceBytes);
  writeFileSync(artifact, synthetic);
  const observe = () => writeFileSync(observations, JSON.stringify(evidence));
  observe();
  return {
    evidence,
    source,
    artifact,
    observations,
    observe,
    check: () => main(['check', name, source, artifact, observations]),
  };
}

test('dry manifest binds three exact non-executed candidate sources and one topology', () => {
  const manifest = main(['manifest']);
  assert.equal(manifest.source_execution, 'not-executed');
  assert.equal(manifest.strict_compliance, false);
  assert.deepEqual(
    manifest.candidates.map((row) => row.name),
    [CASE, 'schemdraw-default', 'circuitikz-rectangular'],
  );
  for (const row of manifest.candidates) {
    const source = main(['source', row.name]);
    assert.equal(Buffer.byteLength(source), row.source_bytes);
    assert.equal(digest(source), row.source_sha256);
    assert.doesNotMatch(source, /<svg/u);
  }
  assert.throws(() => main(['source', 'schemdraw-rectangular']), { code: 'UNKNOWN_CASE' });
  assert.throws(() => main(['manifest', 'extra']), { code: 'USAGE' });
});

for (const name of [CASE, 'schemdraw-default', 'circuitikz-rectangular']) {
  test(`binds synthetic supplied groups to exact source and artifact bytes: ${name}`, (t) => {
    const f = evidenceFixture(t, name);
    const output = f.check();
    assert.equal(output.matches, true);
    assert.equal(output.scope, 'frozen-source-and-supplied-groups-only');
    assert.equal(output.candidate, name);
    assert.equal(output.artifact_sha256, f.evidence.artifact_sha256);
  });
}

const archivedSvg = (name) =>
  fileURLToPath(
    new URL(`../docs/evidence/mixed-gates-source/${name}/diagram.svg`, import.meta.url),
  );

test('the fixed fixture matches all eight normalized labels in each backend archive', () => {
  for (const name of [CASE, 'schemdraw-default', 'circuitikz-rectangular']) {
    const file = archivedSvg(name);
    assert.deepEqual(main(['labels', file]), {
      schema_version: 'mixed-gates-label-check/1.0',
      scope: 'fixed-fixture-normalized-terminal-labels-only',
      artifact_sha256: digest(readFileSync(file)),
      expected_terminals: 8,
      observed_terminals: 8,
      mismatched_terminals: [],
      reference_label_matches: true,
      matches: true,
    });
  }
});

test('a partition match does not excuse consistently renamed terminal and node-zero labels', (t) => {
  const f = evidenceFixture(t, 'schemdraw-default');
  const svg = readFileSync(archivedSvg('schemdraw-default'), 'utf8');
  const renamed = svg.replaceAll('GATE_OUT', 'ALIAS').replaceAll('REF', 'RETURN');
  assert.notEqual(svg, renamed);
  writeFileSync(f.artifact, renamed);
  Object.assign(
    f.evidence,
    evidenceFor({
      svg: renamed,
      source: readFileSync(f.source, 'utf8'),
      backend: 'schemdraw',
    }),
  );
  f.observe();
  assert.equal(f.check().matches, true, 'group-only verification is deliberately name-invariant');
  const check = main(['labels', f.artifact]);
  assert.deepEqual(check.mismatched_terminals, [
    ['R1', '2'],
    ['U1', 'Y'],
    ['U2', 'A'],
  ]);
  assert.equal(check.reference_label_matches, false);
  assert.equal(check.matches, false);
  writeFileSync(f.artifact, '<svg/>');
  assert.throws(() => main(['labels', f.artifact]), { code: 'READBACK_INCOMPLETE' });
});

test('all three mechanical archives show the fixture AND and OR captions', () => {
  for (const name of [CASE, 'schemdraw-default', 'circuitikz-rectangular']) {
    const file = archivedSvg(name);
    assert.deepEqual(main(['operations', file]), {
      schema_version: 'mixed-gates-operation-caption-check/1.0',
      scope: 'fixed-fixture-operation-captions-only',
      fixture_sha256: main(['manifest']).fixture_sha256,
      artifact_sha256: digest(readFileSync(file)),
      gate_captions: [
        { component_id: 'U1', expected: 'AND', observed: 'AND' },
        { component_id: 'U2', expected: 'OR', observed: 'OR' },
      ],
      matches: true,
    });
  }
});

test('same groups and exact net names do not excuse swapped distinctive gate operations', (t) => {
  const f = evidenceFixture(t, 'schemdraw-default');
  const svg = readFileSync(archivedSvg('schemdraw-default'), 'utf8');
  const changed = svg.replace('>U1 AND<', '>U1 OR<').replace('>U2 OR<', '>U2 AND<');
  assert.notEqual(changed, svg);
  writeFileSync(f.artifact, changed);
  Object.assign(
    f.evidence,
    evidenceFor({ svg: changed, source: readFileSync(f.source, 'utf8'), backend: 'schemdraw' }),
  );
  f.observe();
  assert.equal(f.check().matches, true);
  assert.equal(main(['labels', f.artifact]).matches, true);
  const check = main(['operations', f.artifact]);
  assert.deepEqual(check.gate_captions, [
    { component_id: 'U1', expected: 'AND', observed: 'OR' },
    { component_id: 'U2', expected: 'OR', observed: 'AND' },
  ]);
  assert.equal(check.matches, false);
  assert.equal(check.artifact_sha256, digest(changed));
  for (const malformed of [
    svg.replace('>U2 OR<', '>U1 OR<'),
    svg.replace('>U1 AND<', '>U1 XOR<'),
  ]) {
    assert.notEqual(malformed, svg);
    writeFileSync(f.artifact, malformed);
    assert.throws(() => main(['operations', f.artifact]), { code: 'READBACK_INCOMPLETE' });
  }
});

test('validly formatted observations do not excuse a split, short or absent reference mark', (t) => {
  const f = evidenceFixture(t);
  f.evidence.groups[3].terminals.pop();
  f.evidence.groups[1].terminals.push(['U2', 'A']);
  f.evidence.groups[5].referenceGround = false;
  f.observe();
  assert.equal(f.check().matches, false);
});

test('another style or backend source cannot be substituted by recomputing hashes', (t) => {
  const f = evidenceFixture(t);
  const changed = main(['source', 'circuitikz-rectangular']);
  writeFileSync(f.source, changed);
  f.evidence.source_sha256 = digest(changed);
  f.observe();
  assert.throws(f.check, { code: 'SOURCE_DRIFT' });
});

test('replaced artifacts and matching-but-internal previews are refused', (t) => {
  const f = evidenceFixture(t);
  writeFileSync(f.artifact, '<svg/>');
  assert.throws(f.check, { code: 'READBACK_EVIDENCE_MISMATCH' });
  const ir = JSON.parse(
    readFileSync(new URL('../tests/fixtures/mixed-gates.ir.json', import.meta.url), 'utf8'),
  );
  const preview = renderSchematic(ir, { backend: 'circuitikz' }).svg;
  writeFileSync(f.artifact, preview);
  f.evidence.artifact_sha256 = digest(preview);
  f.observe();
  assert.throws(f.check, { code: 'BUILTIN_PREVIEW' });
});

test('duplicate observation keys and wrong backend do not pass', (t) => {
  const f = evidenceFixture(t);
  f.evidence.backend = 'schemdraw';
  f.observe();
  assert.throws(f.check, { code: 'READBACK_EVIDENCE_MISMATCH' });
  writeFileSync(
    f.observations,
    JSON.stringify(f.evidence).replace('{', '{"backend":"circuitikz",'),
  );
  assert.throws(f.check);
});
