"""Offline model route resolver for dsh-schematic, not a live DSH adapter.

Pass a normalized DSH catalog snapshot of {provider, model, modalities,
reasoning_efforts}; the Host integration must obtain this from the real session
model catalog and preserve the provider's own model IDs / effort spellings.
"""
from __future__ import annotations

from copy import deepcopy
from dataclasses import dataclass
from typing import Any, Mapping


class ModelRouteError(ValueError):
    """Configuration cannot be resolved safely against the current catalog."""


@dataclass(frozen=True)
class ResolvedRoute:
    provider: str
    model: str
    reasoning_effort: str | None
    reasoning_source: str
    image_capable: bool
    selection_source: str

    def as_agent_options(self) -> dict[str, str]:
        result = {'provider': self.provider, 'model': self.model}
        if self.reasoning_effort is not None:
            result['reasoningEffort'] = self.reasoning_effort
        return result


def _catalog_lookup(catalog: list[dict[str, Any]], provider: str, model: str) -> dict[str, Any]:
    matches = [item for item in catalog if item.get('provider') == provider and item.get('model') == model]
    if len(matches) != 1:
        raise ModelRouteError(f"Model route not uniquely registered in DSH: {provider}/{model}")
    return matches[0]


def _route_for_mode(mode: str, *, main: Mapping[str, Any], reader: Mapping[str, Any], spec: Mapping[str, Any]) -> tuple[Mapping[str, Any], str]:
    if mode == 'reader_model':
        return _route_for_mode(reader['mode'], main=main, reader=reader, spec={})
    if mode == 'follow_main_session':
        return main, 'main_session'
    if mode == 'dsh_catalog':
        route = spec.get('catalog_route') if spec.get('catalog_route') is not None else spec
        return _require_route(route), 'dsh_catalog'
    if mode == 'custom':
        route = spec.get('custom_route') if spec.get('custom_route') is not None else spec
        return _require_route(route), 'custom_registered_route'
    raise ModelRouteError(f'Unsupported mode {mode!r}')


def _require_route(route: Any) -> Mapping[str, Any]:
    if not isinstance(route, Mapping) or not route.get('provider') or not route.get('model'):
        raise ModelRouteError('Selection requires registered DSH provider and model')
    return route


def _resolve_effort(
    thinking: Mapping[str, Any], *, main: Mapping[str, Any], route: Mapping[str, Any], model_info: Mapping[str, Any],
    on_missing: str = 'fail',
) -> tuple[str | None, str]:
    mode = thinking.get('mode', 'provider_default')
    if mode == 'provider_default':
        return None, 'provider_default'
    if mode == 'inherit':
        # Parent's explicit effort is inherited only if the chosen model accepts it.
        effort = main.get('reasoningEffort')
        if effort is None:
            return None, 'provider_default'
        source = 'main_session'
    elif mode == 'explicit':
        effort = thinking.get('effort_id')
        if not isinstance(effort, str) or not effort:
            raise ModelRouteError('Explicit effort requires a nonempty effort_id')
        source = 'explicit'
    else:
        raise ModelRouteError(f'Unsupported thinking mode {mode!r}')
    levels = model_info.get('reasoning_efforts')
    # Missing advertisement means unsupported/unknown, not an invented set.
    if not isinstance(levels, list) or effort not in levels:
        if on_missing == 'provider_default':
            return None, 'provider_default_after_unsupported_effort'
        raise ModelRouteError(f"Reasoning effort {effort!r} is not advertised by {route['provider']}/{route['model']}")
    return effort, source


def _resolve(selected: Mapping[str, Any], source: str, thinking: Mapping[str, Any], *, main: Mapping[str, Any],
             catalog: list[dict[str, Any]], needs_image: bool, fallback: Mapping[str, Any] | None = None,
             on_missing: str = 'fail') -> ResolvedRoute:
    provider, model = selected['provider'], selected['model']
    info = _catalog_lookup(catalog, provider, model)
    modalities = info.get('modalities')
    image_capable = isinstance(modalities, list) and 'image' in modalities
    if needs_image and not image_capable:
        if fallback:
            selected = _require_route(fallback)
            provider, model = selected['provider'], selected['model']
            info = _catalog_lookup(catalog, provider, model)
            modalities = info.get('modalities')
            image_capable = isinstance(modalities, list) and 'image' in modalities
            source = 'explicit_user_fallback'
        if not image_capable:
            raise ModelRouteError(f"Image capability not declared for {provider}/{model}")
    effort, effort_source = _resolve_effort(thinking, main=main, route=selected, model_info=info, on_missing=on_missing)
    return ResolvedRoute(provider, model, effort, effort_source, image_capable, source)


def resolve_reader(config: Mapping[str, Any], *, main: Mapping[str, Any], catalog: list[dict[str, Any]]) -> ResolvedRoute:
    """Capture once at job admission; caller persists this immutable route snapshot."""
    reader = deepcopy(config['reader_model'])
    chosen, source = _route_for_mode(reader['mode'], main=main, reader=reader, spec=reader)
    fallback = reader.get('fallback_route') if reader.get('missing_image_capability') == 'explicit_fallback' else None
    return _resolve(chosen, source, reader['thinking'], main=main, catalog=catalog,
                    needs_image=reader.get('require_image_modality', True), fallback=fallback,
                    on_missing=reader.get('on_missing_reasoning_effort', 'fail'))


def resolve_role(config: Mapping[str, Any], role: str, *, main: Mapping[str, Any],
                 catalog: list[dict[str, Any]]) -> ResolvedRoute:
    roles = config['subagents']['roles']
    if role not in roles:
        raise ModelRouteError(f'Unknown role {role!r}')
    spec = roles[role]
    if not spec['enabled']:
        raise ModelRouteError(f'Role disabled: {role}')
    if spec['model']['mode'] == 'reader_model':
        chosen, source = _route_for_mode(config['reader_model']['mode'], main=main,
                                         reader=config['reader_model'], spec=config['reader_model'])
        source = f'reader_model:{source}'
    else:
        chosen, source = _route_for_mode(spec['model']['mode'], main=main,
                                         reader=config['reader_model'], spec=spec['model'])
    thinking = spec['thinking']
    if thinking['mode'] == 'reader_model':
        thinking = config['reader_model']['thinking']
    # Roles that see pictures must genuinely support images; later roles may be text-only.
    needs_image = role in {'reader', 'crossing_verifier', 'render_reviewer'}
    fallback = (config['reader_model'].get('fallback_route') if role == 'reader'
                and config['reader_model'].get('missing_image_capability') == 'explicit_fallback' else None)
    return _resolve(chosen, source, thinking, main=main, catalog=catalog,
                    needs_image=needs_image, fallback=fallback,
                    on_missing=config['reader_model'].get('on_missing_reasoning_effort', 'fail'))
