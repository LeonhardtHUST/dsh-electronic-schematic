import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { compareTerminalReadback } from '../src/core/connectivity-readback.js';

const evidence = new URL('../docs/evidence/opamp-backends/', import.meta.url);
const path = (file) => fileURLToPath(new URL(file, evidence));
const script = path('readback-opamp.mjs');
const verify = (wiring, receipt, svg) =>
  spawnSync(
    process.execPath,
    [
      path('verify-opamp-readback.mjs'),
      path(`../../../tests/fixtures/opamp-${wiring}.ir.json`),
      path(receipt),
      path(svg),
    ],
    { encoding: 'utf8' },
  );

test('op-amp grouping verifier rejects contradictory observation summaries on unchanged SVG bytes', (t) => {
  const root = realpathSync(tmpdir());
  const scratch = mkdtempSync(join(root, 'dsh-opamp-observations-'));
  t.after(() => {
    assert.equal(realpathSync(scratch), scratch);
    assert.equal(dirname(scratch), root);
    assert.match(basename(scratch), /^dsh-opamp-observations-[A-Za-z0-9]+$/u);
    rmSync(scratch, { recursive: true });
  });
  const base = 'circuitikz-inverting-show';
  const archived = JSON.parse(readFileSync(path(`${base}.readback.json`), 'utf8'));
  const input = join(scratch, 'observations.json');
  for (const change of [
    (r) => {
      r.hidden_power = true;
    },
    (r) => {
      r.legend = r.legend.replace('GND', 'VOUT');
    },
    (r) => {
      r.opamp.terminals.OUT = r.opamp.terminals.IN_MINUS;
    },
    (r) => {
      delete r.opamp.terminals.V_MINUS;
    },
    (r) => {
      r.backend = 'svg';
    },
  ]) {
    const edited = structuredClone(archived);
    change(edited);
    assert.deepEqual(edited.groups, archived.groups);
    writeFileSync(input, JSON.stringify(edited));
    const checked = spawnSync(
      process.execPath,
      [
        path('verify-opamp-readback.mjs'),
        path('../../../tests/fixtures/opamp-inverting.ir.json'),
        input,
        path(`${base}.svg`),
      ],
      { encoding: 'utf8', timeout: 15000 },
    );
    assert.equal(checked.status, 1, checked.stderr);
    assert.equal(checked.stdout, '');
    assert.match(checked.stderr, /OPAMP_READBACK_INVALID/u);
  }
});

test('op-amp supply visibility leaves the historical report unchanged', () => {
  const result = spawnSync(process.execPath, [path('check-opamp-hidden.mjs')], {
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), JSON.parse(readFileSync(path('hidden-check.json'))));
});
const read = (base, ext) => readFileSync(new URL(`${base}.${ext}`, evidence), 'utf8');
const run = (backend, svg) =>
  spawnSync(process.execPath, [script, backend, '-'], {
    input: svg,
    encoding: 'utf8',
    timeout: 15000,
  });

test('fixed op-amp SVG input rejects invalid UTF-8 and over-256-KiB stdin', () => {
  const original = readFileSync(path('schemdraw-inverting-show.svg'));
  const atLimit = Buffer.concat([original, Buffer.alloc(256 * 1024 - original.length, 0x20)]);
  const exact = run('schemdraw', atLimit);
  assert.equal(exact.status, 0, exact.stderr);
  const evidence = JSON.parse(exact.stdout);
  assert.equal(evidence.opamp.terminals.OUT, 'VOUT');
  assert.equal(evidence.artifact_sha256, createHash('sha256').update(atLimit).digest('hex'));
  for (const [bytes, reason] of [
    [Buffer.concat([original, Buffer.from([0xff])]), /invalid UTF-8 in op-amp SVG/u],
    [Buffer.concat([atLimit, Buffer.from(' ')]), /op-amp SVG exceeds 262144 bytes/u],
  ]) {
    const result = run('schemdraw', bytes);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, reason);
    assert.equal(result.stdout, '');
  }
});

test('Schemdraw requires both centred strokes of the non-inverting input plus', () => {
  const svg = read('schemdraw-inverting-show', 'svg');
  const plusHorizontal =
    /<path\b[^>]*\bd="M 28\.642785792574934,22\.5 L 35\.843,22\.5"[^>]*>/u.exec(svg)?.[0];
  assert.ok(plusHorizontal);
  const horizontalOffCentre = plusHorizontal
    .replace('28.642785792574934', '29.642785792574934')
    .replace('35.843', '36.843');
  for (const replacement of ['', horizontalOffCentre, plusHorizontal + plusHorizontal]) {
    assert.notEqual(replacement, plusHorizontal);
    const result = run('schemdraw', svg.replace(plusHorizontal, replacement));
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /invalid op-amp polarity strokes/u);
    assert.equal(result.stdout, '');
  }
});

for (const backend of ['schemdraw', 'circuitikz']) {
  test(`${backend} op-amp archived receipts still reproduce`, () => {
    for (const wiring of ['inverting', 'noninverting']) {
      for (const display of ['show', 'hide']) {
        const base = `${backend}-${wiring}-${display}`;
        const result = spawnSync(
          process.execPath,
          [script, backend, fileURLToPath(new URL(`${base}.svg`, evidence))],
          { encoding: 'utf8' },
        );
        assert.equal(result.status, 0, result.stderr);
        assert.deepEqual(JSON.parse(result.stdout), JSON.parse(read(base, 'readback.json')));
        const checked = verify(wiring, `${base}.readback.json`, `${base}.svg`);
        if (display === 'show') {
          assert.equal(checked.status, 0, checked.stderr);
          assert.deepEqual(JSON.parse(checked.stdout), JSON.parse(read(base, 'verify.json')));
        } else {
          assert.equal(checked.status, 2, checked.stderr);
          assert.deepEqual(JSON.parse(checked.stdout).missingTerminals, [
            ['U1', 'V_MINUS'],
            ['U1', 'V_PLUS'],
          ]);
        }
      }
    }
  });

  test(`${backend} rejects pairing a show receipt with a hide SVG`, () => {
    const base = `${backend}-inverting`;
    const compared = verify('inverting', `${base}-show.readback.json`, `${base}-hide.svg`);
    assert.equal(compared.status, 1);
    assert.match(compared.stderr, /readback artifact digest mismatch/u);
    assert.equal(compared.stdout, '');
  });

  test(`${backend} only accepts the fixed visible-supply or annotated-hidden layout`, () => {
    const shown = read(`${backend}-inverting-show`, 'svg');
    const hidden = read(`${backend}-inverting-hide`, 'svg');
    const textTags = (svg) =>
      [...svg.matchAll(/<text\b[^>]*>[\s\S]*?<\/text>/gu)].map(([tag]) => tag);
    const textOf = (tag) => tag.replace(/<[^>]+>/gu, '').trim();
    const positive = textTags(shown).find((tag) => textOf(tag) === 'VCC');
    const negative = textTags(shown).find((tag) => textOf(tag) === 'VEE');
    const notice = textTags(hidden).find((tag) => /^Supply\s*pins\s*hidden/u.test(textOf(tag)));
    assert.ok(positive && negative && notice);
    for (const [changed, reason] of [
      [shown.replace(positive, ''), /expected both supply labels or neither/u],
      [shown.replace(positive, positive + positive), /duplicate V_PLUS supply label/u],
      [shown.replace(positive, '').replace(negative, ''), /supply visibility annotation mismatch/u],
      [hidden.replace(notice, ''), /supply visibility annotation mismatch/u],
      [hidden.replace(notice, notice + notice), /supply visibility annotation mismatch/u],
      [shown.replace(positive, positive + notice), /supply visibility annotation mismatch/u],
    ]) {
      const result = run(backend, changed);
      assert.equal(result.status, 1, result.stderr);
      assert.match(result.stderr, reason);
      assert.equal(result.stdout, '');
    }
  });

  test(`${backend} rejects transforms and locally displaced op-amp labels instead of using stale coordinates`, () => {
    const svg = read(`${backend}-inverting-show`, 'svg');
    const output = [...svg.matchAll(/<text\b[^>]*>[\s\S]*?<\/text>/gu)]
      .map(([tag]) => tag)
      .find((tag) => tag.replace(/<[^>]+>/gu, '').trim() === 'VOUT');
    assert.ok(output);
    const local =
      backend === 'circuitikz'
        ? output.replace(/\bx='[^']+'/u, "x='-1000'")
        : output.replace(/(<tspan\b[^>]*\bx=")[^"]+"/u, '$1-1000"');
    const transformed =
      backend === 'circuitikz'
        ? output.replace(/(transform='[^']+)'/u, "$1 scale(-1 1)'")
        : output.replace('<text ', '<text transform="matrix(1 0 0 1 100 0)" ');
    assert.notEqual(local, output);
    assert.notEqual(transformed, output);
    for (const [altered, reason] of [
      [svg.replace(output, transformed), /unsupported SVG transform/u],
      [
        svg.replace(output, `<g transform="scale(-1 1)">${output}</g>`),
        /unsupported SVG transform/u,
      ],
      [
        svg.replace(output, local),
        /expected exactly one opamp output label|expected 2 opamp input labels|unsupported positioned text run/u,
      ],
    ]) {
      const result = run(backend, altered);
      assert.equal(result.status, 1, result.stderr);
      assert.match(result.stderr, reason);
      assert.equal(result.stdout, '');
    }
  });

  test(`${backend} op-amp reads the positioned output label without assuming VOUT`, () => {
    const svg = read(`${backend}-inverting-show`, 'svg');
    const output = [...svg.matchAll(/<text\b[^>]*>[\s\S]*?<\/text>/gu)]
      .map(([tag]) => tag)
      .find((tag) => tag.replace(/<[^>]+>/gu, '').trim() === 'VOUT');
    assert.ok(output);
    const inputName = output.replace('OUT', 'IN');
    assert.notEqual(inputName, output);
    const renamed = run(backend, svg.replace(output, inputName));
    assert.equal(renamed.status, 0, renamed.stderr);
    const receipt = JSON.parse(renamed.stdout);
    assert.equal(receipt.opamp.terminals.OUT, 'VIN');
    const fixture = JSON.parse(
      readFileSync(path('../../../tests/fixtures/opamp-inverting.ir.json')),
    );
    assert.equal(compareTerminalReadback(fixture, receipt.groups).matches, false);

    for (const replacement of ['', output + inputName, output + output]) {
      const rejected = run(backend, svg.replace(output, replacement));
      assert.equal(rejected.status, 1, rejected.stderr);
      assert.equal(rejected.stdout, '');
      assert.match(rejected.stderr, /expected exactly one opamp output label/u);
    }
  });

  test(`${backend} op-amp readback follows node-zero legend, not net name`, () => {
    const base = `${backend}-inverting-show`;
    const svg = read(base, 'svg');
    const marker = [...svg.matchAll(/<text\b[^>]*>[^]*?<\/text>/gu)]
      .map(([text]) => text)
      .find((text) =>
        text
          .replace(/<[^>]+>/gu, '')
          .trim()
          .startsWith('Reference'),
      );
    assert.ok(marker);
    const newMarker = marker.replace('GND', 'VOUT');
    const moved = svg.replace(marker, newMarker);
    const ok = run(backend, moved);
    assert.equal(ok.status, 0, ok.stderr);
    const { groups, artifact_sha256 } = JSON.parse(ok.stdout);
    const withComment = run(backend, moved.replace(newMarker, `${newMarker}<!--${marker}-->`));
    assert.equal(withComment.status, 0, withComment.stderr);
    const commentedReceipt = JSON.parse(withComment.stdout);
    assert.deepEqual(commentedReceipt.groups, groups);
    assert.notEqual(commentedReceipt.artifact_sha256, artifact_sha256);
    assert.deepEqual(
      groups.filter(({ referenceGround }) => referenceGround).flatMap(({ terminals }) => terminals),
      [
        ['U1', 'OUT'],
        ['RF', '1'],
      ],
    );
    for (const [changed, reason] of [
      [svg.replace(marker, ''), /exactly one reference ground legend/],
      [svg.replace(marker, marker + marker), /exactly one reference ground legend/],
      [svg.replace(marker, `<!--${marker}-->`), /exactly one reference ground legend/],
      [
        svg.replace(marker, `<defs id="unused">${marker}</defs>`),
        /exactly one reference ground legend/,
      ],
      [svg.replace(marker, marker.replace('0):', '1):')), /invalid SPICE node 0 legend/],
      [svg.replace(marker, marker.replace('GND', 'MISSING')), /invalid SPICE node 0 legend/],
    ]) {
      const result = run(backend, changed);
      assert.equal(result.status, 1, result.stderr);
      assert.equal(result.stdout, '');
      assert.match(result.stderr, reason);
    }
  });
}
