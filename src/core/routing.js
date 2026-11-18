import { assertSafeData, has, requireRecord, validateRoutingConfig } from './data.js';
export class ModelRouteError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ModelRouteError';
  }
}
function requireRoute(route) {
  if (
    !route ||
    typeof route.provider !== 'string' ||
    !route.provider ||
    typeof route.model !== 'string' ||
    !route.model
  )
    throw new ModelRouteError('Selection requires registered DSH provider and model');
  return route;
}
function routeForMode(spec, main) {
  if (spec.mode === 'follow_main_session') return [requireRoute(main), 'main_session'];
  if (spec.mode === 'dsh_catalog') return [requireRoute(spec.catalog_route ?? spec), 'dsh_catalog'];
  if (spec.mode === 'custom')
    return [requireRoute(spec.custom_route ?? spec), 'custom_registered_route'];
  throw new ModelRouteError(`Unsupported mode ${spec.mode}`);
}
function lookup(catalog, route) {
  const matches = catalog.filter(
    (item) => item.provider === route.provider && item.model === route.model,
  );
  if (matches.length !== 1)
    throw new ModelRouteError(
      `Model route not uniquely registered in DSH: ${route.provider}/${route.model}`,
    );
  return matches[0];
}
function resolve(
  selected,
  source,
  thinking,
  { main, catalog, needs_image, fallback, on_missing = 'fail' },
) {
  let info = lookup(catalog, selected);
  let image_capable = Array.isArray(info.modalities) && info.modalities.includes('image');
  if (needs_image && !image_capable) {
    if (fallback) {
      selected = requireRoute(fallback);
      info = lookup(catalog, selected);
      image_capable = Array.isArray(info.modalities) && info.modalities.includes('image');
      source = 'explicit_user_fallback';
    }
    if (!image_capable)
      throw new ModelRouteError(
        `Image capability not declared for ${selected.provider}/${selected.model}`,
      );
  }
  let reasoning_effort = null,
    reasoning_source = 'provider_default';
  const mode = thinking.mode ?? 'provider_default';
  if (mode === 'inherit') {
    reasoning_effort = main.reasoningEffort ?? null;
    if (reasoning_effort !== null) reasoning_source = 'main_session';
  } else if (mode === 'explicit') {
    if (typeof thinking.effort_id !== 'string' || !thinking.effort_id)
      throw new ModelRouteError('Explicit effort requires a nonempty effort_id');
    reasoning_effort = thinking.effort_id;
    reasoning_source = 'explicit';
  } else if (mode !== 'provider_default')
    throw new ModelRouteError(`Unsupported thinking mode ${mode}`);
  if (
    reasoning_effort !== null &&
    (!Array.isArray(info.reasoning_efforts) || !info.reasoning_efforts.includes(reasoning_effort))
  ) {
    if (on_missing === 'provider_default') {
      reasoning_effort = null;
      reasoning_source = 'provider_default_after_unsupported_effort';
    } else
      throw new ModelRouteError(
        `Reasoning effort ${reasoning_effort} is not advertised by ${selected.provider}/${selected.model}`,
      );
  }
  return Object.freeze({
    provider: selected.provider,
    model: selected.model,
    reasoning_effort,
    reasoning_source,
    image_capable,
    selection_source: source,
  });
}
function validateInputs(config, main, catalog) {
  const result = validateRoutingConfig(config);
  if (!result.valid)
    throw new ModelRouteError(`Invalid model-routing config: ${result.errors.join('; ')}`);
  requireRecord(main, 'main session');
  assertSafeData(catalog);
  if (!Array.isArray(catalog)) throw new ModelRouteError('catalog must be an array');
  for (const item of catalog) {
    requireRecord(item, 'catalog model');
    requireRoute(item);
  }
}
export function resolveReader(config, { main, catalog }) {
  validateInputs(config, main, catalog);
  const reader = config.reader_model;
  const [selected, source] = routeForMode(reader, main);
  return resolve(selected, source, reader.thinking, {
    main,
    catalog,
    needs_image: reader.require_image_modality !== false,
    fallback:
      reader.missing_image_capability === 'explicit_fallback' ? reader.fallback_route : null,
    on_missing: reader.on_missing_reasoning_effort,
  });
}
export function resolveRole(config, role, { main, catalog }) {
  validateInputs(config, main, catalog);
  const roles = config.subagents.roles;
  if (typeof role !== 'string' || !has(roles, role))
    throw new ModelRouteError(`Unknown role ${role}`);
  const spec = roles[role],
    reader = config.reader_model;
  if (!spec.enabled) throw new ModelRouteError(`Role disabled: ${role}`);
  let [selected, source] = routeForMode(
    spec.model.mode === 'reader_model' ? reader : spec.model,
    main,
  );
  if (spec.model.mode === 'reader_model') source = `reader_model:${source}`;
  const thinking = spec.thinking.mode === 'reader_model' ? reader.thinking : spec.thinking;
  return resolve(selected, source, thinking, {
    main,
    catalog,
    needs_image: ['reader', 'crossing_verifier', 'render_reviewer'].includes(role),
    fallback:
      role === 'reader' && reader.missing_image_capability === 'explicit_fallback'
        ? reader.fallback_route
        : null,
    on_missing: reader.on_missing_reasoning_effort,
  });
}
export function asAgentOptions(route) {
  return {
    provider: route.provider,
    model: route.model,
    ...(route.reasoning_effort === null ? {} : { reasoningEffort: route.reasoning_effort }),
  };
}
