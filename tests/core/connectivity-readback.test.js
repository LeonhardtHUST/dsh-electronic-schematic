import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { compareTerminalReadback } from '../../src/core/connectivity-readback.js';

const fixture = () =>
  JSON.parse(
    readFileSync(new URL('../fixtures/rlc-series-parallel.ir.json', import.meta.url), 'utf8'),
  );

// Independent hand-written conductor groups, not derived from the IR, a renderer
// report, generated source, netlist, or an input topology fingerprint.
const goldenGroups = () => [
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

const hasTerminal = (terminals, component, pin) =>
  terminals.some(([componentId, terminalId]) => componentId === component && terminalId === pin);
const codeIs = (code) => (error) => error?.code === code;

function assertMismatch(groups) {
  const result = compareTerminalReadback(fixture(), groups);
  assert.equal(result.matches, false);
  for (const key of ['missingTerminals', 'extraTerminals', 'missingGroups', 'extraGroups']) {
    assert.ok(Array.isArray(result[key]), `${key} must be an array`);
  }
  return result;
}

test('independent RLC readback matches all eight ordered component terminals', () => {
  assert.deepEqual(compareTerminalReadback(fixture(), goldenGroups()), {
    matches: true,
    missingTerminals: [],
    extraTerminals: [],
    missingGroups: [],
    extraGroups: [],
  });
});

test('group order and terminal order do not change electrical connectivity', () => {
  const groups = goldenGroups().reverse();
  for (const group of groups) group.terminals.reverse();
  assert.equal(compareTerminalReadback(fixture(), groups).matches, true);
});

test('readback is independent of semantic net names and declaration order', () => {
  const ir = fixture();
  ir.nets = { renamed_return: { spice_ground: true }, renamed_output: {}, renamed_input: {} };
  ir.components[0].terminals = { 1: 'renamed_input', 2: 'renamed_return' };
  ir.components[1].terminals = { 1: 'renamed_input', 2: 'renamed_output' };
  ir.components[2].terminals = { 1: 'renamed_output', 2: 'renamed_return' };
  ir.components[3].terminals = { 1: 'renamed_output', 2: 'renamed_return' };
  ir.components.reverse();
  assert.equal(compareTerminalReadback(ir, goldenGroups()).matches, true);
});

test('a broken conductor is a mismatch despite identical terminal inventory', () => {
  const groups = goldenGroups();
  groups[1].terminals.pop();
  groups.push({ terminals: [['C1', '1']], referenceGround: false });
  const result = assertMismatch(groups);
  assert.deepEqual(result.missingTerminals, []);
  assert.deepEqual(result.extraTerminals, []);
  assert.ok(result.missingGroups.length > 0);
  assert.ok(result.extraGroups.length > 0);
});

test('a short between two non-ground nets is a mismatch without missing terminals', () => {
  const groups = goldenGroups();
  groups[0].terminals.push(...groups[1].terminals);
  groups.splice(1, 1);
  const result = assertMismatch(groups);
  assert.deepEqual(result.missingTerminals, []);
  assert.deepEqual(result.extraTerminals, []);
  assert.ok(result.missingGroups.length > 0);
  assert.ok(result.extraGroups.length > 0);
});

test('source polarity exchange is not accepted as an equivalent net partition', () => {
  const groups = goldenGroups();
  groups[0].terminals[0] = ['V1', '2'];
  groups[2].terminals[0] = ['V1', '1'];
  const result = assertMismatch(groups);
  assert.deepEqual(result.missingTerminals, []);
  assert.deepEqual(result.extraTerminals, []);
  assert.ok(result.missingGroups.length > 0);
});

test('omitted terminal is reported by its component and terminal identifiers', () => {
  const groups = goldenGroups();
  groups[1].terminals.pop();
  const result = assertMismatch(groups);
  assert.ok(hasTerminal(result.missingTerminals, 'C1', '1'));
  assert.deepEqual(result.extraTerminals, []);
});

test('an unknown component or pin is reported as an extra terminal', () => {
  for (const terminal of [
    ['GHOST', '1'],
    ['R1', '999'],
  ]) {
    const groups = goldenGroups();
    groups[0].terminals.push(terminal);
    const result = assertMismatch(groups);
    assert.ok(hasTerminal(result.extraTerminals, ...terminal));
    assert.deepEqual(result.missingTerminals, []);
  }
});

test('missing and extra terminal diagnostics are both retained', () => {
  const groups = goldenGroups();
  groups[0].terminals[0] = ['OTHER_SOURCE', '+'];
  const result = assertMismatch(groups);
  assert.ok(hasTerminal(result.missingTerminals, 'V1', '1'));
  assert.ok(hasTerminal(result.extraTerminals, 'OTHER_SOURCE', '+'));
});

test('ground reference removal or relocation changes the electrical comparison', () => {
  const removed = goldenGroups();
  removed[2].referenceGround = false;
  const result = assertMismatch(removed);
  assert.deepEqual(result.missingTerminals, []);
  assert.deepEqual(result.extraTerminals, []);
  assert.ok(result.missingGroups.some((group) => group.referenceGround === true));
  assert.ok(result.extraGroups.some((group) => group.referenceGround === false));
  const relocated = goldenGroups();
  relocated[2].referenceGround = false;
  relocated[0].referenceGround = true;
  assertMismatch(relocated);
});

test('empty readback reports all expected terminals and groups missing', () => {
  const result = assertMismatch([]);
  assert.equal(result.missingTerminals.length, 8);
  assert.equal(result.missingGroups.length, 3);
  assert.deepEqual(result.extraTerminals, []);
  assert.deepEqual(result.extraGroups, []);
});

test('comparison leaves both IR and observed groups unchanged', () => {
  const ir = fixture();
  const groups = goldenGroups();
  const beforeIr = structuredClone(ir);
  const beforeGroups = structuredClone(groups);
  compareTerminalReadback(ir, groups);
  assert.deepEqual(ir, beforeIr);
  assert.deepEqual(groups, beforeGroups);
});

for (const [label, mutate] of [
  ['duplicate terminal in one group', (groups) => groups[0].terminals.push(['R1', '1'])],
  ['duplicate terminal across groups', (groups) => groups[1].terminals.push(['R1', '1'])],
  ['empty conductor group', (groups) => groups.push({ terminals: [], referenceGround: false })],
  [
    'missing ground flag',
    (groups) => {
      delete groups[0].referenceGround;
    },
  ],
  [
    'nonboolean ground flag',
    (groups) => {
      groups[0].referenceGround = 'false';
    },
  ],
  [
    'missing terminal collection',
    (groups) => {
      delete groups[0].terminals;
    },
  ],
  [
    'terminal string instead of pair',
    (groups) => {
      groups[0].terminals[0] = 'V1.1';
    },
  ],
  [
    'one-entry terminal pair',
    (groups) => {
      groups[0].terminals[0] = ['V1'];
    },
  ],
  [
    'three-entry terminal pair',
    (groups) => {
      groups[0].terminals[0] = ['V1', '1', 'extra'];
    },
  ],
  [
    'numeric terminal identifier',
    (groups) => {
      groups[0].terminals[0] = ['V1', 1];
    },
  ],
  [
    'empty component identifier',
    (groups) => {
      groups[0].terminals[0] = ['', '1'];
    },
  ],
  [
    'empty terminal identifier',
    (groups) => {
      groups[0].terminals[0] = ['V1', ''];
    },
  ],
]) {
  test(`malformed readback rejects ${label}`, () => {
    const groups = goldenGroups();
    mutate(groups);
    assert.throws(() => compareTerminalReadback(fixture(), groups), codeIs('READBACK_INVALID'));
  });
}

for (const groups of [null, {}, 'groups', [null], [42]]) {
  test(`malformed readback root ${JSON.stringify(groups)} rejects with READBACK_INVALID`, () => {
    assert.throws(() => compareTerminalReadback(fixture(), groups), codeIs('READBACK_INVALID'));
  });
}

test('existing lifecycle validation errors retain their error codes', () => {
  const invalid = fixture();
  invalid.components[0].terminals['1'] = '';
  assert.throws(() => compareTerminalReadback(invalid, goldenGroups()), codeIs('IR_INVALID'));
  const wrongVersion = fixture();
  wrongVersion.ir_version = 'schematic-ir/999';
  assert.throws(
    () => compareTerminalReadback(wrongVersion, goldenGroups()),
    codeIs('IR_VERSION_UNSUPPORTED'),
  );
});

for (const [label, mutate] of [
  [
    'null semantic terminal',
    (ir) => {
      ir.components[0].terminals['1'] = null;
    },
  ],
  [
    'empty semantic terminal mapping',
    (ir) => {
      ir.components[0].terminals = {};
    },
  ],
  [
    'unobserved pin',
    (ir) => {
      ir.components[1].pins_unobserved = ['1'];
    },
  ],
  [
    'unanswered uncertainty',
    (ir) => {
      ir.uncertainties = [{ target: 'R1.1', question: 'connected?' }];
    },
  ],
  [
    'ambiguous observed crossing',
    (ir) => {
      ir.observations.wires = [{ id: 'w1' }, { id: 'w2' }];
      ir.observations.crossings = [
        {
          id: 'x1',
          wire_a: 'w1',
          wire_b: 'w2',
          geometry: 'X',
          dot: 'absent',
          bridge: 'absent',
          resolution: 'ambiguous',
        },
      ];
      ir.uncertainties = [{ target: 'observations.crossings.x1', question: 'connected?' }];
      ir.interpretation.crossing_convention = 'unknown';
      ir.interpretation.convention_verified = false;
    },
  ],
]) {
  test(`unresolved IR rejects ${label} even when supplied readback looks correct`, () => {
    const ir = fixture();
    mutate(ir);
    assert.throws(() => compareTerminalReadback(ir, goldenGroups()), codeIs('READBACK_UNRESOLVED'));
  });
}
