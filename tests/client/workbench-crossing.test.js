import assert from 'node:assert/strict';
import { readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { isAbsolute, join, relative, sep } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import { createWorkbench } from '../../src/client/workbench.js';
import { readSpec } from '../../src/core/data.js';
import { createOperations as sourceOperations } from '../../src/host/operations.js';

// For an explicit disposable test profile, replay the installed dist bytes and
// actual installed operation facade through an in-memory Remote transport.
// Do not point this at a live profile or an untrusted package.
const installedProfile = process.env.SCHEMATIC_TEST_INSTALLED_PROFILE;
const bundleName = 'dsh-electronic-schematic';
let createOperations = sourceOperations;
let installedClient;
if (installedProfile !== undefined) {
  assert.ok(isAbsolute(installedProfile), 'test profile must be an absolute path');
  const profile = realpathSync(installedProfile);
  const require = createRequire(join(profile, 'package.json'));
  const resolveModule = (specifier) => {
    const path = realpathSync(require.resolve(specifier));
    const fromModules = relative(join(profile, 'node_modules'), path);
    assert.ok(
      fromModules &&
        !isAbsolute(fromModules) &&
        fromModules !== '..' &&
        !fromModules.startsWith(`..${sep}`),
    );
    return path;
  };
  const entry = resolveModule(bundleName);
  const operations = new URL('./src/host/operations.js', pathToFileURL(entry));
  ({ createOperations } = await import(operations.href));
  installedClient = readFileSync(resolveModule(`${bundleName}/client`), 'utf8');
}

function installedPanel(React, execute) {
  let registration;
  const sandbox = {
    window: {
      __ModuleLoader__: {
        load: (value) => {
          registration = value;
        },
      },
    },
    Blob,
    TextEncoder,
  };
  Object.defineProperty(sandbox, 'FileReader', { get: () => globalThis.FileReader });
  runInNewContext(installedClient, sandbox, { filename: 'installed-client.js', timeout: 2000 });
  assert.equal(registration?.id, bundleName);
  const plugin = registration.factory((name) => {
    assert.equal(name, 'react');
    return React;
  });
  let Workbench;
  plugin.apply({
    effect: (callback) => callback(),
    locale: { register: () => () => {}, bind: () => (key) => key },
    slots: {
      inject: (_name, callback) => callback(),
      register(options, component) {
        if (options.name === 'main' && options.key === 'schematic-workbench') Workbench = component;
        return () => {};
      },
    },
    remote: {
      commands: {
        async execute(session, line, uploads) {
          const prefix = '/schematic ';
          assert.ok(line.startsWith(prefix));
          const request = JSON.parse(line.slice(prefix.length));
          const attachments = JSON.parse(JSON.stringify(uploads));
          const data = await execute(session, request, attachments);
          return { ok: true, value: { result: { kind: 'success', text: JSON.stringify(data) } } };
        },
      },
    },
  });
  assert.equal(typeof Workbench, 'function');
  return Workbench;
}

// Runs Client handlers through the real operation facade without a browser, DSH, or a model.
function fixture(name) {
  return JSON.parse(
    readFileSync(new URL(`../../docs/evidence/${name}/reader.ir.json`, import.meta.url), 'utf8'),
  );
}

function panel(intercept = () => undefined) {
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
    execute(session, request, attachments) {
      calls.push({ session, request, attachments });
      const execute = () => host.operate(request, { agent: { id: session } });
      pending = Promise.resolve(intercept(request, execute) ?? execute());
      return pending;
    },
  };
  const Workbench = installedClient
    ? installedPanel(React, commands.execute)
    : createWorkbench({ React, commands }).Workbench;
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
  function change(key, label, value) {
    const input = get(key, label);
    assert.ok(input, label);
    input.props.onChange({ target: { value } });
    render();
  }
  const fill = (label, value) => change('aria-label', label, value);
  const select = (id, value) => change('id', id, value);
  async function click(action) {
    const button = get('data-action', action);
    assert.ok(button && !button.props.disabled, action);
    pending = undefined;
    button.props.onClick();
    assert.ok(pending, action);
    const request = pending;
    render();
    const result = await request;
    if (installedClient) await new Promise((resolve) => setImmediate(resolve));
    render();
    return result;
  }
  const openFile = (label, file) => {
    const input = get('aria-label', label);
    assert.ok(input && !input.props.disabled, label);
    const finished = input.props.onChange({ target: { files: [file], value: 'fixture' } });
    return Promise.resolve(finished).then(render);
  };
  const dropSession = (id) => {
    delete sessions.byId[id];
    render();
  };
  render();
  return {
    calls,
    click,
    fill,
    get,
    select,
    openFile,
    dropSession,
    render,
    editor: () => get('aria-label', 'editor').props.value,
  };
}

function imagePicker(t) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'FileReader');
  Object.defineProperty(globalThis, 'FileReader', {
    configurable: true,
    value: class {
      readAsDataURL(file) {
        const read =
          file.data ??
          file
            .arrayBuffer()
            .then((bytes) => `data:${file.type};base64,${Buffer.from(bytes).toString('base64')}`);
        read.then(
          (value) => {
            this.result = value;
            this.onload();
          },
          (error) => {
            this.error = error;
            this.onerror();
          },
        );
      }
    },
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'FileReader', original);
    else delete globalThis.FileReader;
  });
  return (ui, data = Promise.resolve('data:image/png;base64,AA==')) =>
    ui.openFile('readerAttach', { type: 'image/png', name: 'fixture.png', data });
}

test('structured text preview uses the common Host and only adopts the IR on explicit action', async () => {
  const ui = panel();
  const old = '{"document_id":"preserve-this"}';
  ui.fill('editor', old);
  assert.equal(ui.get('data-action', 'draw_text').props.disabled, true);
  ui.get('data-author-action', 'example').props.onClick();
  ui.render();
  const text = ui.get('aria-label', 'textAuthoringInput').props.value;
  assert.match(text, /^schematic-passive\/1/);
  ui.fill('textAuthoringBackend', 'schemdraw');
  const preview = await ui.click('draw_text');
  assert.equal(preview.ok, true, preview.error?.message);
  assert.equal(preview.data.report.source_execution, 'not-executed');
  assert.deepEqual(ui.calls.at(-1).request, {
    action: 'draw_text',
    options: { text, backend: 'schemdraw' },
  });
  assert.equal(ui.calls.at(-1).attachments?.length ?? 0, 0);
  for (const kind of ['source', 'preview', 'ir']) assert.ok(ui.get('data-download', kind));
  assert.equal(ui.get('data-download', 'artifact'), undefined);
  assert.ok(ui.get('className', 'ses-preview'));
  assert.equal(ui.editor(), old);
  const adopt = () => {
    ui.get('data-author-action', 'adopt').props.onClick();
    ui.render();
  };
  adopt();
  assert.equal(ui.editor(), old);
  ui.get('data-author-action', 'cancel').props.onClick();
  ui.render();
  assert.equal(ui.editor(), old);
  adopt();
  assert.equal(ui.editor(), old);
  adopt();
  assert.deepEqual(JSON.parse(ui.editor()), preview.data.ir);
  assert.equal(ui.calls.length, 1);
  ui.fill('textAuthoringBackend', 'svg');
  assert.equal(ui.get('data-author-action', 'adopt'), undefined);
  assert.equal(ui.get('data-download', 'source'), undefined);
});

test('failed or stale structured text receipts cannot replace editor contents', async () => {
  const gate = Promise.withResolvers();
  const ui = panel(({ action, options }, execute) =>
    action === 'draw_text' && options.text.startsWith('schematic-passive/1')
      ? gate.promise.then(execute)
      : undefined,
  );
  const old = '{"document_id":"preserve-this"}';
  ui.fill('editor', old);
  ui.fill('textAuthoringInput', '中'.repeat(6000));
  assert.equal(ui.get('data-action', 'draw_text').props.disabled, true);
  assert.equal(ui.calls.length, 0);
  ui.fill('textAuthoringInput', 'unstructured prose');
  assert.equal((await ui.click('draw_text')).error.code, 'PASSIVE_TEXT_UNSUPPORTED');
  assert.equal(ui.editor(), old);
  assert.equal(ui.get('data-author-action', 'adopt'), undefined);
  ui.fill(
    'textAuthoringInput',
    readFileSync(new URL('../fixtures/rlc-series-parallel.txt', import.meta.url), 'utf8'),
  );
  const preview = ui.click('draw_text');
  ui.dropSession('first');
  gate.resolve();
  assert.equal((await preview).ok, true);
  assert.equal(ui.editor(), old);
  assert.equal(ui.get('data-author-action', 'adopt'), undefined);
  assert.equal(ui.get('aria-label', 'textAuthoringInput').props.value, '');
});

function localReviewPng() {
  return new Blob(
    [
      readFileSync(
        new URL('../../docs/evidence/reader-ambiguous-crossing/input.png', import.meta.url),
      ),
    ],
    { type: 'image/png' },
  );
}

async function startCrossingReview(ui) {
  const fixture = readSpec('examples/ambiguous-crossing.ir.json');
  ui.fill('editor', fixture);
  assert.equal((await ui.click('validate')).data.valid, true);
  ui.fill('crossingId', 'x1');
}

test('the local comparison gives a zoomable preview but does not become evidence or an attachment', async (t) => {
  imagePicker(t);
  const ui = panel();
  await startCrossingReview(ui);
  const editor = ui.editor();
  const png = localReviewPng();
  await ui.openFile('crossingReviewImage', png);
  const preview = ui.get('data-scale', 'fit');
  assert.ok(preview);
  const image = Buffer.from(await png.arrayBuffer()).toString('base64');
  assert.equal(preview.props.src, `data:image/png;base64,${image}`);
  ui.get('data-review-image-action', 'scale').props.onClick();
  ui.render();
  assert.equal(ui.get('data-scale', 'native').props.src, preview.props.src);
  assert.equal(ui.editor(), editor);
  assert.equal(ui.get('data-action', 'confirm_crossing').props.disabled, true);
  assert.deepEqual(
    ui.calls.map(({ request }) => request.action),
    ['validate'],
  );
  ui.fill('crossingResolution', 'disconnected');
  ui.fill(
    'crossingNote',
    'Synthetic evidence for the test only; not a judgment of the comparison image.',
  );
  const accepted = await ui.click('confirm_crossing');
  assert.equal(accepted.ok, true, accepted.error?.message);
  assert.equal(ui.calls.at(-1).attachments?.length ?? 0, 0);
  assert.ok(!JSON.stringify(ui.calls).includes(image));
  assert.equal(ui.get('data-scale', 'native'), undefined);
  ui.fill('readerPrompt', 'test reader independence');
  ui.get('data-action', 'reader').props.onClick();
  ui.render();
  assert.ok(!ui.calls.some(({ request }) => request.action === 'reader'));
});

test('malformed and late local images cannot revive a review after a session change', async (t) => {
  imagePicker(t);
  const ui = panel();
  await startCrossingReview(ui);
  await ui.openFile('crossingReviewImage', new Blob(['<svg/>'], { type: 'image/png' }));
  assert.ok(ui.get('role', 'alert'));
  assert.equal(ui.get('data-scale', 'fit'), undefined);
  const wait = Promise.withResolvers();
  const png = localReviewPng();
  const opening = ui.openFile('crossingReviewImage', {
    size: png.size,
    arrayBuffer: () => wait.promise,
  });
  ui.fill('session', 'second');
  ui.fill('session', 'first');
  await startCrossingReview(ui);
  wait.resolve(await png.arrayBuffer());
  await opening;
  assert.equal(ui.get('data-scale', 'fit'), undefined);
  assert.equal(ui.get('data-review-image-action', 'clear'), undefined);
});

for (const target of ['pending import', 'removed session']) {
  test(`late Reader output cannot overwrite a ${target}`, async (t) => {
    const pick = imagePicker(t);
    const reply = Promise.withResolvers();
    const ui = panel(({ action }) => (action === 'reader' ? reply.promise : undefined));
    const edited = '{"document_id":"keep-this-editor-draft"}';
    ui.fill('editor', edited);
    await pick(ui);
    ui.fill('readerPrompt', 'fixture');
    const next = Promise.withResolvers();
    const newer = '{"document_id":"new-editor-draft"}';
    const pendingImport =
      target === 'pending import'
        ? ui.openFile('importFile', { text: () => next.promise })
        : undefined;
    const reading = ui.click('reader');
    assert.equal(ui.calls.at(-1).attachments[0].data, 'AA==');
    if (pendingImport) {
      next.resolve(newer);
      await pendingImport;
    } else ui.dropSession('first');
    reply.resolve({ ok: true, data: { ir: { document_id: 'late-reader-output' } } });
    await reading;
    assert.equal(ui.editor(), pendingImport ? newer : edited);
    assert.equal(ui.get('data-reader-outcome', 'provisional'), undefined);
    assert.equal(ui.get('data-action', 'reader').props.disabled, false);
  });
}

test('old file picks cannot carry image bytes or IR text into another session', async (t) => {
  const pick = imagePicker(t);
  const ui = panel(() => assert.fail('Must not submit an attachment to a different session'));
  const edited = '{"document_id":"keep"}';
  ui.fill('editor', edited);
  const first = Promise.withResolvers();
  const opening = pick(ui, first.promise);
  ui.fill('session', 'second');
  first.resolve('data:image/png;base64,AA==');
  await opening;
  ui.fill('readerPrompt', 'fixture');
  ui.get('data-action', 'reader').props.onClick();
  assert.deepEqual(ui.calls, []);
  const text = Promise.withResolvers();
  const importing = ui.openFile('importFile', { text: () => text.promise });
  ui.fill('session', 'first');
  ui.fill('session', 'second');
  text.resolve('{"document_id":"old-file"}');
  await importing;
  assert.equal(ui.editor(), edited);
});

test('a successful late Host crossing revision cannot replace a newly imported draft', async () => {
  const gate = Promise.withResolvers();
  const ui = panel(({ action }, execute) =>
    action === 'confirm_crossing' ? gate.promise.then(execute) : undefined,
  );
  const demo = JSON.parse(readSpec('examples/ambiguous-crossing.ir.json'));
  ui.fill('editor', JSON.stringify(demo));
  assert.equal((await ui.click('validate')).data.valid, true);
  ui.fill('crossingId', 'x1');
  ui.fill('crossingResolution', 'disconnected');
  ui.fill('crossingNote', 'Synthetic independent evidence for this test only.');
  const source = Promise.withResolvers();
  const importing = ui.openFile('importFile', { text: () => source.promise });
  const confirming = ui.click('confirm_crossing');
  const newer = JSON.stringify({ ...demo, document_id: 'new-draft' });
  source.resolve(newer);
  await importing;
  gate.resolve();
  const reply = await confirming;
  assert.equal(reply.ok, true, reply.error?.message);
  assert.equal(reply.data.revision, 1);
  assert.equal(ui.editor(), newer);
  assert.equal(ui.get('className', 'ses-result'), undefined);
  assert.equal(ui.get('data-action', 'confirm_crossing'), undefined);
});

test('a no-diagram response is distinguished from provisional IR and keeps the existing editor draft', async (t) => {
  const pick = imagePicker(t);
  const ui = panel(({ action }) =>
    action === 'reader' ? { ok: true, data: { noDiagram: true, reason: 'fixture' } } : undefined,
  );
  const edited = '{"document_id":"older-draft"}';
  ui.fill('editor', edited);
  ui.fill('readerPrompt', 'fixture');
  await pick(ui);
  await ui.click('reader');
  assert.equal(ui.editor(), edited);
  assert.ok(ui.get('data-reader-outcome', 'no-diagram'));
  assert.equal(ui.get('data-reader-outcome', 'provisional'), undefined);
});

test('workbench sends render-only candidate overrides and restoring Inherit removes them', async () => {
  const ui = panel();
  const original = readFileSync(
    new URL('../fixtures/mixed-gates.ir.json', import.meta.url),
    'utf8',
  );
  ui.fill('editor', original);
  ui.select('ses-logic-style-category', 'iec');
  ui.select('ses-logic-style-or', 'ieee');
  const mixed = await ui.click('render');
  assert.equal(mixed.ok, true);
  assert.deepEqual(
    mixed.data.report.components.slice(0, 2).map(({ logic_shape }) => logic_shape),
    ['rectangular', 'distinctive-shape'],
  );
  assert.equal(mixed.data.report.claim_strict_compliance, false);
  assert.equal(ui.calls.at(-1).request.options.category_overrides.logic_basic.system, 'IEC');
  assert.equal(
    ui.calls.at(-1).request.options.component_overrides['logic_basic.or'].system,
    'IEEE',
  );
  assert.equal(ui.editor(), original, 'render does not replace editable input');
  const validated = await ui.click('validate');
  assert.equal(validated.ok, true);
  assert.equal(ui.calls.at(-1).request.options?.category_overrides, undefined);
  assert.equal(ui.calls.at(-1).request.options?.component_overrides, undefined);
  const { revision_state, ...validatedIr } = JSON.parse(ui.editor());
  assert.deepEqual(validatedIr, JSON.parse(original));
  assert.deepEqual(revision_state.history, []);
  ui.select('ses-logic-style-or', '');
  ui.select('ses-logic-style-category', '');
  const inherited = await ui.click('render');
  assert.equal(inherited.ok, true);
  assert.equal(inherited.data.report.components[0].logic_shape, 'distinctive-shape');
  assert.equal(inherited.data.report.topology_fingerprint, mixed.data.report.topology_fingerprint);
  assert.equal(ui.calls.at(-1).request.options?.component_overrides, undefined);
  assert.equal(ui.calls.at(-1).request.options?.category_overrides, undefined);
});

test('workbench applies and clears an AND/OR instance choice through the common Host render action', async () => {
  const ui = panel();
  const ir = JSON.parse(
    readFileSync(new URL('../fixtures/mixed-gates.ir.json', import.meta.url), 'utf8'),
  );
  ir.components.push({ ...structuredClone(ir.components[0]), id: 'U3', type: 'logic.and' });
  const text = JSON.stringify(ir);
  ui.fill('editor', text);
  const ref = ui.get('id', 'ses-logic-instance-ref');
  assert.deepEqual(
    Array.from(ref.children[1], (item) => item.props.value),
    ['U1', 'U2', 'U3'],
  );
  ui.select('ses-logic-style-category', 'gbt');
  ui.select('ses-logic-style-and', 'ieee');
  ui.select('ses-logic-instance-ref', 'U3');
  ui.select('ses-logic-instance-style', 'iec');
  const changed = await ui.click('render');
  assert.equal(changed.ok, true, changed.error?.message);
  assert.deepEqual(Object.keys(ui.calls.at(-1).request.options.symbol_instance_overrides), ['U3']);
  assert.deepEqual(
    changed.data.report.components.map(({ id, symbol_origin, symbol_override_scope }) => [
      id,
      symbol_origin.system,
      symbol_override_scope ?? null,
    ]),
    [
      ['U1', 'IEEE', null],
      ['U2', 'GB/T', null],
      ['R1', 'GB/T', null],
      ['U3', 'IEC', 'instance'],
    ],
  );
  assert.equal(ui.editor(), text);
  ui.select('ses-logic-instance-ref', 'U1');
  ui.select('ses-logic-instance-style', 'gbt');
  ui.select('ses-logic-instance-ref', 'U3');
  assert.equal(ui.get('id', 'ses-logic-instance-style').props.value, 'iec');
  ui.select('ses-logic-instance-style', '');
  const inherited = await ui.click('render');
  assert.equal(inherited.ok, true);
  assert.deepEqual(Object.keys(ui.calls.at(-1).request.options.symbol_instance_overrides), ['U1']);
  assert.equal(
    inherited.data.report.components.find(({ id }) => id === 'U3').symbol_origin.system,
    'IEEE',
  );
  assert.equal(
    inherited.data.report.topology_fingerprint,
    changed.data.report.topology_fingerprint,
  );
});

test('instance choices cannot cross IR edits, successful validation, or Session changes', async () => {
  const ui = panel();
  const text = readFileSync(new URL('../fixtures/mixed-gates.ir.json', import.meta.url), 'utf8');
  ui.fill('editor', text);
  function choose() {
    ui.select('ses-logic-instance-ref', 'U1');
    ui.select('ses-logic-instance-style', 'iec');
  }
  choose();
  ui.fill('editor', `${text}\n`);
  ui.fill('editor', text);
  assert.equal(ui.get('id', 'ses-logic-instance-style'), undefined);
  assert.equal((await ui.click('render')).ok, true);
  assert.equal(ui.calls.at(-1).request.options?.symbol_instance_overrides, undefined);
  choose();
  assert.equal((await ui.click('validate')).ok, true);
  assert.equal(ui.calls.at(-1).request.options?.symbol_instance_overrides, undefined);
  assert.equal(ui.get('id', 'ses-logic-instance-style'), undefined);
  choose();
  ui.fill('session', 'second');
  ui.fill('session', 'first');
  assert.equal((await ui.click('render')).ok, true);
  assert.equal(ui.calls.at(-1).request.options?.symbol_instance_overrides, undefined);
});

test('workbench hides instance choices for ambiguous identity or unsupported IR', () => {
  const ui = panel();
  for (const components of [
    [
      { id: 'U1', type: 'logic.and' },
      { id: 'U1', type: 'passive.resistor' },
    ],
    [{ id: 'R1', type: 'passive.resistor' }],
    [{ id: '__proto__', type: 'logic.or' }],
  ]) {
    ui.fill('editor', JSON.stringify({ components }));
    assert.equal(ui.get('id', 'ses-logic-instance-ref'), undefined);
  }
});

test('workbench previews archived photo switches without resolving crossings or exporting SPICE', async () => {
  const ui = panel();
  const photo = fixture('reader-photo');
  ui.fill('editor', JSON.stringify(photo));
  assert.equal(ui.get('aria-label', 'crossingId'), undefined);
  const validation = await ui.click('validate');
  assert.equal(validation.data.valid, true);
  const candidates = ui.get('aria-label', 'crossingId');
  assert.deepEqual(
    Array.from(candidates.children[1], ({ props }) => props.value),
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

test('workbench shows the real Reader run2 review questions and redraws without confirming them', async () => {
  const read = (name) =>
    readFileSync(new URL(`../../docs/evidence/reader-photo-run2/${name}`, import.meta.url), 'utf8');
  const {
    data: { ir },
  } = JSON.parse(read('result.json'));
  const ui = panel();
  ui.fill('editor', JSON.stringify(ir));
  const validation = await ui.click('validate');
  assert.equal(validation.data.valid, true);
  const select = ui.get('aria-label', 'crossingId');
  assert.deepEqual(
    Array.from(select.children[1], ({ props }) => props.value),
    ['X1', 'X2'],
  );

  for (const [id, question, evidence] of [
    [
      'X1',
      /dashed stroke W7 connect to the top lead W2/,
      /full dashed stroke at higher resolution/,
    ],
    ['X2', /Is that an electrical junction/, /wider view showing where W7 comes from/],
  ]) {
    ui.fill('crossingId', id);
    const shown = JSON.stringify(ui.get('className', 'ses-crossing-evidence'));
    assert.match(shown, question);
    assert.match(shown, evidence);
    assert.equal(ui.get('aria-label', 'crossingResolution').props.value, '');
    assert.equal(ui.get('data-action', 'confirm_crossing').props.disabled, true);
  }

  const rendered = await ui.click('render');
  assert.equal(rendered.ok, true, rendered.error?.message);
  const historical = read('preview.svg');
  // X2 was archived with generic X strokes even though Reader recorded `other`.
  // Assert exactly their removal and the explanatory label; all other bytes stay fixed.
  const oldStrokes =
    '<g aria-label="X2: ambiguous"><line x1="305" y1="767" x2="395" y2="767" /><line x1="350" y1="737" x2="350" y2="797" />';
  const oldStatus = '<text x="420" y="772" stroke="none" font-size="12">UNRESOLVED</text>';
  assert.ok(historical.includes(oldStrokes) && historical.includes(oldStatus));
  const expected = historical
    .replace(oldStrokes, '<g aria-label="X2: ambiguous">')
    .replace(oldStatus, oldStatus.replace('UNRESOLVED', 'UNRESOLVED: other'));
  assert.equal(`${rendered.data.svg}\n`, expected);
  assert.equal(rendered.data.report.topology_fingerprint, validation.data.topology_fingerprint);
  assert.equal(
    ui.get('className', 'ses-preview').props.src,
    `data:image/svg+xml;charset=utf-8,${encodeURIComponent(rendered.data.svg)}`,
  );
  assert.deepEqual(rendered.data.report.unresolved_crossings, ['X1', 'X2']);
  const netlist = await ui.click('netlist');
  assert.equal(netlist.ok, false);
  assert.match(netlist.error.message, /unresolved crossings: X1, X2/);
  const { revision_state, ...retained } = JSON.parse(ui.editor());
  assert.equal(revision_state.revision, 0);
  assert.deepEqual(retained, ir);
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
