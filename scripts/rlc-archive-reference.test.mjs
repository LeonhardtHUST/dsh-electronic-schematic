import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const dir = new URL('../docs/evidence/rlc-backends/', import.meta.url);
const verifier = fileURLToPath(new URL('./verify-rlc-readback.mjs', import.meta.url));
const receiptVerifier = fileURLToPath(new URL('./verify-render-receipt.mjs', import.meta.url));
const path = (name) => fileURLToPath(new URL(name, dir));
const run = (script, ...args) =>
  spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', timeout: 15000 });
function scratchFor(t, prefix) {
  const root = realpathSync(tmpdir());
  const scratch = mkdtempSync(join(root, prefix));
  t.after(() => {
    assert.equal(realpathSync(scratch), scratch);
    assert.equal(dirname(scratch), root);
    assert.ok(basename(scratch).startsWith(prefix));
    rmSync(scratch, { recursive: true });
  });
  return scratch;
}
const output = (result) => {
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
};

for (const [backend, suffix] of [
  ['circuitikz', 'tex'],
  ['schemdraw', 'py'],
]) {
  const reader = path(`readback-${backend}.mjs`);
  const maker = path(`make-${backend}-evidence.mjs`);
  const historicalSvg = path(`${backend}.diagram.svg`);
  const historicalReadback = path(`${backend}.readback.json`);
  const source = path(`${backend}.diagram.${suffix}`);

  test(`${backend} RLC archive reproduces its receipt and reference grouping`, () => {
    const receipt = output(
      run(receiptVerifier, path(`${backend}.receipt.json`), source, historicalSvg),
    );
    assert.deepEqual(
      receipt,
      JSON.parse(readFileSync(path(`${backend}.receipt-check.json`), 'utf8')),
    );
    const readback = output(run(reader, historicalSvg));
    assert.deepEqual(readback, JSON.parse(readFileSync(historicalReadback, 'utf8')));
    const evidence = output(run(maker, historicalReadback, source, historicalSvg));
    assert.deepEqual(evidence, JSON.parse(readFileSync(path(`${backend}.evidence.json`), 'utf8')));
    assert.equal(
      output(run(verifier, backend, source, historicalSvg, path(`${backend}.evidence.json`)))
        .matches,
      true,
    );
  });

  test(`${backend} RLC readback requires bounded valid UTF-8 and hashes admitted bytes`, (t) => {
    const input = join(scratchFor(t, 'dsh-rlc-svg-bytes-'), 'input.svg');
    const raw = readFileSync(historicalSvg);
    const limit = 256 * 1024;
    assert.ok(raw.length < limit);
    const exact = Buffer.concat([raw, Buffer.alloc(limit - raw.length, 0x20)]);
    writeFileSync(input, exact);
    const { artifact_sha256, ...observed } = output(run(reader, input));
    const { artifact_sha256: originalDigest, ...original } = JSON.parse(
      readFileSync(historicalReadback, 'utf8'),
    );
    assert.notEqual(artifact_sha256, originalDigest);
    assert.equal(artifact_sha256, createHash('sha256').update(exact).digest('hex'));
    assert.deepEqual(observed, original);
    for (const [bytes, reason] of [
      [Buffer.concat([raw, Buffer.from([0xff])]), /invalid UTF-8 in RLC SVG/u],
      [Buffer.concat([exact, Buffer.from(' ')]), /regular file within 262144 bytes/u],
    ]) {
      writeFileSync(input, bytes);
      const refused = run(reader, input);
      assert.equal(refused.status, 1, refused.stderr);
      assert.equal(refused.stdout, '');
      assert.match(refused.stderr, reason);
    }
  });

  test(`${backend} RLC readback refuses explicitly hidden or clipped text`, (t) => {
    const file = join(scratchFor(t, 'dsh-rlc-paint-'), 'input.svg');
    const original = readFileSync(historicalSvg, 'utf8');
    const label = [...original.matchAll(/<text\b[^>]*>[\s\S]*?<\/text>/gu)]
      .map(([tag]) => tag)
      .find((tag) => tag.replace(/<[^>]+>/gu, '').trim() === 'VIN');
    assert.ok(label);
    for (const attrs of [
      'display="none"',
      "visibility='hidden'",
      'style="opacity:0"',
      'style="font-size:0"',
      'clip-path="url(#empty)"',
    ]) {
      writeFileSync(file, original.replace(label, `<g ${attrs}>${label}</g>`));
      const result = run(reader, file);
      assert.equal(result.status, 1, result.stderr || result.stdout);
      assert.equal(result.stdout, '');
      assert.match(result.stderr, /unsupported explicit SVG presentation in RLC archive/u);
    }
    writeFileSync(
      file,
      original.replace('</svg>', `<defs><g visibility="hidden">${label}</g></defs></svg>`),
    );
    const { artifact_sha256: _digest, ...actual } = output(run(reader, file));
    const { artifact_sha256: _originalDigest, ...expected } = JSON.parse(
      readFileSync(historicalReadback, 'utf8'),
    );
    assert.deepEqual(actual, expected);
  });

  test(`${backend} rejects an unreviewed stylesheet even inside definitions`, (t) => {
    const file = join(scratchFor(t, 'dsh-rlc-stylesheet-'), 'input.svg');
    const original = readFileSync(historicalSvg, 'utf8');
    const added = '<style type="text/css"><![CDATA[text {display:none}]]></style>';
    const browserCss = [
      original.replace('</svg>', `${added}</svg>`),
      original.replace('</svg>', `<defs>${added}</defs></svg>`),
    ];
    if (backend === 'circuitikz')
      browserCss.push(
        original.replace(']]>\n</style>', 'text.f2 {display:none}]]>\n</style>'),
        original.replace(/<style\b[^>]*>[\s\S]*?<\/style>/u, ''),
        original.replace(/<style\b[^>]*>[\s\S]*?<\/style>/u, '<defs>$&</defs>'),
      );
    for (const svg of browserCss) {
      assert.notEqual(svg, original);
      writeFileSync(file, svg);
      const result = run(reader, file);
      assert.equal(result.status, 1, result.stderr || result.stdout);
      assert.equal(result.stdout, '');
      assert.match(result.stderr, /unreviewed SVG stylesheet in fixed RLC archive/u);
    }
    // Literal tags in comments are not CSS and must not affect historical observations.
    writeFileSync(file, original.replace('</svg>', `<!--${added}--></svg>`));
    const { artifact_sha256, ...actual } = output(run(reader, file));
    const { artifact_sha256: historicalDigest, ...expected } = JSON.parse(
      readFileSync(historicalReadback, 'utf8'),
    );
    assert.notEqual(artifact_sha256, historicalDigest);
    assert.deepEqual(actual, expected);
  });

  test(`${backend} RLC legend requires a drawing child of the single nonempty SVG viewport`, (t) => {
    const file = join(scratchFor(t, 'dsh-rlc-viewport-'), 'input.svg');
    const original = readFileSync(historicalSvg, 'utf8');
    const legend = [...original.matchAll(/<text\b[^>]*>[\s\S]*?<\/text>/gu)]
      .map(([tag]) => tag)
      .find((tag) =>
        tag
          .replace(/<[^>]+>/gu, '')
          .trim()
          .startsWith('Reference'),
      );
    assert.ok(legend);
    for (const [variant, reason] of [
      [
        original.replace(legend, `<svg x="0" y="0" width="1" height="1">${legend}</svg>`),
        /unsupported SVG drawing structure/u,
      ],
      [
        original.replace(legend, `<clipPath id="clip">${legend}</clipPath>`),
        /unsupported SVG drawing structure/u,
      ],
      [original.replace(legend, `<desc>${legend}</desc>`), /unsupported SVG drawing structure/u],
      [
        original.replace(legend, `<style type="text/css">${legend}</style>`),
        /unreviewed SVG stylesheet/u,
      ],
      [original.replace(legend, `<g xmlns="">${legend}</g>`), /unsupported SVG namespace/u],
      [original.replace(/\bwidth=(['"])[^'"]+\1/u, 'width="0pt"'), /invalid SVG viewport/u],
      [original.replace(/(viewBox=['"])[^'" ]+/u, '$10x0'), /invalid SVG viewBox/u],
    ]) {
      assert.notEqual(variant, original);
      writeFileSync(file, variant);
      const result = run(reader, file);
      assert.equal(result.status, 1, result.stderr || result.stdout);
      assert.equal(result.stdout, '');
      assert.match(result.stderr, reason);
    }
    // A normal group is transparent for this fixed-layout readback; a nested
    // viewport entirely within an unused definition is not drawing evidence.
    const valid = original
      .replace(legend, `<g>${legend}</g>`)
      .replace('</svg>', `<defs><svg width="1" height="1">${legend}</svg></defs></svg>`);
    writeFileSync(file, valid);
    const { artifact_sha256, ...actual } = output(run(reader, file));
    const { artifact_sha256: historicalDigest, ...expected } = JSON.parse(
      readFileSync(historicalReadback, 'utf8'),
    );
    assert.notEqual(artifact_sha256, historicalDigest);
    assert.deepEqual(actual, expected);
  });

  test(`${backend} RLC evidence rejects duplicate JSON fields instead of taking the last value`, (t) => {
    const root = realpathSync(tmpdir());
    const scratch = mkdtempSync(join(root, 'dsh-rlc-json-'));
    t.after(() => {
      assert.equal(realpathSync(scratch), scratch);
      assert.equal(dirname(scratch), root);
      assert.match(basename(scratch), /^dsh-rlc-json-/u);
      rmSync(scratch, { recursive: true });
    });
    const input = join(scratch, 'duplicate.json');
    for (const [name, invoke] of [
      [historicalReadback, () => run(maker, input, source, historicalSvg)],
      [
        path(`${backend}.evidence.json`),
        () => run(verifier, backend, source, historicalSvg, input),
      ],
    ]) {
      const text = readFileSync(name, 'utf8');
      writeFileSync(
        input,
        text.replace('{', '{\n  "artifact_sha256": "ignored by a lossy parser",'),
      );
      const result = invoke();
      assert.equal(result.status, 1, result.stderr);
      assert.equal(result.stdout, '');
      assert.match(result.stderr, /Invalid or oversized JSON document/u);
    }
  });

  test(`${backend} refuses wrong component values with unchanged designators and net labels`, (t) => {
    const root = realpathSync(tmpdir());
    const scratch = mkdtempSync(join(root, 'dsh-rlc-caption-value-'));
    t.after(() => {
      assert.equal(realpathSync(scratch), scratch);
      assert.equal(dirname(scratch), root);
      assert.match(basename(scratch), /^dsh-rlc-caption-value-[A-Za-z0-9]+$/u);
      rmSync(scratch, { recursive: true });
    });
    const artifact = join(scratch, 'variant.svg');
    const svg = readFileSync(historicalSvg, 'utf8');
    for (const [id, change] of [
      ['R1', (caption) => caption.replace(/(?:>100|: 100)(?=<| Ω)/u, (token) => `${token}0`)],
      ['C1', (caption) => caption.replace('nF', 'uF')],
      ['L1', (caption) => caption.replace('mH', 'mh')],
      ['V1', (caption) => caption.replace('DC', 'AC')],
    ]) {
      const caption = [...svg.matchAll(/<text\b[^>]*>[\s\S]*?<\/text>/gu)]
        .map(([tag]) => tag)
        .find((tag) =>
          tag
            .replace(/<[^>]+>/gu, '')
            .trim()
            .startsWith(`${id}:`),
        );
      assert.ok(caption, id);
      const mutated = change(caption);
      assert.notEqual(mutated, caption, id);
      writeFileSync(artifact, svg.replace(caption, mutated));
      const result = run(reader, artifact);
      assert.equal(result.status, 1, `${id}: ${result.stderr}`);
      assert.equal(result.stdout, '');
      assert.match(
        result.stderr,
        new RegExp(`${id}: caption does not match its fixed RLC value`, 'u'),
      );
    }
  });

  test(`${backend} rejects missing or duplicated component captions in a fixed RLC archive`, (t) => {
    const scratch = scratchFor(t, 'dsh-rlc-caption-');
    const artifact = join(scratch, 'sample.svg');
    const svg = readFileSync(historicalSvg, 'utf8');
    const caption = [...svg.matchAll(/<text\b[^>]*>[\s\S]*?<\/text>/gu)]
      .map(([tag]) => tag)
      .find((tag) =>
        tag
          .replace(/<[^>]+>/gu, '')
          .trim()
          .startsWith('R1:'),
      );
    assert.ok(caption, 'fixture has a resistor caption');
    for (const replacement of ['', caption.replace('R1', 'V1')]) {
      assert.notEqual(replacement, caption);
      writeFileSync(artifact, svg.replace(caption, replacement));
      const readback = run(reader, artifact);
      assert.equal(readback.status, 1, readback.stderr);
      assert.match(readback.stderr, /expected one caption for each RLC component/u);
      assert.equal(readback.stdout, '');
    }
  });

  test(`${backend} rejects swapped C1/L1 captions and a detached caption despite complete labels`, (t) => {
    const root = realpathSync(tmpdir());
    const scratch = mkdtempSync(join(root, 'dsh-rlc-caption-rows-'));
    t.after(() => {
      assert.equal(realpathSync(scratch), scratch);
      assert.equal(dirname(scratch), root);
      assert.match(basename(scratch), /^dsh-rlc-caption-rows-[A-Za-z0-9]+$/u);
      rmSync(scratch, { recursive: true });
    });
    const artifact = join(scratch, 'variant.svg');
    const svg = readFileSync(historicalSvg, 'utf8');
    const findCaption = (id) =>
      [...svg.matchAll(/<text\b[^>]*>[\s\S]*?<\/text>/gu)]
        .map(([tag]) => tag)
        .find((tag) =>
          tag
            .replace(/<[^>]+>/gu, '')
            .trim()
            .startsWith(`${id}:`),
        );
    const capacitor = findCaption('C1');
    const coil = findCaption('L1');
    const source = findCaption('V1');
    assert.ok(capacitor && coil && source);
    const wrongOrder = svg
      .replace(capacitor, capacitor.replace('C1:', 'L1:'))
      .replace(coil, coil.replace('L1:', 'C1:'));
    const detached = svg.replace(source, source.replace(/\by=(["'])[^"']+\1/u, 'y=$1-1000$1'));
    for (const variant of [wrongOrder, detached]) {
      assert.notEqual(variant, svg);
      writeFileSync(artifact, variant);
      const result = run(reader, artifact);
      assert.equal(result.status, 1, result.stderr);
      assert.match(result.stderr, /caption does not match its fixed RLC row/u);
      assert.equal(result.stdout, '');
    }
  });

  if (backend === 'circuitikz') {
    test('circuitikz does not read untransformed positions from an altered SVG', (t) => {
      const root = realpathSync(tmpdir());
      const dir = mkdtempSync(join(root, 'dsh-rlc-transform-'));
      t.after(() => {
        assert.equal(realpathSync(dir), dir);
        assert.equal(dirname(dir), root);
        assert.match(basename(dir), /^dsh-rlc-transform-[A-Za-z0-9]+$/u);
        rmSync(dir, { recursive: true });
      });
      const artifact = join(dir, 'variant.svg');
      const svg = readFileSync(historicalSvg, 'utf8');
      const label = [...svg.matchAll(/<text\b[^>]*>[\s\S]*?<\/text>/gu)]
        .map(([tag]) => tag)
        .find((tag) => tag.replace(/<[^>]+>/g, '').trim() === 'VIN');
      assert.ok(label);
      for (const [variant, diagnostic] of [
        [
          svg
            .replace("<g id='page1'>", '<g transform="matrix(-1 0 0 1 150 0)">$&')
            .replace('</svg>', '</g></svg>'),
          /unsupported SVG transform/u,
        ],
        [
          svg.replace(label, label.replace(/transform='([^']+)'/u, "transform='$1 scale(-1 1)'")),
          /unsupported SVG transform/u,
        ],
        [
          svg.replace(label, label.replace(/<text\b([^>]*)\bx='[^']+'/u, "<text$1x='140'")),
          /expected left and right net labels/u,
        ],
      ]) {
        assert.ok(variant !== svg, `mutation must change the source: ${diagnostic}`);
        writeFileSync(artifact, variant);
        const result = run(reader, artifact);
        assert.equal(result.status, 1, result.stderr);
        assert.match(result.stderr, diagnostic);
        assert.equal(result.stdout, '');
      }
    });

    test('circuitikz rejects detached runs of a split RLC net label', (t) => {
      const artifact = join(scratchFor(t, 'dsh-rlc-split-net-'), 'sample.svg');
      const svg = readFileSync(historicalSvg, 'utf8');
      const split = /<text\b[^>]*>V<tspan x='[^']+'>OUT<\/tspan><\/text>/u.exec(svg)?.[0];
      assert.ok(split);
      for (const changed of [
        split.replace(/<tspan x='[^']+'/u, "<tspan x='200'"),
        split.replace('<tspan ', "<tspan dy='80' "),
      ]) {
        assert.notEqual(changed, split);
        writeFileSync(artifact, svg.replace(split, changed));
        const result = run(reader, artifact);
        assert.equal(result.status, 1, result.stderr || result.stdout);
        assert.equal(result.stdout, '');
        assert.match(result.stderr, /unsupported positioned net-label run/u);
      }
    });

    test('circuitikz rejects orphaned or same-side RLC net labels', (t) => {
      const scratch = scratchFor(t, 'dsh-rlc-label-');
      const artifact = join(scratch, 'sample.svg');
      const svg = readFileSync(historicalSvg, 'utf8');
      const label = [...svg.matchAll(/<text\b[^>]*>[\s\S]*?<\/text>/gu)]
        .map(([tag]) => tag)
        .find((tag) => tag.replace(/<[^>]+>/gu, '').trim() === 'VIN');
      assert.ok(label);
      for (const [replacement, reason] of [
        [label + label.replace('3.4039', '999'), /expected one two-label row/u],
        [label.replace('-22.0617', '100'), /expected left and right net labels/u],
      ]) {
        writeFileSync(artifact, svg.replace(label, replacement));
        const result = run(reader, artifact);
        assert.equal(result.status, 1, result.stderr);
        assert.match(result.stderr, reason);
        assert.equal(result.stdout, '');
      }
    });
  } else {
    test('schemdraw refuses transformed, duplicated or wrong-side terminal labels', (t) => {
      const root = realpathSync(tmpdir());
      const dir = mkdtempSync(join(root, 'dsh-rlc-schemdraw-'));
      t.after(() => {
        assert.equal(realpathSync(dir), dir);
        assert.equal(dirname(dir), root);
        assert.match(basename(dir), /^dsh-rlc-schemdraw-[A-Za-z0-9]+$/u);
        rmSync(dir, { recursive: true });
      });
      const artifact = join(dir, 'variant.svg');
      const svg = readFileSync(historicalSvg, 'utf8');
      const label = [...svg.matchAll(/<text\b[^>]*>[\s\S]*?<\/text>/gu)]
        .map(([tag]) => tag)
        .find((tag) => tag.replace(/<[^>]+>/gu, '').trim() === 'VIN');
      assert.ok(label);
      for (const [variant, diagnostic] of [
        [
          svg
            .replace(/<svg\b[^>]*>/u, '$&<g transform="scale(-1 1)">')
            .replace('</svg>', '</g></svg>'),
          /unsupported SVG transform/u,
        ],
        [
          svg.replace(label, label.replace('<text ', '<text transform="translate(6.4 0)" ')),
          /unsupported SVG transform/u,
        ],
        [svg.replace(label, label + label), /expected one net label per terminal/u],
        [
          svg.replace(label, label.replaceAll('x="-6.3"', 'x="6.3"')),
          /expected one exterior net label/u,
        ],
        [
          svg.replace(label, label.replace(/\by="-14\.0"/u, 'y="-13"')),
          /expected one exterior net label/u,
        ],
        [
          svg.replace(label, label.replace('<tspan x="-6.3"', '<tspan x="140"')),
          /unsupported positioned text run/u,
        ],
        [
          svg.replace(label, label.replace('text-anchor="end"', 'text-anchor="start"')),
          /expected one exterior net label/u,
        ],
      ]) {
        assert.ok(variant !== svg, `mutation must change the source: ${diagnostic}`);
        writeFileSync(artifact, variant);
        const result = run(reader, artifact);
        assert.equal(result.status, 1, result.stderr);
        assert.match(result.stderr, diagnostic);
        assert.equal(result.stdout, '');
      }
    });
  }

  test(`${backend} RLC archive reads the visible reference instead of assuming GND`, (t) => {
    const scratch = scratchFor(t, 'dsh-rlc-readback-');
    const artifact = join(scratch, 'sample.svg');
    const receipt = join(scratch, 'readback.json');
    const evidence = join(scratch, 'evidence.json');
    const svg = readFileSync(historicalSvg, 'utf8');
    const legend = [...svg.matchAll(/<text\b[^>]*>[\s\S]*?<\/text>/gu)]
      .map(([s]) => s)
      .find((s) =>
        s
          .replace(/<[^>]+>/gu, '')
          .trim()
          .startsWith('Reference'),
      );
    assert.ok(legend);
    const outside =
      backend === 'circuitikz'
        ? [legend.replace('274.6206', '9999'), legend.replace('135.670963', '9999')]
        : [legend.replace('y="328.0"', 'y="9999"'), legend.replaceAll('x="3.6"', 'x="9999"')];
    for (const replacement of outside) {
      assert.notEqual(replacement, legend);
      writeFileSync(artifact, svg.replace(legend, replacement));
      const result = run(reader, artifact);
      assert.equal(result.status, 1, result.stderr || result.stdout);
      assert.equal(result.stdout, '');
      assert.match(result.stderr, /SPICE node 0 legend anchor outside SVG viewBox/u);
    }
    const cropped = svg.replace(
      /(viewBox=(['"])[^'"]+\s)[\d.]+\2/u,
      (_, start, quote) => `${start}100${quote}`,
    );
    assert.notEqual(cropped, svg);
    writeFileSync(artifact, cropped);
    const croppedResult = run(reader, artifact);
    assert.equal(croppedResult.status, 1);
    assert.equal(croppedResult.stdout, '');
    assert.match(croppedResult.stderr, /SPICE node 0 legend anchor outside SVG viewBox/u);
    if (backend === 'circuitikz') {
      for (const moved of [
        legend.replace("x='135.670963'", "x='135.670963' dy='-20'"),
        legend.replace('135.670963', '130'),
      ]) {
        assert.notEqual(moved, legend);
        writeFileSync(artifact, svg.replace(legend, moved));
        const result = run(reader, artifact);
        assert.equal(result.status, 1);
        assert.equal(result.stdout, '');
        assert.match(result.stderr, /unsupported positioned reference-legend run/u);
      }
    }
    writeFileSync(artifact, svg.replace(legend, legend.replace('GND', 'VOUT')));
    const stale = run(maker, historicalReadback, source, artifact);
    assert.equal(stale.status, 1);
    assert.match(stale.stderr, /readback artifact digest mismatch/u);
    assert.equal(stale.stdout, '');
    writeFileSync(receipt, JSON.stringify(output(run(reader, artifact))));
    const recomputed = output(run(maker, receipt, source, artifact));
    assert.deepEqual(
      recomputed.groups.filter((g) => g.referenceGround),
      [
        {
          terminals: [
            ['R1', '2'],
            ['L1', '1'],
            ['C1', '1'],
          ],
          referenceGround: true,
        },
      ],
    );
    writeFileSync(evidence, JSON.stringify(recomputed));
    const compared = run(verifier, backend, source, artifact, evidence);
    assert.equal(compared.status, 2, compared.stderr);
    assert.equal(JSON.parse(compared.stdout).matches, false);

    for (const [replacement, reason] of [
      ['', /expected exactly one reference/u],
      [legend + legend, /expected exactly one reference/u],
      [`<!--${legend}-->`, /expected exactly one reference/u],
      [`<defs id="unused">${legend}</defs>`, /expected exactly one reference/u],
      [`<defs><defs></defs>${legend}</defs>`, /expected exactly one reference/u],
      [legend.replace('GND', 'UNKNOWN'), /must name a visible net/u],
      [legend.replace('0):', '1):'), /must name a visible net/u],
    ]) {
      assert.notEqual(replacement, legend);
      writeFileSync(artifact, svg.replace(legend, replacement));
      const result = run(reader, artifact);
      assert.equal(result.status, 1, result.stderr);
      assert.equal(result.stdout, '');
      assert.match(result.stderr, reason);
    }
  });
}
