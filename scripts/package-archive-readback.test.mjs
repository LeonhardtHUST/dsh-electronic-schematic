import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { decodePinnedPackageFixture } from '../docs/evidence/builtin-package-preview/package-readback-result.mjs';

const dir = new URL('../docs/evidence/builtin-package-preview/', import.meta.url);
const path = (name) => fileURLToPath(new URL(name, dir));
const script = path('verify-package-readback.mjs');
const fixture = (name) =>
  fileURLToPath(new URL(`../tests/fixtures/${name}.ir.json`, import.meta.url));
const run = (ir, readback, svg) =>
  spawnSync(process.execPath, [script, ir, readback, svg], { encoding: 'utf8', timeout: 15_000 });

function scratchDirectory(t) {
  const root = realpathSync(tmpdir());
  const scratch = mkdtempSync(join(root, 'dsh-package-readback-'));
  t.after(() => {
    assert.equal(realpathSync(scratch), scratch);
    assert.equal(dirname(scratch), root);
    assert.match(basename(scratch), /^dsh-package-readback-[A-Za-z0-9]+$/u);
    rmSync(scratch, { recursive: true });
  });
  return scratch;
}

for (const [name, ir] of [
  ['sn74hc00-show', 'sn74hc00n-quad'],
  ['sn74hc00-hide', 'sn74hc00n-quad'],
  ['lm393-show', 'lm393p-pullups'],
  ['ads8681w-show', 'ads8681w-domains'],
]) {
  test(`${name} fixed archive verifies terminal groups, not a SPICE reference`, () => {
    const svg = path(`${name}.svg`);
    const result = run(fixture(ir), path(`${name}.readback.json`), svg);
    assert.equal(result.status, 0, result.stderr);
    const receipt = JSON.parse(result.stdout);
    assert.equal(receipt.matches, true);
    assert.equal(receipt.scope, 'supplied-terminal-groups-only');
    assert.equal(receipt.reference_ground, 'not-evaluated');
    assert.doesNotMatch(readFileSync(svg, 'utf8'), /\bSPICE node 0\b/u);
  });
}

const readPackage = (kind, svg, ...options) =>
  spawnSync(process.execPath, [path(`readback-${kind}.mjs`), svg, ...options], {
    encoding: 'utf8',
    timeout: 15_000,
  });
const readAdc = (svg) => readPackage('ads8681w', svg);

for (const [kind, file, ir, net, pinCount, renamedPins] of [
  ['sn74hc00', 'sn74hc00-show', 'sn74hc00n-quad', 'Y1', 14, ['3', '4']],
  ['sn74hc00', 'sn74hc00-hide', 'sn74hc00n-quad', 'Y1', 14, ['3', '4']],
  ['lm393', 'lm393-show', 'lm393p-pullups', 'VCC_IC', 12, ['8']],
  ['ads8681w', 'ads8681w-show', 'ads8681w-domains', 'AGND', 16, ['1', '3']],
]) {
  test(`${file} exact visible names are checked separately from preserved groups`, (t) => {
    const originalPath = path(`${file}.svg`);
    const original = readPackage(kind, originalPath, '--check-names');
    assert.equal(original.status, 0, original.stderr);
    const found = JSON.parse(original.stdout);
    const archived = JSON.parse(readFileSync(path(`${file}.readback.json`), 'utf8'));
    assert.deepEqual(found, {
      schema_version: 'fixed-package-name-check/1.0',
      scope: 'literal-label-at-fixed-terminal-slots',
      artifact_sha256: archived.artifact_sha256,
      fixture: {
        path: `tests/fixtures/${ir}.ir.json`,
        sha256: createHash('sha256')
          .update(readFileSync(fixture(ir)))
          .digest('hex'),
      },
      terminal_count: pinCount,
      reference_ground: 'not-evaluated',
      matches: true,
      mismatched_terminals: [],
    });
    const scratch = scratchDirectory(t);
    const altered = join(scratch, 'renamed.svg');
    const svg = readFileSync(originalPath, 'utf8');
    const renamed = svg.replaceAll(`>${net}</text>`, '>RENAMED</text>');
    assert.notEqual(renamed, svg);
    writeFileSync(altered, renamed);
    const grouping = readPackage(kind, altered);
    assert.equal(grouping.status, 0, grouping.stderr);
    const readback = join(scratch, 'groups.json');
    writeFileSync(readback, grouping.stdout);
    const partition = run(fixture(ir), readback, altered);
    assert.equal(partition.status, 0, partition.stderr);
    assert.equal(JSON.parse(partition.stdout).matches, true);

    const labels = readPackage(kind, altered, '--check-names');
    assert.equal(labels.status, 2, labels.stderr);
    const mismatch = JSON.parse(labels.stdout);
    assert.equal(mismatch.matches, false);
    assert.notEqual(mismatch.artifact_sha256, found.artifact_sha256);
    assert.deepEqual(
      mismatch.mismatched_terminals,
      renamedPins.map((pin) => ['U1', pin]),
    );
  });
}

test('named package check pins the exact oracle bytes before decoding', () => {
  const bytes = readFileSync(fixture('sn74hc00n-quad'));
  assert.equal(decodePinnedPackageFixture('sn74hc00', bytes).components[0].id, 'U1');
  const reformatted = Buffer.from(JSON.stringify(JSON.parse(bytes)));
  for (const altered of [
    reformatted, // same electrical content, different byte identity
    readFileSync(fixture('lm393p-pullups')),
    Buffer.from([0xff]),
  ])
    assert.throws(() => decodePinnedPackageFixture('sn74hc00', altered), {
      code: 'PACKAGE_FIXTURE_MISMATCH',
    });
});

test('named package check does not accept a caller-supplied oracle', () => {
  const result = readPackage(
    'sn74hc00',
    path('sn74hc00-show.svg'),
    '--check-names',
    fixture('sn74hc00n-quad'),
  );
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /SN74HC00_READBACK_INVALID/u);
});

test('SN74HC00N replays both historical receipts and rejects a label only in definitions', (t) => {
  for (const mode of ['show', 'hide']) {
    const base = `sn74hc00-${mode}`;
    const result = readPackage('sn74hc00', path(`${base}.svg`));
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(
      JSON.parse(result.stdout),
      JSON.parse(readFileSync(path(`${base}.readback.json`), 'utf8')),
    );
  }
  const original = readFileSync(path('sn74hc00-show.svg'), 'utf8');
  const label = /<text\b[^>]*>Y1<\/text>/u.exec(original)?.[0];
  assert.ok(label);
  const svg = join(scratchDirectory(t), 'nand.svg');
  for (const replacement of [
    `<defs><defs />${label}</defs>`,
    `<symbol id="unused">${label}</symbol>`,
    `<!--${label}-->`,
    `<![CDATA[${label}]]>`,
  ]) {
    writeFileSync(svg, original.replace(label, replacement));
    const result = readPackage('sn74hc00', svg);
    assert.equal(result.status, 1, result.stderr);
    assert.equal(result.stdout, '');
  }
  writeFileSync(svg, Buffer.concat([Buffer.from(original), Buffer.from([0xff])]));
  const invalidEncoding = readPackage('sn74hc00', svg);
  assert.equal(invalidEncoding.status, 1, invalidEncoding.stderr);
  assert.equal(invalidEncoding.stdout, '');
});

test('NAND archive pins cannot vouch for missing, moved or disconnected output bubbles', (t) => {
  const original = readFileSync(path('sn74hc00-show.svg'), 'utf8');
  const bubble = '<circle cx="381" cy="166" r="6" fill="white"/>';
  const lead = '<line x1="387" y1="166" x2="500" y2="166"/>';
  assert.ok(original.includes(bubble) && original.includes(lead));
  const file = join(scratchDirectory(t), 'nand-bubble.svg');
  for (const edited of [
    original.replace(bubble, ''),
    original.replace(bubble, bubble.replace('381', '350')),
    original.replace(bubble, bubble + bubble),
    original.replace(bubble, `<defs>${bubble}</defs>`),
    original.replace(bubble, '').replace('</desc>', `${bubble}</desc>`),
    original.replace(lead, lead.replace('387', '389')),
  ]) {
    assert.notEqual(edited, original);
    writeFileSync(file, edited);
    const result = readPackage('sn74hc00', file, '--check-names');
    assert.equal(result.status, 1, result.stderr || result.stdout);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /SN74HC00_READBACK_INVALID/u);
  }
  writeFileSync(file, original.replace('</svg>', `<defs>${bubble}</defs></svg>`));
  assert.equal(readPackage('sn74hc00', file, '--check-names').status, 0);
});

test('SN74HC00N requires unique net labels on their own port and shared supply rows', (t) => {
  const original = readFileSync(path('sn74hc00-show.svg'), 'utf8');
  const text = (value) =>
    [...original.matchAll(/<text\b[^>]*>[^<]*<\/text>/gu)].find(([tag]) =>
      tag.endsWith(`>${value}</text>`),
    )?.[0];
  const output = text('Y1');
  const vcc = text('VCC');
  const title = text('U1 shared supply');
  assert.ok(output && vcc && title);
  const move = (tag, y) => tag.replace(/\by="\d+"/u, `y="${y}"`);
  const svg = join(scratchDirectory(t), 'nand-slots.svg');
  for (const altered of [
    original.replace(output, move(output, 173)),
    original.replace(output, output + output),
    original.replace(vcc, move(vcc, 9999)),
    original.replace(vcc, vcc + vcc),
    original.replace(title, ''),
    original.replace('>3 Y</text>', '>8 Y</text>'),
  ]) {
    assert.notEqual(altered, original);
    writeFileSync(svg, altered);
    const result = readPackage('sn74hc00', svg);
    assert.equal(result.status, 1, result.stderr || result.stdout);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /SN74HC00_READBACK_INVALID/u);
  }
  // Changing text at the same coordinates changes the observed group;
  // the stale data-net attribute is not evidence.
  writeFileSync(svg, original.replace(output, output.replace('>Y1<', '>IN_B<')));
  const renamed = readPackage('sn74hc00', svg);
  assert.equal(renamed.status, 0, renamed.stderr);
  const { groups } = JSON.parse(renamed.stdout);
  assert.deepEqual(groups.find((g) => g.terminals.some(([, pin]) => pin === '3')).terminals, [
    ['U1', '2'],
    ['U1', '3'],
  ]);
});

for (const [kind, file, net, diagnostic] of [
  ['sn74hc00', 'sn74hc00-show.svg', 'Y1', /SN74HC00_READBACK_INVALID/u],
  ['lm393', 'lm393-show.svg', 'OUT_A', /LM393_READBACK_INVALID/u],
  ['ads8681w', 'ads8681w-show.svg', 'AIN_P', /ADS8681W_READBACK_INVALID/u],
]) {
  test(`${kind} archive rejects a moved or hidden net label inside a group`, (t) => {
    const original = readFileSync(path(file), 'utf8');
    const label = new RegExp(`<text\\b[^>]*>${net}</text>`, 'u').exec(original)?.[0];
    assert.ok(label);
    const input = join(scratchDirectory(t), 'variant.svg');
    for (const group of [
      'transform="translate(120 0)"',
      "display='none'",
      'style="opacity:0"',
      'visibility="hidden"',
      'clip-path="url(#hidden)"',
    ]) {
      writeFileSync(input, original.replace(label, `<g ${group}>${label}</g>`));
      const result = readPackage(kind, input);
      assert.equal(result.status, 1, result.stderr || result.stdout);
      assert.equal(result.stdout, '');
      assert.match(result.stderr, diagnostic);
    }

    for (const changed of [
      original.replace('</svg>', '<style>text{display:none}</style></svg>'),
      original.replace(
        '</svg>',
        '<defs><style><![CDATA[text{display:none}]]></style></defs></svg>',
      ),
      original.replace(label, `<svg width="1" height="1">${label}</svg>`),
      original.replace(label, `<clipPath>${label}</clipPath>`),
      original.replace(label, '').replace('</desc>', `${label}</desc>`),
      original.replace(label, `<g xmlns="">${label}</g>`),
      original.replace(/\bheight="[0-9]+"/u, 'height="0"'),
      original.replace(/viewBox="0 0 760 [0-9]+"/u, 'viewBox="0 0 760 100"'),
    ]) {
      assert.notEqual(changed, original);
      writeFileSync(input, changed);
      const result = readPackage(kind, input);
      assert.equal(result.status, 1, result.stderr || result.stdout);
      assert.equal(result.stdout, '');
      assert.match(result.stderr, diagnostic);
    }

    // A group that is not instantiated cannot move or hide any drawing text.
    writeFileSync(
      input,
      original.replace('</svg>', `<defs><g transform="scale(2)">${label}</g></defs></svg>`),
    );
    const unaffected = readPackage(kind, input);
    assert.equal(unaffected.status, 0, unaffected.stderr);
  });
}

test('ADS8681W text coordinates reproduce the archived terminal grouping', () => {
  const measured = readAdc(path('ads8681w-show.svg'));
  assert.ifError(measured.error);
  assert.equal(measured.status, 0, measured.stderr);
  assert.deepEqual(
    JSON.parse(measured.stdout),
    JSON.parse(readFileSync(path('ads8681w-show.readback.json'), 'utf8')),
  );
});

test('ADS8681W readback follows literal labels, not terminal data attributes or definitions', (t) => {
  const original = readFileSync(path('ads8681w-show.svg'), 'utf8');
  const input = join(scratchDirectory(t), 'adc.svg');
  const label = /<text x="35" y="306"[^>]*>AIN_P<\/text>/u.exec(original)?.[0];
  assert.ok(label);
  const changed = original
    .replace('data-net="AIN_P"', 'data-net="OTHER"')
    .replace('</svg>', `<defs>${label}</defs></svg>`);
  assert.notEqual(changed, original);
  writeFileSync(input, changed);
  const result = readAdc(input);
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  const { artifact_sha256, ...observation } = JSON.parse(result.stdout);
  const { artifact_sha256: archivedDigest, ...expected } = JSON.parse(
    readFileSync(path('ads8681w-show.readback.json'), 'utf8'),
  );
  assert.notEqual(artifact_sha256, archivedDigest);
  assert.deepEqual(observation, expected);
});

test('ADS8681W readback refuses ambiguous or missing visible text instead of choosing one', (t) => {
  const svg = readFileSync(path('ads8681w-show.svg'), 'utf8');
  const input = join(scratchDirectory(t), 'adc.svg');
  const existing = /<text x="35" y="306"[^>]*>AIN_P<\/text>/u.exec(svg)?.[0];
  assert.ok(existing);
  for (const edited of [
    svg.replace(existing, existing + existing.replace('>AIN_P<', '>AIN_M<')),
    svg.replace(existing, `<!--${existing}-->`),
    svg.replace('>5 AIN_P<', '>6 AIN_P<'),
    svg.replace(existing, existing.replace('y="306"', 'y="305"')),
    svg.replace(existing, existing.replace('font-size="12"', 'font-size="12" display="none"')),
  ]) {
    assert.notEqual(edited, svg);
    writeFileSync(input, edited);
    const result = readAdc(input);
    assert.ifError(result.error);
    assert.equal(result.status, 1, result.stdout || result.stderr);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /ADS8681W_READBACK_INVALID/u);
  }
});

test('ADC pin function captions and domain rows are not interchangeable with matching net names', (t) => {
  const svg = readFileSync(path('ads8681w-show.svg'), 'utf8');
  const input = join(scratchDirectory(t), 'adc-captions.svg');
  for (const edited of [
    svg.replace('>3 REFGND</text>', '>3 AGND</text>'),
    svg.replace('>2 REFIO / VREF</text>', '>2 REFCAP</text>'),
    svg.replace('>U1 ADS8681W reference</text>', '>U1 ADS8681W digital</text>'),
    // Exchange both complete pin/net captions so the terminal-to-net map is unchanged.
    svg.replace(/>(5 AIN_P|6 AIN_M|AIN_P|AIN_M)<\/text>/gu, (tag, value) => {
      const swapped = {
        '5 AIN_P': '6 AIN_M',
        '6 AIN_M': '5 AIN_P',
        AIN_P: 'AIN_M',
        AIN_M: 'AIN_P',
      };
      return `>${swapped[value]}</text>`;
    }),
  ]) {
    assert.notEqual(edited, svg);
    writeFileSync(input, edited);
    for (const option of [[], ['--check-names']]) {
      const result = readPackage('ads8681w', input, ...option);
      assert.equal(result.status, 1, result.stderr || result.stdout);
      assert.equal(result.stdout, '');
      assert.match(result.stderr, /ADS8681W_READBACK_INVALID/u);
    }
  }
});

test('LM393P literal comparator, supply and pull-up labels reproduce the archived grouping', () => {
  const result = readPackage('lm393', path('lm393-show.svg'));
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(
    JSON.parse(result.stdout),
    JSON.parse(readFileSync(path('lm393-show.readback.json'), 'utf8')),
  );
});

test('LM393P readback rejects wrong output type, polarity and pull-up values despite matching nets', (t) => {
  const svg = readFileSync(path('lm393-show.svg'), 'utf8');
  const file = join(scratchDirectory(t), 'lm393-annotations.svg');
  for (const altered of [
    svg.replace('>OC</text>', '>PP</text>'),
    svg.replace(/>([+−])<\/text>/gu, (_, sign) => `>${sign === '+' ? '−' : '+'}</text>`),
    svg.replace('>4.7 kΩ</text>', '>47 kΩ</text>'),
    svg.replace(/>(R1|R2)<\/text>/gu, (_, id) => `>${id === 'R1' ? 'R2' : 'R1'}</text>`),
  ]) {
    assert.notEqual(altered, svg);
    writeFileSync(file, altered);
    for (const options of [[], ['--check-names']]) {
      const result = readPackage('lm393', file, ...options);
      assert.equal(result.status, 1, result.stderr || result.stdout);
      assert.equal(result.stdout, '');
      assert.match(result.stderr, /LM393_READBACK_INVALID/u);
    }
  }
});

test('LM393P readback detects a shown pull-up rail merged with comparator supply', (t) => {
  const svg = readFileSync(path('lm393-show.svg'), 'utf8');
  const scratch = scratchDirectory(t);
  const input = join(scratch, 'comparator.svg');
  const readback = join(scratch, 'observations.json');
  const changed = svg.replace('>VCC_IC<', '>V_PULLUP<');
  assert.notEqual(changed, svg);
  writeFileSync(input, changed);
  const measured = readPackage('lm393', input);
  assert.ifError(measured.error);
  assert.equal(measured.status, 0, measured.stderr);
  const evidence = JSON.parse(measured.stdout);
  assert.ok(
    evidence.groups.some(
      ({ terminals }) =>
        JSON.stringify(terminals) ===
        JSON.stringify([
          ['U1', '8'],
          ['R1', '1'],
          ['R2', '1'],
        ]),
    ),
  );
  writeFileSync(readback, measured.stdout);
  const result = run(fixture('lm393p-pullups'), readback, input);
  assert.ifError(result.error);
  assert.equal(result.status, 2, result.stderr);
  assert.equal(JSON.parse(result.stdout).matches, false);
});

test('LM393P readback rejects duplicate, absent and out-of-row net labels', (t) => {
  const svg = readFileSync(path('lm393-show.svg'), 'utf8');
  const output = /<text x="510" y="170"[^>]*>OUT_A<\/text>/u.exec(svg)?.[0];
  const supply = /<text x="190" y="406"[^>]*>VCC_IC<\/text>/u.exec(svg)?.[0];
  const pullup = /<text x="190" y="525"[^>]*>V_PULLUP<\/text>/u.exec(svg)?.[0];
  assert.ok(output && supply && pullup);
  const input = join(scratchDirectory(t), 'comparator.svg');
  for (const changed of [
    svg.replace(output, output + output.replace('>OUT_A<', '>OUT_B<')),
    svg.replace(output, `<!--${output}-->`),
    svg.replace(output, output.replace('y="170"', 'y="171"')),
    svg.replace(supply, supply + supply),
    svg.replace(supply, supply.replace('y="406"', 'y="445"')),
    svg.replace(pullup, pullup + pullup),
    svg.replace('>6 IN−<', '>2 IN−<'),
  ]) {
    assert.notEqual(changed, svg);
    writeFileSync(input, changed);
    const result = readPackage('lm393', input);
    assert.ifError(result.error);
    assert.equal(result.status, 1, result.stdout || result.stderr);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /LM393_READBACK_INVALID/u);
  }
});

test('ignoring reference evidence does not bypass schema checks on the supplied IR', (t) => {
  const scratch = scratchDirectory(t);
  const ir = JSON.parse(readFileSync(fixture('ads8681w-domains'), 'utf8'));
  const probe = join(scratch, 'probe.ir.json');
  const readback = path('ads8681w-show.readback.json');
  const svg = path('ads8681w-show.svg');
  // A valid IR with no declaration can still have the same terminal grouping.
  delete ir.nets.AGND.spice_ground;
  writeFileSync(probe, JSON.stringify(ir));
  const withoutReference = run(probe, readback, svg);
  assert.equal(withoutReference.status, 0, withoutReference.stderr);
  assert.equal(JSON.parse(withoutReference.stdout).reference_ground, 'not-evaluated');

  ir.nets.AGND.spice_ground = 'true';
  writeFileSync(probe, JSON.stringify(ir));
  const invalid = run(probe, readback, svg);
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /IR_INVALID/u);
  assert.equal(invalid.stdout, '');
});

test('matching terminal groups cannot validate an unknown package readback envelope', (t) => {
  const name = 'ads8681w-show';
  const original = JSON.parse(readFileSync(path(`${name}.readback.json`), 'utf8'));
  const input = join(scratchDirectory(t), 'observations.json');
  for (const altered of [
    { ...original, schema_version: undefined },
    { ...original, schema_version: 'schematic-readback/1.0' },
    { ...original, runtime_release: true },
    { ...original, hidden_power: 'false' },
    { ...original, artifact_sha256: null },
    { ...original, groups: null },
  ]) {
    writeFileSync(input, JSON.stringify(altered));
    const result = run(fixture('ads8681w-domains'), input, path(`${name}.svg`));
    assert.ifError(result.error);
    assert.equal(result.status, 1, result.stdout || result.stderr);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /PACKAGE_READBACK_INVALID/u);
  }
});

test('package verifier rejects a mismatched SVG or changed terminal grouping', (t) => {
  const ir = fixture('sn74hc00n-quad');
  const source = path('sn74hc00-show.readback.json');
  const mismatch = run(ir, source, path('sn74hc00-hide.svg'));
  assert.equal(mismatch.status, 1);
  assert.match(mismatch.stderr, /artifact digest mismatch/u);
  assert.equal(mismatch.stdout, '');

  const scratch = scratchDirectory(t);
  const altered = join(scratch, 'observations.json');
  const readback = JSON.parse(readFileSync(source, 'utf8'));
  for (const group of readback.groups) group.referenceGround = !group.referenceGround;
  writeFileSync(altered, JSON.stringify(readback));
  const svg = path('sn74hc00-show.svg');
  assert.equal(run(ir, altered, svg).status, 0, 'legacy reference flags are not verified');
  const first = readback.groups.find((group) => group.terminals.length > 1);
  const second = readback.groups.find((group) => group.terminals.length === 1);
  assert.ok(first && second, 'fixture has shared and singleton networks');
  [first.terminals[0], second.terminals[0]] = [second.terminals[0], first.terminals[0]];
  writeFileSync(altered, JSON.stringify(readback));
  const checked = run(ir, altered, svg);
  assert.equal(checked.status, 2, checked.stderr);
  assert.equal(JSON.parse(checked.stdout).matches, false);
});
