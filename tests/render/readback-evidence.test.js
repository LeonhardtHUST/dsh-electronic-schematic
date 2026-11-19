import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { verifyReadbackEvidence } from '../../src/render/readback-evidence.js';

const irFixture = () =>
  JSON.parse(
    readFileSync(new URL('../fixtures/rlc-series-parallel.ir.json', import.meta.url), 'utf8'),
  );
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
// Local test bytes only, not a renderer execution receipt or independently
// measured topology. Hand-entered groups intentionally do not come from the IR.
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><path d="M0 5H10"/></svg>\n';
const groupsFixture = () => [
  {
    terminals: [
      ['V1', '1'],
      ['R1', '1'],
    ],
    referenceGround: false,
  },
  {
    terminals: [
      ['R1', '2'],
      ['L1', '1'],
      ['C1', '1'],
    ],
    referenceGround: false,
  },
  {
    terminals: [
      ['V1', '2'],
      ['L1', '2'],
      ['C1', '2'],
    ],
    referenceGround: true,
  },
];
const codeIs = (code) => (error) => error?.code === code;
function input(
  backend = 'circuitikz',
  source = '% fixed local RLC source: Ω\n',
  artifact = new TextEncoder().encode(SVG),
) {
  return {
    ir: irFixture(),
    backend,
    source,
    artifact,
    evidence: {
      schema_version: 'schematic-readback/1.0',
      backend,
      source_sha256: digest(Buffer.from(source, 'utf8')),
      artifact_sha256: digest(artifact),
      groups: groupsFixture(),
    },
  };
}

for (const backend of ['circuitikz', 'schemdraw']) {
  test(`matching ${backend} bytes bind the comparison without claiming provenance`, () => {
    const args = input(backend);
    assert.deepEqual(verifyReadbackEvidence(args), {
      backend,
      source_sha256: args.evidence.source_sha256,
      artifact_sha256: args.evidence.artifact_sha256,
      matches: true,
      missingTerminals: [],
      extraTerminals: [],
      missingGroups: [],
      extraGroups: [],
    });
  });
}

test('hashes bind exact UTF-8 source bytes rather than normalized text', () => {
  const args = input();
  args.source += '\r\n';
  assert.throws(() => verifyReadbackEvidence(args), codeIs('READBACK_EVIDENCE_MISMATCH'));
});
test('hashes bind only the supplied artifact view, not its backing-buffer prefix or suffix', () => {
  const original = new TextEncoder().encode(SVG);
  const backing = new Uint8Array(original.length + 8);
  backing.fill(0xff);
  backing.set(original, 4);
  const args = input('schemdraw', '# local source\n', backing.subarray(4, 4 + original.length));
  assert.equal(verifyReadbackEvidence(args).artifact_sha256, digest(original));
});
for (const field of ['source_sha256', 'artifact_sha256']) {
  test(`valid but incorrect ${field} is a mismatch`, () => {
    const args = input();
    args.evidence[field] = '0'.repeat(64);
    assert.throws(() => verifyReadbackEvidence(args), codeIs('READBACK_EVIDENCE_MISMATCH'));
  });
  for (const malformed of ['', 'a'.repeat(63), 'g'.repeat(64), 'A'.repeat(64), null, 42]) {
    test(`malformed ${field} ${JSON.stringify(malformed)} is invalid`, () => {
      const args = input();
      args.evidence[field] = malformed;
      assert.throws(() => verifyReadbackEvidence(args), codeIs('READBACK_EVIDENCE_INVALID'));
    });
  }
}
test('a supported evidence backend different from requested backend is a mismatch', () => {
  const args = input();
  args.evidence.backend = 'schemdraw';
  assert.throws(() => verifyReadbackEvidence(args), codeIs('READBACK_EVIDENCE_MISMATCH'));
});
for (const backend of ['svg', 'auto', '', null, 'constructor']) {
  test(`unsupported backend ${JSON.stringify(backend)} is invalid`, () => {
    const args = input();
    args.backend = backend;
    assert.throws(() => verifyReadbackEvidence(args), codeIs('READBACK_EVIDENCE_INVALID'));
  });
}
for (const [label, mutate] of [
  [
    'wrong schema version',
    (args) => {
      args.evidence.schema_version = 'schematic-readback/999';
    },
  ],
  [
    'unsupported evidence backend',
    (args) => {
      args.evidence.backend = 'svg';
    },
  ],
  [
    'extra evidence field',
    (args) => {
      args.evidence.trusted = true;
    },
  ],
  [
    'missing digest',
    (args) => {
      delete args.evidence.source_sha256;
    },
  ],
  [
    'missing groups',
    (args) => {
      delete args.evidence.groups;
    },
  ],
  [
    'nonarray groups',
    (args) => {
      args.evidence.groups = {};
    },
  ],
  [
    'null receipt',
    (args) => {
      args.evidence = null;
    },
  ],
  [
    'string receipt',
    (args) => {
      args.evidence = JSON.stringify(args.evidence);
    },
  ],
  [
    'prototype key in receipt',
    (args) => {
      args.evidence = JSON.parse(
        JSON.stringify(args.evidence).replace(
          '"schema_version"',
          '"__proto__":{},"schema_version"',
        ),
      );
    },
  ],
]) {
  test(`receipt rejects ${label}`, () => {
    const args = input();
    mutate(args);
    assert.throws(() => verifyReadbackEvidence(args), codeIs('READBACK_EVIDENCE_INVALID'));
  });
}
for (const source of ['', null, 42, new Uint8Array([65])]) {
  test(`invalid source type or empty source ${JSON.stringify(source)} rejects`, () => {
    const args = input();
    args.source = source;
    assert.throws(() => verifyReadbackEvidence(args), codeIs('READBACK_EVIDENCE_INVALID'));
  });
}
for (const artifact of [
  new Uint8Array(0),
  '',
  SVG,
  null,
  [1, 2],
  new ArrayBuffer(8),
  new Uint16Array([1]),
]) {
  test(`invalid artifact ${Object.prototype.toString.call(artifact)} rejects`, () => {
    const args = input();
    args.artifact = artifact;
    assert.throws(() => verifyReadbackEvidence(args), codeIs('READBACK_EVIDENCE_INVALID'));
  });
}
test('source allows exactly 1,000,000 UTF-8 bytes and rejects one extra ASCII byte', () => {
  const args = input('circuitikz', 'a'.repeat(1_000_000));
  assert.equal(verifyReadbackEvidence(args).matches, true);
  args.source += 'a';
  args.evidence.source_sha256 = digest(Buffer.from(args.source, 'utf8'));
  assert.throws(() => verifyReadbackEvidence(args), codeIs('READBACK_EVIDENCE_INVALID'));
});
test('source size limit counts UTF-8 bytes rather than UTF-16 string length', () => {
  const args = input('schemdraw', 'Ω'.repeat(500_000));
  assert.equal(args.source.length, 500_000);
  assert.equal(verifyReadbackEvidence(args).matches, true);
  args.source += 'Ω';
  args.evidence.source_sha256 = digest(Buffer.from(args.source, 'utf8'));
  assert.throws(() => verifyReadbackEvidence(args), codeIs('READBACK_EVIDENCE_INVALID'));
});
test('artifact allows exactly 8 MiB and rejects one extra byte', () => {
  const args = input('circuitikz', '% local\n', new Uint8Array(8 * 1024 * 1024).fill(65));
  assert.equal(verifyReadbackEvidence(args).matches, true);
  args.artifact = new Uint8Array(8 * 1024 * 1024 + 1).fill(65);
  args.evidence.artifact_sha256 = digest(args.artifact);
  assert.throws(() => verifyReadbackEvidence(args), codeIs('READBACK_EVIDENCE_INVALID'));
});
test('matching byte hashes cannot hide an open conductor', () => {
  const args = input();
  args.evidence.groups[1].terminals.pop();
  args.evidence.groups.push({ terminals: [['C1', '1']], referenceGround: false });
  const result = verifyReadbackEvidence(args);
  assert.equal(result.matches, false);
  assert.deepEqual(result.missingTerminals, []);
  assert.deepEqual(result.extraTerminals, []);
  assert.ok(result.missingGroups.length);
  assert.ok(result.extraGroups.length);
});
test('matching byte hashes cannot hide a short or missing terminal', () => {
  const args = input();
  args.evidence.groups[0].terminals.push(...args.evidence.groups[1].terminals);
  args.evidence.groups.splice(1, 1);
  assert.equal(verifyReadbackEvidence(args).matches, false);
  const missing = input();
  missing.evidence.groups[1].terminals.pop();
  assert.deepEqual(verifyReadbackEvidence(missing).missingTerminals, [['C1', '1']]);
});
test('empty observed array returns mismatch rather than inventing readback', () => {
  const args = input();
  args.evidence.groups = [];
  const result = verifyReadbackEvidence(args);
  assert.equal(result.matches, false);
  assert.equal(result.missingTerminals.length, 8);
});
test('invalid observed groups preserve READBACK_INVALID from comparator', () => {
  const args = input();
  args.evidence.groups[0].terminals.push(['R1', '1']);
  assert.throws(() => verifyReadbackEvidence(args), codeIs('READBACK_INVALID'));
});
test('unresolved and invalid IR preserve original comparator/lifecycle error codes', () => {
  const unresolved = input();
  unresolved.ir.components[0].terminals['1'] = null;
  assert.throws(() => verifyReadbackEvidence(unresolved), codeIs('READBACK_UNRESOLVED'));
  const invalid = input();
  invalid.ir.components[0].terminals['1'] = 'GHOST';
  assert.throws(() => verifyReadbackEvidence(invalid), codeIs('IR_INVALID'));
});
test('verification does not mutate IR, evidence, source, or artifact bytes', () => {
  const args = input();
  const before = structuredClone(args);
  verifyReadbackEvidence(args);
  assert.deepEqual(args, before);
});
