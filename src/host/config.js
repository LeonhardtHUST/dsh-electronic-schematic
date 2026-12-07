/**
 * Plugin configuration and per-job routing snapshots.
 *
 * Persistence is deliberately out of scope: the plugin receives one validated
 * config object from its bundle entry and never writes the profile. Reader
 * settings supplied through `options.config` are job-local, and status reports
 * that plainly.
 */
import { createHash, randomUUID } from 'node:crypto';
import { defaultModelRouting, validateRoutingConfig } from '../core/data.js';
import { ProtocolError } from './protocol.js';

const ROLE_DEFAULTS = Object.freeze({
  reader: {
    enabled: true,
    model: { mode: 'reader_model' },
    thinking: { mode: 'reader_model' },
    preset_id: null,
  },
  crossing_verifier: {
    enabled: true,
    activation: 'when_ambiguous_crossings',
    model: { mode: 'reader_model' },
    thinking: { mode: 'provider_default' },
    preset_id: null,
  },
  topology_auditor: {
    enabled: true,
    activation: 'when_nontrivial_or_export_requested',
    model: { mode: 'follow_main_session' },
    thinking: { mode: 'provider_default' },
    preset_id: null,
  },
  render_author: {
    enabled: true,
    activation: 'drawing_requests',
    model: { mode: 'follow_main_session' },
    thinking: { mode: 'provider_default' },
    preset_id: null,
  },
  render_reviewer: {
    enabled: true,
    activation: 'after_render',
    model: { mode: 'reader_model' },
    thinking: { mode: 'provider_default' },
    preset_id: null,
  },
});

export const DEFAULT_CONFIG = Object.freeze({
  enabled: true,
  activation: 'auto',
  maxImages: 4,
  preset: 'default',
  backend: 'auto',
  diagramContext: 'textbook_concept',
  allowBackendExecution: false,
  // Unix socket of the independent runner. The shared secret is environment-only
  // (`DSH_SCHEMATIC_RUNNER_SECRET`) and is never stored in the profile.
  runnerSocket: '',
  reader: null,
  render: {},
});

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
  'runnerSocket',
]);

const READER_MODES = ['follow_main_session', 'dsh_catalog', 'custom'];
const THINKING_MODES = ['inherit', 'provider_default', 'explicit'];
const BACKENDS = ['auto', 'svg', 'circuitikz', 'schemdraw'];
const DIAGRAM_CONTEXTS = [
  'textbook_concept',
  'digital_logic',
  'analog_analysis',
  'mixed_signal',
  'engineering_schematic',
  'ac_small_signal',
  'spice_simulation',
];

function stringField(value, label) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new ProtocolError('INVALID_REQUEST', `${label} must be a non-empty string`);
  }
  return value;
}

/** Validate only the plugin-owned settings fields; unknown keys are refused. */
export function validateSettingsPatch(patch) {
  if (!isRecord(patch)) throw new ProtocolError('INVALID_REQUEST', 'settings must be an object');
  for (const key of Object.keys(patch)) {
    if (!SETTINGS_FIELDS.includes(key))
      throw new ProtocolError('INVALID_REQUEST', `unknown setting: ${key}`);
  }
  const next = {};
  if (patch.enabled !== undefined) {
    if (typeof patch.enabled !== 'boolean')
      throw new ProtocolError('INVALID_REQUEST', 'enabled must be boolean');
    next.enabled = patch.enabled;
  }
  if (patch.activation !== undefined) {
    if (!['auto', 'explicit', 'always', 'off'].includes(patch.activation)) {
      throw new ProtocolError('INVALID_REQUEST', 'activation must be auto|explicit|always|off');
    }
    next.activation = patch.activation;
  }
  if (patch.preset !== undefined) next.preset = stringField(patch.preset, 'preset');
  if (patch.backend !== undefined) {
    if (!BACKENDS.includes(patch.backend))
      throw new ProtocolError('INVALID_REQUEST', `backend must be one of: ${BACKENDS.join(', ')}`);
    next.backend = patch.backend;
  }
  if (patch.diagramContext !== undefined) {
    if (!DIAGRAM_CONTEXTS.includes(patch.diagramContext)) {
      throw new ProtocolError(
        'INVALID_REQUEST',
        `diagramContext must be one of: ${DIAGRAM_CONTEXTS.join(', ')}`,
      );
    }
    next.diagramContext = patch.diagramContext;
  }
  if (patch.maxImages !== undefined) {
    if (!Number.isInteger(patch.maxImages) || patch.maxImages < 1 || patch.maxImages > 8) {
      throw new ProtocolError('INVALID_REQUEST', 'maxImages must be an integer between 1 and 8');
    }
    next.maxImages = patch.maxImages;
  }
  if (patch.readerMode !== undefined) {
    if (!READER_MODES.includes(patch.readerMode))
      throw new ProtocolError(
        'INVALID_REQUEST',
        `readerMode must be one of: ${READER_MODES.join(', ')}`,
      );
    next.readerMode = patch.readerMode;
  }
  for (const key of [
    'readerCatalogProvider',
    'readerCatalogModel',
    'readerCustomProvider',
    'readerCustomModel',
    'readerEffort',
    'readerPreset',
  ]) {
    if (patch[key] !== undefined && patch[key] !== null && patch[key] !== '') {
      next[key] = stringField(patch[key], key);
    }
  }
  if (patch.readerThinking !== undefined) {
    if (!THINKING_MODES.includes(patch.readerThinking))
      throw new ProtocolError(
        'INVALID_REQUEST',
        `readerThinking must be one of: ${THINKING_MODES.join(', ')}`,
      );
    next.readerThinking = patch.readerThinking;
  }
  if (patch.subagentsEnabled !== undefined) {
    if (typeof patch.subagentsEnabled !== 'boolean')
      throw new ProtocolError('INVALID_REQUEST', 'subagentsEnabled must be boolean');
    next.subagentsEnabled = patch.subagentsEnabled;
  }
  if (patch.allowBackendExecution !== undefined) {
    if (typeof patch.allowBackendExecution !== 'boolean')
      throw new ProtocolError('INVALID_REQUEST', 'allowBackendExecution must be boolean');
    next.allowBackendExecution = patch.allowBackendExecution;
  }
  if (patch.runnerSocket !== undefined) {
    // Path is not a secret; the runner HMAC secret stays in the environment.
    if (typeof patch.runnerSocket !== 'string')
      throw new ProtocolError('INVALID_REQUEST', 'runnerSocket must be a string');
    const socket = patch.runnerSocket.trim();
    if (socket.length > 255 || socket.includes('\u0000'))
      throw new ProtocolError('INVALID_REQUEST', 'runnerSocket is not a valid socket path');
    next.runnerSocket = socket;
  }
  return next;
}

/**
 * Accept both the Client's simple reader selection
 * (`{provider, model, reasoning_effort}`) and an advanced routing patch.
 */
export function adaptReaderConfig(input) {
  if (input === undefined || input === null) return undefined;
  if (!isRecord(input))
    throw new ProtocolError('INVALID_REQUEST', 'reader config must be an object');
  rejectJobSubagents(input);
  if (isRecord(input.reader_model) || input.schema_version !== undefined) {
    return input;
  }
  const provider = input.provider;
  const model = input.model;
  const effort = input.reasoning_effort ?? input.reasoningEffort;
  const hasProvider = typeof provider === 'string' && provider !== '';
  const hasModel = typeof model === 'string' && model !== '';
  if (hasProvider !== hasModel) {
    throw new ProtocolError(
      'INVALID_REQUEST',
      'reader provider and model must be supplied together',
    );
  }
  if (!hasProvider && effort !== undefined) {
    throw new ProtocolError(
      'INVALID_REQUEST',
      'reader reasoning_effort requires provider and model',
    );
  }
  if (!hasProvider) return undefined;
  if (effort !== undefined && (typeof effort !== 'string' || effort === '')) {
    throw new ProtocolError(
      'INVALID_REQUEST',
      'reader reasoning_effort must be a non-empty string',
    );
  }
  return {
    reader_model: {
      mode: 'custom',
      custom_route: { provider, model },
      thinking:
        effort === undefined ? { mode: 'inherit' } : { mode: 'explicit', effort_id: effort },
    },
  };
}

/** Project the flat saved settings back into the plugin config shape. */
export function configFromSettings(base, settings) {
  const reader = {};
  if (settings.readerMode !== undefined) reader.mode = settings.readerMode;
  if (settings.readerCatalogProvider !== undefined || settings.readerCatalogModel !== undefined) {
    reader.catalog_route = {
      provider: settings.readerCatalogProvider ?? '',
      model: settings.readerCatalogModel ?? '',
    };
  }
  if (settings.readerCustomProvider !== undefined || settings.readerCustomModel !== undefined) {
    reader.custom_route = {
      provider: settings.readerCustomProvider ?? '',
      model: settings.readerCustomModel ?? '',
    };
  }
  if (settings.readerThinking !== undefined) {
    reader.thinking = {
      mode: settings.readerThinking,
      ...(settings.readerEffort === undefined ? {} : { effort_id: settings.readerEffort }),
    };
  }
  const subagents = {};
  if (settings.subagentsEnabled !== undefined) subagents.enabled = settings.subagentsEnabled;
  if (settings.readerPreset !== undefined) {
    subagents.roles = { reader: { preset_id: settings.readerPreset } };
  }
  return {
    ...base,
    ...settings,
    ...(Object.keys(reader).length === 0 ? {} : { reader }),
    ...(Object.keys(subagents).length === 0 ? {} : { subagents }),
  };
}

/** Convert the flat saved fields into the routing-config patch core expects. */
export function routingPatchFromFlat(raw) {
  const patch = {};
  const reader = {};
  if (raw.readerMode !== undefined) reader.mode = raw.readerMode;
  // The installed Host schema materializes unspecified text fields as ''.
  // An unused pair is absent; a half-filled pair must still fail core validation.
  const supplied = (value) => value !== undefined && value !== '';
  if (supplied(raw.readerCatalogProvider) || supplied(raw.readerCatalogModel)) {
    reader.catalog_route = {
      provider: raw.readerCatalogProvider ?? '',
      model: raw.readerCatalogModel ?? '',
    };
  }
  if (supplied(raw.readerCustomProvider) || supplied(raw.readerCustomModel)) {
    reader.custom_route = {
      provider: raw.readerCustomProvider ?? '',
      model: raw.readerCustomModel ?? '',
    };
  }
  if (raw.readerThinking !== undefined) {
    reader.thinking = {
      mode: raw.readerThinking,
      ...(supplied(raw.readerEffort) ? { effort_id: raw.readerEffort } : {}),
    };
  }
  if (Object.keys(reader).length > 0) patch.reader_model = reader;
  if (raw.subagentsEnabled !== undefined) patch.subagents = { enabled: raw.subagentsEnabled };
  if (supplied(raw.readerPreset)) {
    patch.subagents = {
      ...patch.subagents,
      roles: { reader: { preset_id: raw.readerPreset } },
    };
  }
  return patch;
}

export function publicSettings(config) {
  const settings = {};
  for (const key of SETTINGS_FIELDS) {
    if (config[key] !== undefined) settings[key] = config[key];
  }
  return settings;
}

export function settingsPersistence(ctx) {
  const editor = typeof ctx.get === 'function' ? ctx.get('configEditor') : undefined;
  return editor && typeof editor.edit === 'function' ? 'profile' : 'job-local';
}

/**
 * Persist plugin-owned settings through the installed config editor.
 * The editor owns profile writes, validation, and reconciliation; this plugin
 * never touches the profile file itself.
 */
export async function saveSettings(ctx, settings) {
  const editor = typeof ctx.get === 'function' ? ctx.get('configEditor') : undefined;
  if (!editor || typeof editor.edit !== 'function') {
    throw new ProtocolError(
      'SETTINGS_UNAVAILABLE',
      'configEditor is not mounted; settings are job-local only',
    );
  }
  const entry = ctx.fiber?.entry;
  if (!entry)
    throw new ProtocolError('SETTINGS_UNAVAILABLE', 'the plugin profile entry is unavailable');
  const validated = validateSettingsPatch(settings);
  await editor.edit(entry, (current) => ({ ...current, ...validated }));
  return validated;
}

/** Copy JSON data and reject values that cannot cross the command boundary. */
export function cloneJson(value, label = 'value') {
  try {
    return structuredClone(value);
  } catch {
    throw new ProtocolError('INVALID_REQUEST', `${label} must contain only JSON data`);
  }
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function mergeRole(base, patch) {
  if (!isRecord(patch)) return base;
  return {
    ...base,
    ...patch,
    model: { ...base.model, ...(isRecord(patch.model) ? patch.model : {}) },
    thinking: { ...base.thinking, ...(isRecord(patch.thinking) ? patch.thinking : {}) },
  };
}

function mergeRouting(base, patch) {
  if (patch === null || patch === undefined) return base;
  if (!isRecord(patch))
    throw new ProtocolError('INVALID_REQUEST', 'reader config must be an object');
  const reader = isRecord(patch.reader_model) ? patch.reader_model : {};
  const subagents = isRecord(patch.subagents) ? patch.subagents : {};
  const patchRoles = isRecord(subagents.roles) ? subagents.roles : {};
  const roles = { ...base.subagents.roles };
  for (const [role, value] of Object.entries(patchRoles)) {
    roles[role] = mergeRole(
      base.subagents.roles?.[role] ??
        ROLE_DEFAULTS[role] ?? {
          enabled: false,
          model: { mode: 'follow_main_session' },
          thinking: { mode: 'provider_default' },
        },
      value,
    );
  }
  return {
    ...base,
    ...(patch.schema_version === undefined ? {} : { schema_version: patch.schema_version }),
    reader_model: {
      ...base.reader_model,
      ...reader,
      thinking: {
        ...base.reader_model.thinking,
        ...(isRecord(reader.thinking) ? reader.thinking : {}),
      },
    },
    subagents: {
      ...base.subagents,
      ...subagents,
      roles,
    },
  };
}

function rejectJobSubagents(jobPatch) {
  if (isRecord(jobPatch) && Object.hasOwn(jobPatch, 'subagents')) {
    throw new ProtocolError(
      'INVALID_REQUEST',
      'subagent settings must come from the host configuration',
    );
  }
}

/**
 * Build the routing configuration for one job.
 * @param {unknown} pluginConfig raw bundle config supplied at activation.
 * @param {unknown} jobPatch optional per-request routing override.
 */
export function routingConfig(pluginConfig, jobPatch) {
  rejectJobSubagents(jobPatch);
  const base = defaultModelRouting();
  let merged = mergeRouting(base, pluginConfig?.reader);
  merged = mergeRouting(merged, jobPatch);
  const validation = validateRoutingConfig(merged);
  if (!validation.valid) {
    throw new ProtocolError(
      'CORE_ERROR',
      `invalid model-routing config: ${validation.errors.join('; ')}`,
    );
  }
  return merged;
}

export function normalizePluginConfig(raw) {
  if (raw === undefined || raw === null) return { ...DEFAULT_CONFIG };
  if (!isRecord(raw)) throw new ProtocolError('CORE_ERROR', 'plugin config must be an object');
  const activation = raw.activation ?? DEFAULT_CONFIG.activation;
  if (!['auto', 'explicit', 'always', 'off'].includes(activation)) {
    throw new ProtocolError('CORE_ERROR', 'activation must be auto|explicit|always|off');
  }
  const maxImages =
    Number.isInteger(raw.maxImages) && raw.maxImages > 0
      ? Math.min(raw.maxImages, 8)
      : DEFAULT_CONFIG.maxImages;
  const fromFlat = routingPatchFromFlat(raw);
  const explicit = isRecord(raw.reader) ? raw.reader : {};
  const readerPatch = { ...fromFlat, ...explicit };
  return {
    ...DEFAULT_CONFIG,
    ...raw,
    enabled: raw.enabled !== false,
    activation,
    maxImages,
    preset: typeof raw.preset === 'string' ? raw.preset : DEFAULT_CONFIG.preset,
    backend: typeof raw.backend === 'string' ? raw.backend : DEFAULT_CONFIG.backend,
    diagramContext:
      typeof raw.diagramContext === 'string' ? raw.diagramContext : DEFAULT_CONFIG.diagramContext,
    allowBackendExecution: raw.allowBackendExecution === true,
    runnerSocket:
      typeof raw.runnerSocket === 'string' ? raw.runnerSocket.trim() : DEFAULT_CONFIG.runnerSocket,
    reader: Object.keys(readerPatch).length === 0 ? null : readerPatch,
    render: isRecord(raw.render) ? raw.render : {},
  };
}

/** Freeze one immutable job view; later config or catalog changes do not affect it. */
export function startJob(config, extra = {}) {
  const snapshot = cloneJson({ ...config, ...extra }, 'job config');
  const hash = createHash('sha256').update(JSON.stringify(snapshot)).digest('hex').slice(0, 16);
  return {
    id: randomUUID(),
    startedAt: new Date().toISOString(),
    configHash: hash,
    config: snapshot,
  };
}

export function settingsView(config) {
  return {
    persistence: 'job-local',
    saved: false,
    activation: config.activation,
    readerConfigured: isRecord(config.reader) || config.reader !== null,
    maxImages: config.maxImages,
    note: 'Reader settings are per-job until a configEditor-backed form is added.',
  };
}
