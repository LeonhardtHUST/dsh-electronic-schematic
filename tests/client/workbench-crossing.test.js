import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createWorkbench } from '../../src/client/workbench.js';
import { readSpec } from '../../src/core/data.js';
import { createOperations } from '../../src/host/operations.js';

// Runs Client handlers through the real operation facade without a browser, DSH, or a model.
function fixture(name) {
  return JSON.parse(
    readFileSync(new URL(`../../docs/evidence/${name}/reader.ir.json`, import.meta.url), 'utf8'),
  );
}

function panel() {
  let cursor = 0;
  let dirty = false;
  let effects;
  const hooks = [];
  const React = {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
    useState(initial) {
      const index = cursor++;
      if (!(index in hooks)) hooks[index] = initial;
      return [
        hooks[index],
        (action) => {
          const next = typeof action === 'function' ? action(hooks[index]) : action;
          if (!Object.is(hooks[index], next)) dirty = true;
          hooks[index] = next;
        },
      ];
    },
    useEffect(effect, deps) {
      const index = cursor++;
      const prev = hooks[index];
      if (!prev || deps.some((value, position) => !Object.is(value, prev[position]))) {
        hooks[index] = deps;
        effects.push(effect);
      }
    },
    useMemo: (callback) => callback(),
    useCallback(callback, deps) {
      const index = cursor++;
      const prev = hooks[index];
      if (!prev || deps.some((value, position) => !Object.is(value, prev.deps[position]))) {
        hooks[index] = { callback, deps };
      }
      return hooks[index].callback;
    },
    useRef(initial) {
      const index = cursor++;
      return (hooks[index] ??= { current: initial });
    },
  };
  const host = createOperations({ ctx: {}, readConfig: () => ({}), active: new Set() });
  const calls = [];
  let pending;
  const commands = {
    execute(session, request) {
      calls.push({ session, request });
      pending = host.operate(request, { agent: { id: session } });
      return pending;
    },
  };
  const { Workbench } = createWorkbench({ React, commands });
  const sessions = { byId: { first: { title: 'First' }, second: { title: 'Second' } } };
  let tree;
  function render() {
    for (let i = 0; i < 8; i++) {
      cursor = 0;
      dirty = false;
      effects = [];
      tree = Workbench({ useSessions: () => sessions });
      for (const run of effects) run();
      if (!dirty) return;
    }
    assert.fail('Workbench did not settle');
  }
  function* nodes(value) {
    if (Array.isArray(value)) {
      for (const item of value) yield* nodes(item);
    } else if (value?.type) {
      yield value;
      yield* nodes(value.children);
    }
  }
  function get(key, value) {
    return [...nodes(tree)].find(({ props }) => props[key] === value);
  }
  function fill(label, value) {
    const input = get('aria-label', label);
    assert.ok(input, label);
    input.props.onChange({ target: { value } });
    render();
  }
  async function click(action) {
    const button = get('data-action', action);
    assert.ok(button && !button.props.disabled, action);
    pending = undefined;
    button.props.onClick();
    assert.ok(pending, action);
    const result = await pending;
    render();
    return result;
  }
  render();
  return { calls, click, fill, get, editor: () => get('aria-label', 'editor').props.value };
}

test('workbench previews archived photo switches without resolving crossings or exporting SPICE', async () => {
  const ui = panel();
  const photo = fixture('reader-photo');
  ui.fill('editor', JSON.stringify(photo));
  assert.equal(ui.get('aria-label', 'crossingId'), undefined);
  const validation = await ui.click('validate');
  assert.equal(validation.data.valid, true);
  const candidates = ui.get('aria-label', 'crossingId');
  assert.deepEqual(
    candidates.children[1].map(({ props }) => props.value),
    ['X1', 'X2'],
  );
  ui.fill('crossingId', 'X1');
  assert.equal(ui.get('aria-label', 'crossingResolution').props.value, '');
  assert.equal(ui.get('data-action', 'confirm_crossing').props.disabled, true);
  const evidence = JSON.stringify(ui.get('className', 'ses-crossing-evidence'));
  assert.match(evidence, /169\.4, 24/);
  assert.match(evidence, /W2 \/ W7/);
  assert.match(evidence, /suggested|crossingResolvingEvidence/i);
  assert.match(evidence, /1600x1200 source/);
  ui.fill('crossingNote', 'This review found no independent evidence.');
  assert.equal(ui.get('data-action', 'confirm_crossing').props.disabled, true);
  const rendered = await ui.click('render');
  assert.equal(rendered.ok, true, rendered.error?.message);
  const preview = ui.get('className', 'ses-preview');
  assert.equal(
    preview?.props.src,
    `data:image/svg+xml;charset=utf-8,${encodeURIComponent(rendered.data.svg)}`,
  );
  assert.match(rendered.data.svg, /UNRESOLVED CONNECTIVITY/);
  assert.deepEqual(rendered.data.report.unresolved_crossings, ['X1', 'X2']);
  assert.deepEqual(
    rendered.data.report.components.map(({ id, switch_state, symbol_origin }) => [
      id,
      switch_state,
      symbol_origin.audit,
    ]),
    [
      ['SW1', 'open', 'not-registered'],
      ['SW2', 'open', 'not-registered'],
    ],
  );
  assert.equal(rendered.data.report.topology_fingerprint, validation.data.topology_fingerprint);
  const result = JSON.parse(ui.get('className', 'ses-result').children[0]);
  assert.ok(result.warnings.some((warning) => /UNRESOLVED connectivity/.test(warning)));
  assert.ok(result.warnings.some((warning) => /candidate symbols/i.test(warning)));
  assert.equal(ui.get('data-action', 'confirm_crossing').props.disabled, true);
  const netlist = await ui.click('netlist');
  assert.equal(netlist.ok, false);
  assert.match(netlist.error.message, /unresolved crossings: X1, X2/);
  const { revision_state, ...retained } = JSON.parse(ui.editor());
  assert.equal(revision_state.revision, 0);
  assert.deepEqual(retained, photo);
  assert.deepEqual(
    ui.calls.map(({ request }) => request.action),
    ['validate', 'render', 'netlist'],
  );
});

test('workbench redraws an archived RLC without inventing a crossing or unlocking export', async () => {
  const ui = panel();
  const rlc = fixture('reader-rlc');
  ui.fill('editor', JSON.stringify(rlc));
  const validated = await ui.click('validate');
  assert.equal(validated.data.valid, true);
  assert.equal(ui.get('aria-label', 'crossingId'), undefined);
  assert.equal(ui.get('data-action', 'confirm_crossing'), undefined);
  const redrawn = await ui.click('render');
  assert.equal(redrawn.ok, true, redrawn.error?.message);
  assert.match(redrawn.data.svg, /UNRESOLVED CONNECTIVITY/);
  assert.match(redrawn.data.svg, /data-component="V1"/);
  assert.equal(redrawn.data.report.topology_fingerprint, validated.data.topology_fingerprint);
  assert.match(
    (await ui.click('netlist')).error.message,
    /verified\/author-confirmed connectivity/,
  );
});

test('workbench resets decisions across revisions and sessions, then routes an explicit review to Host', async () => {
  const ui = panel();
  const demo = JSON.parse(readSpec('examples/ambiguous-crossing.ir.json'));
  ui.fill('editor', JSON.stringify(demo));
  assert.equal((await ui.click('validate')).data.valid, true);
  ui.fill('crossingId', 'x1');
  ui.fill('crossingResolution', 'disconnected');
  ui.fill('crossingNote', 'Synthetic test evidence, not real image evidence.');
  assert.equal(ui.get('data-action', 'confirm_crossing').props.disabled, false);
  ui.fill('session', 'second');
  assert.equal(ui.get('data-action', 'confirm_crossing'), undefined);
  ui.fill('session', 'first');
  assert.equal(ui.get('data-action', 'confirm_crossing'), undefined);
  assert.equal((await ui.click('validate')).data.valid, true);
  ui.fill('crossingId', 'x1');
  assert.equal(ui.get('aria-label', 'crossingResolution').props.value, '');
  assert.equal(ui.get('aria-label', 'crossingNote').props.value, '');
  ui.fill('editor', `${ui.editor()}\n`);
  assert.equal(ui.get('data-action', 'confirm_crossing'), undefined);
  const nextValidation = await ui.click('validate');
  ui.fill('crossingId', 'x1');
  ui.fill('crossingResolution', 'disconnected');
  const note = 'Synthetic test evidence, not real image evidence.';
  ui.fill('crossingNote', note);
  const confirmation = await ui.click('confirm_crossing');
  assert.equal(confirmation.ok, true, confirmation.error?.message);
  assert.equal(confirmation.data.revision, 1);
  assert.equal(confirmation.data.history[0].previousHash, nextValidation.data.revision_state.hash);
  assert.equal(confirmation.data.history[0].note, note);
  assert.equal(confirmation.data.ir.read_status, demo.read_status);
  assert.equal(
    confirmation.data.ir.observations.crossings[0].dot,
    demo.observations.crossings[0].dot,
  );
  assert.equal(ui.get('data-action', 'confirm_crossing'), undefined);
  const redrawn = await ui.click('render');
  assert.equal(redrawn.ok, true, redrawn.error?.message);
  assert.match(redrawn.data.svg, /x1: disconnected/);
  assert.match(
    (await ui.click('netlist')).error.message,
    /verified\/author-confirmed connectivity/,
  );
});
