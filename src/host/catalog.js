/**
 * Live DSH model catalog adapters.
 *
 * The browser-facing `session/modelCatalog` shape is intentionally not the
 * normalized shape the schematic router consumes, and it does not carry input
 * modalities. This module reads the Host services, resolves exact-model
 * metadata, and projects only the fields the protocol needs. It never returns
 * provider objects, credential references, or error payloads from providers.
 */
import { ProtocolError } from './protocol.js';

const CACHE_MS = 20_000;
let cache = null;

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function stringOrUndefined(value) {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function safeEffortIds(model) {
  const efforts = model?.reasoning?.efforts;
  if (!Array.isArray(efforts)) return [];
  const ids = [];
  for (const effort of efforts) {
    const id = typeof effort === 'string' ? effort : effort?.id;
    if (typeof id === 'string' && id.length > 0 && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

function selectionOf(value) {
  if (!isRecord(value)) return null;
  const provider = stringOrUndefined(value.provider);
  const model = stringOrUndefined(value.model);
  if (!provider || !model) return null;
  return {
    provider,
    model,
    ...(stringOrUndefined(value.reasoningEffort) === undefined
      ? {}
      : { reasoningEffort: value.reasoningEffort }),
  };
}

async function resolveModalities(ctx, provider, model, signal) {
  if (typeof ctx.llm?.resolveModelInfo !== 'function') return [];
  try {
    const info = await ctx.llm.resolveModelInfo(provider, model, signal);
    return Array.isArray(info?.inputModalities) ? [...info.inputModalities] : [];
  } catch {
    // A failing exact-model lookup is a capability gap, not a catalog failure.
    return [];
  }
}

async function fromSessionController(ctx, signal) {
  const controller = ctx.sessionController;
  if (typeof controller?.modelCatalog !== 'function') return null;
  let raw;
  try {
    raw = await controller.modelCatalog();
  } catch (error) {
    throw new ProtocolError(
      'CATALOG_UNAVAILABLE',
      `model catalog unavailable: ${error?.message ?? 'unknown error'}`,
    );
  }
  if (!isRecord(raw))
    throw new ProtocolError('CATALOG_UNAVAILABLE', 'model catalog returned no data');
  const providers = [];
  const models = [];
  for (const group of Array.isArray(raw.groups) ? raw.groups : []) {
    if (!isRecord(group) || typeof group.id !== 'string') continue;
    providers.push({ id: group.id, name: stringOrUndefined(group.name) ?? group.id });
    for (const model of Array.isArray(group.models) ? group.models : []) {
      if (!isRecord(model) || typeof model.id !== 'string') continue;
      models.push({
        provider: group.id,
        model: model.id,
        name: stringOrUndefined(model.name) ?? model.id,
        ...(stringOrUndefined(model.description) === undefined
          ? {}
          : { description: model.description }),
        modalities: await resolveModalities(ctx, group.id, model.id, signal),
        reasoning_efforts: safeEffortIds(model),
      });
    }
  }
  const failures = (Array.isArray(raw.failures) ? raw.failures : [])
    .filter((failure) => isRecord(failure))
    .map((failure) => ({
      provider: stringOrUndefined(failure.id) ?? 'unknown',
      name: stringOrUndefined(failure.name) ?? stringOrUndefined(failure.id) ?? 'unknown',
      // Provider error text can carry endpoint detail; it never enters the
      // model-facing catalog. The UI only needs the fact that the group failed.
      message: 'model catalog lookup failed',
    }));
  return {
    main: selectionOf(raw.default),
    providers,
    models,
    failures,
  };
}

async function fromLlmRuntime(ctx, signal) {
  if (typeof ctx.llm?.listProviders !== 'function' || typeof ctx.llm?.listModels !== 'function')
    return null;
  const providers = [];
  const models = [];
  for (const provider of ctx.llm.listProviders()) {
    if (!isRecord(provider) || typeof provider.id !== 'string') continue;
    providers.push({ id: provider.id, name: stringOrUndefined(provider.name) ?? provider.id });
    let list;
    try {
      list = await ctx.llm.listModels(provider.id);
    } catch {
      continue;
    }
    for (const model of Array.isArray(list) ? list : []) {
      if (!isRecord(model) || typeof model.id !== 'string') continue;
      models.push({
        provider: provider.id,
        model: model.id,
        name: stringOrUndefined(model.name) ?? model.id,
        ...(stringOrUndefined(model.description) === undefined
          ? {}
          : { description: model.description }),
        modalities: Array.isArray(model.inputModalities)
          ? [...model.inputModalities]
          : await resolveModalities(ctx, provider.id, model.id, signal),
        reasoning_efforts: [],
      });
    }
  }
  const defaultSelection =
    typeof ctx.agentDefaultModel?.currentSelection === 'function'
      ? selectionOf(ctx.agentDefaultModel.currentSelection())
      : null;
  return {
    main:
      defaultSelection ??
      (models[0] ? { provider: models[0].provider, model: models[0].model } : null),
    providers,
    models,
    failures: [],
  };
}

/**
 * Read and normalize the live catalog. The result is cached briefly because
 * one command may resolve a route and then spawn a child.
 * @param {object} ctx Host context.
 * @param {{ signal?: AbortSignal, force?: boolean }} options
 */
export async function loadCatalog(ctx, { signal, force = false } = {}) {
  if (!force && cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  signal?.throwIfAborted?.();
  let value = await fromSessionController(ctx, signal);
  if (value === null) value = await fromLlmRuntime(ctx, signal);
  if (value === null) {
    throw new ProtocolError('CATALOG_UNAVAILABLE', 'no model catalog service is mounted');
  }
  if (!value.main && value.models.length > 0) {
    value.main = { provider: value.models[0].provider, model: value.models[0].model };
  }
  cache = { at: Date.now(), value };
  return value;
}

export function clearCatalogCache() {
  cache = null;
}

/** Current route for one agent, falling back to the deployment default. */
export function currentSelection(agent, catalog) {
  const selected =
    typeof agent?.model?.current === 'function' ? selectionOf(agent.model.current()) : null;
  return selected ?? catalog?.main ?? null;
}

/** A changed parent cannot safely be used as the source of inherited model options. */
export function assertSelectionUnchanged(agent, initial, code) {
  const current = currentSelection(agent);
  if (
    current?.provider !== initial?.provider ||
    current?.model !== initial?.model ||
    current?.reasoningEffort !== initial?.reasoningEffort
  ) {
    throw new ProtocolError(code, 'The Session model or effort changed; start a new job.');
  }
}

/**
 * Read the Session's recorded subagent model-selection allowlist.
 * @returns {{ known: boolean, routes: Array<{provider:string,model:string}> | null }}
 */
export function readSessionPolicy(agent) {
  const session = agent?.session;
  if (typeof session?.snapshotEvents !== 'function') return { known: false, routes: null };
  let events;
  try {
    events = session.snapshotEvents();
  } catch {
    return { known: false, routes: null };
  }
  if (!Array.isArray(events)) return { known: false, routes: null };
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index];
    if (event?.type !== 'subagent/model-selection-policy') continue;
    const allowed = event?.data?.allowedModels;
    if (!Array.isArray(allowed)) return { known: false, routes: null };
    const routes = [];
    for (const route of allowed) {
      if (!isRecord(route)) continue;
      const provider = stringOrUndefined(route.provider);
      const model = stringOrUndefined(route.model);
      if (provider && model) routes.push({ provider, model });
    }
    return { known: true, routes };
  }
  // No recorded policy: DSH limits explicit selection to the parent route.
  return { known: true, routes: null };
}

/**
 * Apply the same authorization the built-in delegation tool applies. A route
 * equal to the parent route is always allowed; any other route requires a
 * recorded Session allowlist entry. Missing/unreadable policy is a refusal.
 */
export function authorizeRoute({ route, parent, policy }) {
  if (!route?.provider || !route?.model) {
    return { allowed: false, source: 'invalid_route' };
  }
  if (parent && route.provider === parent.provider && route.model === parent.model) {
    return { allowed: true, source: 'parent_route' };
  }
  if (!policy?.known) return { allowed: false, source: 'policy_unavailable' };
  if (policy.routes === null) return { allowed: false, source: 'parent_route_only' };
  const found = policy.routes.some(
    (candidate) => candidate.provider === route.provider && candidate.model === route.model,
  );
  return found
    ? { allowed: true, source: 'session_policy' }
    : { allowed: false, source: 'not_in_session_policy' };
}

/** Public catalog projection: never include provider objects or messages. */
export function publicCatalog(catalog) {
  return {
    main: catalog.main ?? null,
    providers: catalog.providers.map((provider) => ({ id: provider.id, name: provider.name })),
    models: catalog.models.map((model) => ({
      provider: model.provider,
      model: model.model,
      name: model.name,
      ...(model.description === undefined ? {} : { description: model.description }),
      modalities: [...model.modalities],
      reasoning_efforts: [...model.reasoning_efforts],
    })),
    failures: catalog.failures.map((failure) => ({
      provider: failure.provider,
      name: failure.name,
    })),
  };
}
