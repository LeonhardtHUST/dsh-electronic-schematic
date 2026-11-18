"""Offline demo. DOES NOT invoke DSH, a model, or a subagent."""
from __future__ import annotations
import json
from pathlib import Path
import yaml
from model_router import resolve_reader, resolve_role, ModelRouteError

ROOT = Path(__file__).resolve().parents[1]
if __name__ == '__main__':
    config = yaml.safe_load((ROOT/'registry/model-routing.yaml').read_text(encoding='utf8'))
    catalog = json.loads((ROOT/'examples/model-catalog.fixture.json').read_text(encoding='utf8'))
    main = {'provider':'dsh','model':'session-vision','reasoningEffort':'high'}
    result = {'reader': resolve_reader(config, main=main, catalog=catalog).as_agent_options()}
    for name, spec in config['subagents']['roles'].items():
        if spec['enabled']:
            result[name] = resolve_role(config, name, main=main, catalog=catalog).as_agent_options()
    print(json.dumps(result, ensure_ascii=False, indent=2))
