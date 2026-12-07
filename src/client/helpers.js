/**
 * Pure helpers for the schematic workbench client bundle.
 *
 * Everything here is dependency-free so it can be unit tested with node:test
 * and reused by the React view. No DOM, no Harness imports.
 */

import {
  LOGIC_CATEGORY,
  LOGIC_GATE_TYPES,
  LOGIC_STYLES,
  canonicalLogicType,
} from '../core/logic-styles.js';

/** Client bundle id, matching the package name and the loader factory id. */
export const CLIENT_ID = 'dsh-electronic-schematic';

/** Sidebar panel id; identical to the main slot key. */
export const PANEL_ID = 'schematic-workbench';

/** Locale namespace registered by the client bundle. */
export const LOCALE_NS = 'schematic-workbench';

/** Actions accepted by the Host `/schematic` command. */
export const ACTIONS = Object.freeze([
  'status',
  'activate',
  'deactivate',
  'examples',
  'settings',
  'save_settings',
  'validate',
  'report',
  'components_csv',
  'erc',
  'simulate',
  'simulate_execute',
  'preset',
  'power',
  'catalog',
  'route',
  'netlist',
  'render',
  'render_execute',
  'confirm_crossing',
  'confirm_execution',
  'role',
  'reader',
]);

/** Build the user-only confirmation from an explicit review note and revision. */
export function buildCrossingConfirmation(state, draft) {
  if (!Number.isSafeInteger(state?.revision) || typeof state?.hash !== 'string')
    return { ok: false, code: 'IR_REVISION_REQUIRED' };
  const crossingId = typeof draft?.crossingId === 'string' ? draft.crossingId.trim() : '';
  const note = typeof draft?.note === 'string' ? draft.note.trim() : '';
  if (!crossingId || !note || !['connected', 'disconnected'].includes(draft.resolution))
    return { ok: false, code: 'IR_EVIDENCE_REQUIRED' };
  return {
    ok: true,
    value: {
      crossingId,
      resolution: draft.resolution,
      note,
      evidence: { kind: 'user-confirmation', note },
      expectedRevision: state.revision,
      expectedHash: state.hash,
    },
  };
}

/** Actions whose request must carry an IR document. */
export const IR_ACTIONS = Object.freeze([
  'validate',
  'report',
  'components_csv',
  'erc',
  'analyze',
  'netlist',
  'render',
  'render_execute',
  'confirm_execution',
  'simulate',
  'simulate_execute',
]);

/** Image media types accepted by the command attachment contract. */
export const IMAGE_MEDIA_TYPES = Object.freeze([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

/** Flat settings fields accepted by `settings` / `save_settings`. */
export const SETTINGS_FIELDS = Object.freeze([
  'enabled',
  'activation',
  'preset',
  'backend',
  'diagramContext',
  'maxImages',
  'readerMode',
  'readerCatalogProvider',
  'readerCatalogModel',
  'readerCustomProvider',
  'readerCustomModel',
  'readerThinking',
  'readerEffort',
  'readerPreset',
  'subagentsEnabled',
  'allowBackendExecution',
]);

/** Fixed subagent roles exposed by the Host `role` action. */
export const ROLE_NAMES = Object.freeze([
  'crossing_verifier',
  'topology_auditor',
  'render_author',
  'render_reviewer',
]);

/** Roles whose proposal needs an image attachment. */
export const ROLE_IMAGE_ROLES = Object.freeze(['crossing_verifier', 'render_reviewer']);

export const ACTIVATION_VALUES = Object.freeze(['auto', 'explicit', 'always', 'off']);
export const BACKEND_VALUES = Object.freeze(['auto', 'svg', 'circuitikz', 'schemdraw']);
export const READER_MODE_VALUES = Object.freeze(['follow_main_session', 'dsh_catalog', 'custom']);
export const READER_THINKING_VALUES = Object.freeze(['inherit', 'provider_default', 'explicit']);
export const PRESET_NAMES = Object.freeze([
  'gbt-strict',
  'iec-standard',
  'ieee-classic',
  'default',
  'custom',
  'legacy-textbook',
]);

/** Power presentation diagram contexts from the v0.4 registry. */
export const POWER_CONTEXTS = Object.freeze([
  'textbook_concept',
  'digital_logic',
  'analog_analysis',
  'mixed_signal',
  'spice_simulation',
  'engineering_schematic',
  'ac_small_signal',
]);

/** Power presentation override switches and their accepted values. */
export const POWER_OVERRIDES = Object.freeze({
  supply_pins: ['auto', 'show', 'hide'],
  supply_rails: ['auto', 'show', 'hide'],
  ground_references: ['auto', 'show', 'hide'],
  power_domain_labels: ['auto', 'show', 'hide'],
  reference_voltage_pins: ['auto', 'show', 'hide'],
  external_pullups: ['auto', 'show', 'hide-with-note'],
  hidden_power_annotation: ['auto', 'show', 'hide'],
  shared_power_unit: ['auto', 'inline', 'separate'],
});

const DATA_URL_PREFIX = /^data:([\w./+-]+);base64,/u;
const BASE64_BODY = /^[A-Za-z0-9+/]+={0,2}$/u;
const EXTENSION_MEDIA_TYPES = Object.freeze({
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
});

/**
 * Build the slash-command line for one request.
 * @param {Record<string, unknown>} request - JSON request body.
 * @returns {string} `/schematic ` plus compact JSON.
 */
export function buildSchematicLine(request) {
  return `/schematic ${JSON.stringify(request)}`;
}

/**
 * Assemble a request body, omitting keys the caller did not supply.
 * @param {object} input
 * @param {string} input.action - one of ACTIONS.
 * @param {unknown} [input.ir] - schematic IR document.
 * @param {Record<string, unknown>} [input.options] - action options.
 * @param {string} [input.prompt] - Reader prompt.
 * @returns {Record<string, unknown>} request body.
 */
export function buildSchematicRequest({ action, ir, options, prompt } = {}) {
  const request = { action };
  if (ir !== undefined) request.ir = ir;
  if (options !== undefined) request.options = options;
  if (prompt !== undefined) request.prompt = prompt;
  return request;
}

/**
 * Parse the IR textarea into a document.
 * @param {string} text
 * @returns {{ok: true, ir: object} | {ok: false, error: {code: string, message: string}}}
 */
export function parseIrText(text) {
  if (typeof text !== 'string' || text.trim() === '') {
    return fail('IR_EMPTY', 'IR JSON is empty');
  }
  let value;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return fail('IR_INVALID_JSON', `IR JSON is not valid JSON: ${String(error.message ?? error)}`);
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return fail('IR_NOT_OBJECT', 'IR JSON must be a JSON object');
  }
  return { ok: true, ir: value };
}

function fail(code, message) {
  return { ok: false, error: { code, message } };
}

/**
 * Remove an optional `data:<mime>;base64,` prefix and return the payload.
 * @param {string} value
 * @returns {{mediaType: string | undefined, base64: string}}
 */
export function stripDataUrlPrefix(value) {
  const text = typeof value === 'string' ? value.trim() : '';
  const match = DATA_URL_PREFIX.exec(text);
  if (match === null) return { mediaType: undefined, base64: text };
  return { mediaType: match[1], base64: text.slice(match[0].length) };
}

/**
 * Detect an image media type from a file name.
 * @param {string} fileName
 * @returns {string | undefined}
 */
export function mediaTypeForFileName(fileName) {
  const match = /\.([A-Za-z0-9]+)$/u.exec(String(fileName ?? ''));
  if (match === null) return undefined;
  return EXTENSION_MEDIA_TYPES[match[1].toLowerCase()];
}

/**
 * Build one command image attachment for the Reader action.
 * @param {object} input
 * @param {string} input.base64 - canonical base64 or a data URL.
 * @param {string} [input.mediaType] - declared media type.
 * @param {string} [input.name] - display name, never a path.
 * @returns {{ok: true, attachment: {type: 'image', mediaType: string, data: string, name?: string}}
 *   | {ok: false, error: {code: string, message: string}}}
 */
export function normalizeImageAttachment({ base64, mediaType, name } = {}) {
  const stripped = stripDataUrlPrefix(base64);
  const declared = mediaType ?? stripped.mediaType;
  if (stripped.base64 === '') return fail('IMAGE_EMPTY', 'Image data is empty');
  if (declared === undefined) {
    return fail('IMAGE_TYPE_UNKNOWN', 'Image media type is unknown; pass mediaType or a data URL');
  }
  if (!IMAGE_MEDIA_TYPES.includes(declared)) {
    return fail('IMAGE_TYPE_UNSUPPORTED', `Image media type ${declared} is not accepted`);
  }
  if (stripped.mediaType !== undefined && stripped.mediaType !== declared) {
    return fail(
      'IMAGE_TYPE_MISMATCH',
      `Declared media type ${declared} does not match the data URL ${stripped.mediaType}`,
    );
  }
  if (!BASE64_BODY.test(stripped.base64)) {
    return fail('IMAGE_NOT_BASE64', 'Image data is not canonical base64');
  }
  const attachment = { type: 'image', mediaType: declared, data: stripped.base64 };
  if (typeof name === 'string' && name !== '') attachment.name = name;
  return { ok: true, attachment };
}

/**
 * Unwrap the command Remote envelope and the stable JSON text payload.
 * @param {unknown} remote - value returned by `ctx.remote.commands.execute`.
 * @returns {{ok: true, data: unknown, commandId?: string}
 *   | {ok: false, error: {code: string, message: string}}}
 */
export function unwrapRemoteResult(remote) {
  if (remote === null || typeof remote !== 'object') {
    return fail('REMOTE_UNAVAILABLE', 'The command Remote is unavailable');
  }
  if (remote.ok === false) {
    const error = remote.error ?? {};
    return fail(
      String(error.code ?? 'REMOTE_REJECTED'),
      String(error.message ?? 'The command Remote rejected the request'),
    );
  }
  const value = remote.value;
  if (value === null || typeof value !== 'object') {
    return fail('EMPTY_RESULT', 'The command returned no result');
  }
  const result = value.result;
  if (result === null || typeof result !== 'object') {
    return fail('EMPTY_RESULT', 'The command returned no result');
  }
  if (result.kind === 'error') {
    return fail('COMMAND_ERROR', String(result.text ?? 'The command failed'));
  }
  if (typeof result.text !== 'string' || result.text === '') {
    return fail('EMPTY_RESULT', 'The command returned no text payload');
  }
  let payload;
  try {
    payload = JSON.parse(result.text);
  } catch (error) {
    return fail(
      'INVALID_JSON',
      `Command payload is not valid JSON: ${String(error.message ?? error)}`,
    );
  }
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
    return fail('INVALID_PAYLOAD', 'Command payload must be a JSON object');
  }
  if (payload.ok === true) {
    const data = payload.data === undefined ? {} : payload.data;
    return {
      ok: true,
      data,
      ...(typeof value.commandId === 'string' ? { commandId: value.commandId } : {}),
    };
  }
  const error = payload.error ?? {};
  return fail(String(error.code ?? 'UNKNOWN_ERROR'), String(error.message ?? 'The command failed'));
}

const RENDER_MIME_TYPES = Object.freeze({
  svg: 'image/svg+xml',
  pdf: 'application/pdf',
  png: 'image/png',
});
const RENDER_BACKENDS = Object.freeze({
  circuitikz: { sourceFormat: 'tex', formats: ['pdf', 'svg', 'png'] },
  schemdraw: { sourceFormat: 'py', formats: ['svg', 'png'] },
});
const MAX_RENDER_ARTIFACT_BYTES = 8 * 1024 * 1024;
const MAX_RENDER_SOURCE_BYTES = 1_000_000;

// Structural export eligibility only; no digest or provenance verification.
function receiptDownload(data) {
  const { source, source_bytes, version, sha256, source_sha256 } = data;
  const hash = (value) =>
    typeof value === 'string' && value.length === 64 && /^[a-f0-9]{64}$/.test(value);
  if (
    typeof source !== 'string' ||
    source.length > MAX_RENDER_SOURCE_BYTES ||
    typeof source.isWellFormed !== 'function' ||
    !source.isWellFormed() ||
    !Number.isSafeInteger(source_bytes) ||
    source_bytes < 1 ||
    source_bytes > MAX_RENDER_SOURCE_BYTES ||
    new TextEncoder().encode(source).length !== source_bytes ||
    typeof version !== 'string' ||
    !version.length ||
    version !== version.trim() ||
    version.length > 200 ||
    !hash(sha256) ||
    !hash(source_sha256)
  )
    return undefined;
  const receipt = Object.fromEntries(
    [
      'backend',
      'format',
      'source_format',
      'source_execution',
      'version',
      'bytes',
      'source_bytes',
      'sha256',
      'source_sha256',
      'source',
      'artifact_base64',
    ].map((key) => [key, data[key]]),
  );
  return {
    kind: 'receipt',
    filename: 'execution-data.json',
    mimeType: 'application/json',
    text: JSON.stringify(receipt, null, 2),
  };
}

function sourceDownload(source, format) {
  if (typeof source !== 'string' || source.trim() === '' || !['tex', 'py'].includes(format))
    return undefined;
  return { kind: 'source', filename: `schematic.${format}`, mimeType: 'text/plain', text: source };
}

export function authoredIrText(data) {
  const ir = data?.ir;
  if (
    ir?.ir_version !== 'schematic-ir/1.0' ||
    ir?.read_status !== 'born-digital' ||
    ir?.source?.kind !== 'text'
  )
    return undefined;
  return JSON.stringify(ir, null, 2);
}

/** List downloads for one Host result without executing or displaying backend output. */
export function resultDownloads(action, data) {
  if (data === null || typeof data !== 'object') return [];
  if (action === 'render' || action === 'draw_text') {
    const preview =
      typeof data.svg === 'string' && data.svg.trim() !== ''
        ? { kind: 'preview', filename: 'schematic.svg', mimeType: 'image/svg+xml', text: data.svg }
        : undefined;
    const ir = action === 'draw_text' ? authoredIrText(data) : undefined;
    return [
      preview,
      sourceDownload(data.source, data.format),
      ir === undefined
        ? undefined
        : {
            kind: 'ir',
            filename: 'schematic.ir.json',
            mimeType: 'application/json',
            text: ir,
          },
    ].filter(Boolean);
  }
  if (action === 'render_execute') {
    const { backend, format, source_format, artifact_base64, bytes } = data;
    const spec =
      typeof backend === 'string' && Object.hasOwn(RENDER_BACKENDS, backend)
        ? RENDER_BACKENDS[backend]
        : undefined;
    if (
      data.source_execution !== 'executed' ||
      !spec?.formats.includes(format) ||
      spec.sourceFormat !== source_format ||
      !Number.isSafeInteger(bytes) ||
      bytes < 1 ||
      bytes > MAX_RENDER_ARTIFACT_BYTES ||
      typeof artifact_base64 !== 'string' ||
      artifact_base64.length !== 4 * Math.ceil(bytes / 3)
    )
      return [];
    const source = sourceDownload(data.source, source_format);
    if (!source) return [];
    try {
      const raw = atob(artifact_base64);
      if (raw.length !== bytes || btoa(raw) !== artifact_base64) return [];
      return [
        {
          kind: 'artifact',
          filename: `schematic-rendered.${format}`,
          mimeType: RENDER_MIME_TYPES[format],
          bytes: Uint8Array.from(raw, (char) => char.charCodeAt(0)),
        },
        source,
        receiptDownload(data),
      ].filter(Boolean);
    } catch {
      return [];
    }
  }
  const result = resultDownload(action, data);
  return result ? [{ kind: 'result', ...result }] : [];
}

/**
 * Extract a downloadable artifact from an action result.
 * @param {string} action
 * @param {unknown} data
 * @returns {{filename: string, mimeType: string, text: string} | undefined}
 */
export function resultDownload(action, data) {
  if (data === null || typeof data !== 'object') return undefined;
  if (action === 'components_csv') {
    return typeof data.csv === 'string' && data.csv.length > 0
      ? { filename: 'components.csv', mimeType: 'text/csv;charset=utf-8', text: data.csv }
      : undefined;
  }
  if (action === 'report' && data !== null) {
    return {
      filename: 'validation-report.json',
      mimeType: 'application/json',
      text: JSON.stringify(data, null, 2),
    };
  }
  if (action === 'erc' && data !== null) {
    return {
      filename: 'erc-report.json',
      mimeType: 'application/json',
      text: JSON.stringify(data, null, 2),
    };
  }
  if (action === 'render' && typeof data.svg === 'string' && data.svg !== '') {
    return { filename: 'schematic.svg', mimeType: 'image/svg+xml', text: data.svg };
  }
  if (action === 'render' && typeof data.source === 'string' && data.source !== '') {
    const format = typeof data.format === 'string' ? data.format : 'txt';
    const extension = format === 'spice' || format === 'cir' ? 'cir' : format;
    return { filename: `schematic.${extension}`, mimeType: 'text/plain', text: data.source };
  }
  if (action === 'simulate' && typeof data.netlist === 'string') {
    return {
      filename: 'simulation-request.json',
      mimeType: 'application/json',
      text: JSON.stringify(data, null, 2),
    };
  }
  if (action === 'netlist' && typeof data.netlist === 'string') {
    return { filename: 'schematic.cir', mimeType: 'text/plain', text: data.netlist };
  }
  if (action === 'reader' && data.ir !== undefined) {
    return {
      filename: 'schematic.ir.json',
      mimeType: 'application/json',
      text: JSON.stringify(data.ir, null, 2),
    };
  }
  if (action === 'examples' && Array.isArray(data.examples)) {
    return {
      filename: 'examples.json',
      mimeType: 'application/json',
      text: JSON.stringify(data.examples, null, 2),
    };
  }
  return {
    filename: `${action}.json`,
    mimeType: 'application/json',
    text: JSON.stringify(data, null, 2),
  };
}

/**
 * Build the `preset` action options from the settings form.
 * @param {{preset?: string, includePreset?: boolean}} settings
 * @returns {Record<string, unknown> | undefined}
 */
export function buildPresetOptions(settings = {}) {
  const options = {};
  if (typeof settings.preset === 'string' && settings.preset !== '') {
    options.preset = settings.preset;
  }
  if (typeof settings.includePreset === 'boolean') options.includePreset = settings.includePreset;
  return Object.keys(options).length === 0 ? undefined : options;
}

/**
 * Build the `power` action options from the settings form.
 * @param {object} settings
 * @param {string} [settings.context]
 * @param {Record<string, string>} [settings.overrides] - only non-"auto" switches are sent.
 * @param {unknown} [settings.ir]
 * @returns {Record<string, unknown> | undefined}
 */
export function buildPowerOptions(settings = {}) {
  const options = {};
  if (typeof settings.context === 'string' && settings.context !== '') {
    options.context = settings.context;
  }
  const overrides = {};
  for (const [key, value] of Object.entries(settings.overrides ?? {})) {
    if (!(key in POWER_OVERRIDES) || value === undefined || value === 'auto') continue;
    if (!POWER_OVERRIDES[key].includes(value)) continue;
    overrides[key] = value;
  }
  if (Object.keys(overrides).length > 0) options.overrides = overrides;
  if (settings.ir !== undefined) options.ir = settings.ir;
  return Object.keys(options).length === 0 ? undefined : options;
}

/**
 * Build the `render` powerPresentation object the Host normalizes.
 * @param {object} settings
 * @param {string} [settings.context]
 * @param {Record<string, string>} [settings.overrides]
 * @returns {Record<string, unknown> | undefined}
 */
export function buildPowerPresentation(settings = {}) {
  const presentation = {};
  if (typeof settings.context === 'string' && settings.context !== '') {
    presentation.diagram_context = settings.context;
  }
  const overrides = {};
  for (const [key, value] of Object.entries(settings.overrides ?? {})) {
    if (!(key in POWER_OVERRIDES) || value === undefined || value === 'auto') continue;
    if (!POWER_OVERRIDES[key].includes(value)) continue;
    overrides[key] = value;
  }
  if (Object.keys(overrides).length > 0) presentation.user_settings = overrides;
  return Object.keys(presentation).length === 0 ? undefined : presentation;
}

/** List eligible references for the UI only; the Host validates the full IR. */
export function logicInstanceIds(irText) {
  // Do not parse an unbounded editor draft on every keystroke.
  if (typeof irText !== 'string' || irText.length > 1024 * 1024) return [];
  const parsed = parseIrText(irText);
  const components = parsed.ok ? parsed.ir.components : undefined;
  if (!Array.isArray(components) || components.length > 100) return [];
  const seen = new Set();
  const ids = [];
  for (const component of components) {
    const id = component?.id;
    if (
      typeof id !== 'string' ||
      !id.trim() ||
      seen.has(id) ||
      ['__proto__', 'constructor', 'prototype'].includes(id)
    )
      return [];
    seen.add(id);
    if (LOGIC_GATE_TYPES.includes(canonicalLogicType(component.type))) ids.push(id);
  }
  return ids;
}

/**
 * Build the `render` action options from the settings form.
 * @param {object} settings
 * @param {string} [settings.preset]
 * @param {string} [settings.backend]
 * @param {Record<string, unknown>} [settings.powerPresentation]
 * @param {{category?: string, and?: string, or?: string}} [settings.logicStyles]
 * @param {Map<string, string>} [settings.logicInstanceStyles]
 * @param {string[]} [settings.logicInstanceIds]
 * @returns {Record<string, unknown> | undefined}
 */
export function buildRenderOptions(settings = {}) {
  const options = {};
  if (typeof settings.preset === 'string' && settings.preset !== '')
    options.preset = settings.preset;
  if (typeof settings.backend === 'string' && settings.backend !== '') {
    options.backend = settings.backend;
  }
  if (settings.powerPresentation !== undefined) {
    options.powerPresentation = settings.powerPresentation;
  }
  const choices = settings.logicStyles ?? {};
  const mapping = (key) => (Object.hasOwn(LOGIC_STYLES, key) ? LOGIC_STYLES[key] : undefined);
  const category = mapping(choices.category);
  if (category) options.category_overrides = { [LOGIC_CATEGORY]: category };
  const components = Object.fromEntries(
    ['and', 'or'].flatMap((gate) => {
      const choice = mapping(choices[gate]);
      return choice ? [[`${LOGIC_CATEGORY}.${gate}`, choice]] : [];
    }),
  );
  if (Object.keys(components).length) options.component_overrides = components;
  const instances = Object.fromEntries(
    (settings.logicInstanceIds ?? []).flatMap((id) => {
      const choice = mapping(settings.logicInstanceStyles?.get(id));
      return choice ? [[id, choice]] : [];
    }),
  );
  if (Object.keys(instances).length) options.symbol_instance_overrides = instances;
  return Object.keys(options).length === 0 ? undefined : options;
}

/**
 * Read the one-time execution grant returned by `confirm_execution`.
 *
 * The grant is opaque to the client: the whole object is sent back as
 * `options.grant`, never rebuilt from individual fields. Only the facts the
 * dialog has to display are validated here; the Host owns signing and replay.
 * @param {unknown} data - `confirm_execution` result data.
 * @returns {{ok: true, grant: object, backend: string, source_sha256: string,
 *   topology_fingerprint: string, expires_at: number}
 *   | {ok: false, error: {code: string, message: string}}}
 */
export function readExecutionGrant(data) {
  const grant = data?.grant;
  if (grant === null || typeof grant !== 'object' || Array.isArray(grant)) {
    return fail('EXECUTION_GRANT_INVALID', 'The Host did not return an execution grant');
  }
  const text = (name) => {
    const value = grant[name];
    return typeof value === 'string' && value.trim() !== '' ? value : undefined;
  };
  for (const [name, label] of [
    ['token', 'token'],
    ['backend', 'backend'],
    ['source_sha256', 'source digest'],
    ['topology_fingerprint', 'topology fingerprint'],
  ]) {
    if (text(name) === undefined) {
      return fail('EXECUTION_GRANT_INVALID', `The execution grant has no ${label}`);
    }
  }
  const expiresAt = grant.expires_at;
  if (!Number.isFinite(expiresAt) || expiresAt <= 0) {
    return fail('EXECUTION_GRANT_INVALID', 'The execution grant has no valid expiry');
  }
  return {
    ok: true,
    grant,
    backend: text('backend'),
    source_sha256: text('source_sha256'),
    topology_fingerprint: text('topology_fingerprint'),
    expires_at: expiresAt,
  };
}

/**
 * Build the user-only `confirm_execution` request for the current IR.
 * @param {{ir?: unknown, options?: Record<string, unknown>}} input
 * @returns {{ok: true, options: Record<string, unknown> | undefined, request: Record<string, unknown>}
 *   | {ok: false, error: {code: string, message: string}}}
 */
export function buildExecutionConfirmRequest({ ir, options } = {}) {
  if (ir === null || typeof ir !== 'object' || Array.isArray(ir)) {
    return fail('INVALID_REQUEST', 'An IR document is required to confirm backend execution');
  }
  return {
    ok: true,
    options,
    request: buildSchematicRequest({ action: 'confirm_execution', ir, options }),
  };
}

/**
 * Build the `render_execute` request that carries the whole confirmed grant.
 * @param {{ir?: unknown, options?: Record<string, unknown>, grant?: unknown}} input
 * @returns {{ok: true, request: Record<string, unknown>}
 *   | {ok: false, error: {code: string, message: string}}}
 */
export function buildExecutionRenderRequest({ ir, options, grant } = {}) {
  if (ir === null || typeof ir !== 'object' || Array.isArray(ir)) {
    return fail('INVALID_REQUEST', 'An IR document is required for backend execution');
  }
  const read = readExecutionGrant({ grant });
  if (!read.ok) return read;
  const base =
    options !== null && typeof options === 'object' && !Array.isArray(options) ? options : {};
  return {
    ok: true,
    request: buildSchematicRequest({
      action: 'render_execute',
      ir,
      options: { ...base, grant: read.grant },
    }),
  };
}

/**
 * Fail closed: a grant without a usable expiry counts as expired.
 * @param {{expires_at?: unknown} | null | undefined} grant
 * @param {number} [now]
 * @returns {boolean}
 */
export function executionGrantExpired(grant, now = Date.now()) {
  const expiresAt = grant?.expires_at;
  return !Number.isFinite(expiresAt) || expiresAt <= now;
}

/**
 * Stable UTC rendering of the grant expiry for the confirmation dialog.
 * @param {unknown} expiresAt - epoch milliseconds.
 * @returns {string}
 */
export function executionExpiryText(expiresAt) {
  if (!Number.isFinite(expiresAt)) return '';
  const date = new Date(expiresAt);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString();
}

/**
 * Build the `reader` action options from the settings form.
 * @param {object} settings
 * @param {string} [settings.goal]
 * @param {{provider?: string, model?: string, reasoningEffort?: string}} [settings.config]
 * @param {number} [settings.maxImages]
 * @returns {Record<string, unknown>}
 */
export function buildReaderOptions(settings = {}) {
  const options = {};
  if (typeof settings.goal === 'string' && settings.goal !== '') options.goal = settings.goal;
  const config = {};
  const input = settings.config ?? {};
  if (typeof input.provider === 'string' && input.provider !== '') config.provider = input.provider;
  if (typeof input.model === 'string' && input.model !== '') config.model = input.model;
  if (typeof input.reasoningEffort === 'string' && input.reasoningEffort !== '') {
    config.reasoning_effort = input.reasoningEffort;
  }
  if (Object.keys(config).length > 0) options.config = config;
  if (Number.isInteger(settings.maxImages) && settings.maxImages > 0) {
    options.maxImages = settings.maxImages;
  }
  return options;
}

/**
 * Build the `save_settings` options from the flat settings form.
 * @param {Record<string, unknown>} settings - flat fields keyed by SETTINGS_FIELDS.
 * @returns {{settings: Record<string, unknown>}}
 */
export function buildSaveSettingsOptions(settings = {}) {
  const clean = {};
  for (const field of SETTINGS_FIELDS) {
    const value = settings[field];
    if (value === undefined || value === '') continue;
    if (field === 'maxImages') {
      const number = Number(value);
      if (Number.isInteger(number) && number >= 1) clean.maxImages = number;
      continue;
    }
    if (typeof value === 'boolean' || typeof value === 'string') clean[field] = value;
  }
  return { settings: clean };
}

/**
 * Read the flat settings map from a `settings` action result.
 * @param {unknown} data
 * @returns {Record<string, unknown>}
 */
export function settingsConfigOf(data) {
  if (data === null || typeof data !== 'object') return {};
  return data.config !== null && typeof data.config === 'object' ? data.config : {};
}

/**
 * Build the `role` action options.
 * @param {object} input
 * @param {string} input.role
 * @param {string} [input.goal]
 * @param {unknown} [input.ir]
 * @param {number} [input.maxImages]
 * @returns {Record<string, unknown> | undefined}
 */
export function buildRoleOptions({ role, goal, ir, maxImages } = {}) {
  if (typeof role !== 'string' || role === '') return undefined;
  const options = { role };
  if (typeof goal === 'string' && goal !== '') options.goal = goal;
  if (ir !== undefined) options.ir = ir;
  if (Number.isInteger(maxImages) && maxImages > 0) options.maxImages = maxImages;
  return options;
}

/**
 * Split the comma-separated subagent field.
 * @param {string} text
 * @returns {string[]}
 */
export function parseSubagentIds(text) {
  if (typeof text !== 'string') return [];
  const seen = new Set();
  const ids = [];
  for (const part of text.split(',')) {
    const id = part.trim();
    if (id === '' || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

/**
 * Pick the session rows shown in the session selector.
 * @param {unknown} listState - `useSessions` snapshot.
 * @returns {{id: string, title: string, running: boolean, main: boolean}[]}
 */
export function pickSessionRows(listState) {
  if (listState === null || typeof listState !== 'object') return [];
  const byId = listState.byId;
  const ids = Array.isArray(listState.ids) ? listState.ids : Object.keys(byId ?? {});
  const rows = [];
  for (const id of ids) {
    const row = byId?.[id];
    if (row === null || typeof row !== 'object') continue;
    rows.push({
      id: String(row.id ?? id),
      title: typeof row.title === 'string' && row.title !== '' ? row.title : String(row.id ?? id),
      running: row.running === true,
      main: (row.retainedBy?.mainView ?? 0) > 0,
    });
  }
  return rows;
}

/**
 * Choose the default session: the session retained by the main view, else the first row.
 * @param {{id: string, main?: boolean}[]} rows
 * @returns {string | undefined}
 */
export function pickDefaultSessionId(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return undefined;
  return (rows.find((row) => row.main === true) ?? rows[0]).id;
}

/**
 * Human-readable one-line summary of a successful action result.
 * @param {string} action
 * @param {unknown} data
 * @returns {string}
 */
export function summarizeResult(action, data) {
  if (data === null || typeof data !== 'object') return 'OK';
  if (action === 'validate') {
    return data.valid === true ? 'valid' : 'invalid';
  }
  if (action === 'netlist') return typeof data.netlist === 'string' ? 'netlist' : 'OK';
  if (action === 'render')
    return typeof data.format === 'string' ? `rendered ${data.format}` : 'rendered';
  if (action === 'reader') {
    const status = data.ir?.read_status ?? 'provisional';
    return `reader result (${String(status)})`;
  }
  if (action === 'status') {
    return data.active === true ? 'active' : 'inactive';
  }
  return 'OK';
}
