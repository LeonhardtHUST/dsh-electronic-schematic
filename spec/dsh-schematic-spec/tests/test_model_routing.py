from copy import deepcopy
import json
from pathlib import Path
import sys
import unittest

import yaml
from jsonschema import Draft202012Validator

BASE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BASE / 'src'))
from model_router import resolve_reader, resolve_role, ModelRouteError


def fixture():
    config = yaml.safe_load((BASE / 'registry/model-routing.yaml').read_text(encoding='utf-8'))
    catalog = json.loads((BASE / 'examples/model-catalog.fixture.json').read_text(encoding='utf-8'))
    main = {'provider':'dsh','model':'session-vision','reasoningEffort':'high'}
    return config, catalog, main


class ModelRoutingTests(unittest.TestCase):
    def test_schema_validates_default(self):
        conf, _, _ = fixture()
        schema = json.loads((BASE/'schema/model-routing.schema.json').read_text(encoding='utf-8'))
        Draft202012Validator.check_schema(schema)
        self.assertEqual(list(Draft202012Validator(schema).iter_errors(conf)), [])

    def test_default_follows_main(self):
        cfg, cat, main = fixture()
        resolved = resolve_reader(cfg, main=main, catalog=cat)
        self.assertEqual((resolved.provider, resolved.model), ('dsh','session-vision'))
        self.assertEqual(resolved.reasoning_effort, 'high')
        self.assertEqual(resolved.selection_source, 'main_session')
        self.assertEqual(resolved.as_agent_options()['reasoningEffort'], 'high')

    def test_catalog_selection_with_explicit_effort(self):
        cfg, cat, main = fixture()
        cfg['reader_model'].update(mode='dsh_catalog',catalog_route={'provider':'gateway','model':'vision-pro'},
                                    thinking={'mode':'explicit','effort_id':'max'})
        resolved = resolve_reader(cfg, main=main, catalog=cat)
        self.assertEqual((resolved.provider, resolved.model, resolved.reasoning_effort),('gateway','vision-pro','max'))

    def test_custom_route_reuses_registered_model(self):
        cfg, cat, main = fixture()
        cfg['reader_model'].update(mode='custom',custom_route={'provider':'gateway','model':'vision-pro'},
                                    thinking={'mode':'provider_default','effort_id':None})
        resolved = resolve_reader(cfg, main=main, catalog=cat)
        self.assertEqual(resolved.selection_source,'custom_registered_route')
        self.assertNotIn('reasoningEffort',resolved.as_agent_options())

    def test_unknown_custom_rejected(self):
        cfg, cat, main = fixture()
        cfg['reader_model'].update(mode='custom',custom_route={'provider':'x','model':'z'})
        with self.assertRaisesRegex(ModelRouteError,'not uniquely registered'): resolve_reader(cfg,main=main,catalog=cat)

    def test_text_model_rejected(self):
        cfg, cat, main = fixture()
        cfg['reader_model'].update(mode='dsh_catalog',catalog_route={'provider':'gateway','model':'text-only'})
        with self.assertRaisesRegex(ModelRouteError,'Image capability'): resolve_reader(cfg,main=main,catalog=cat)

    def test_explicit_user_fallback(self):
        cfg, cat, main = fixture()
        cfg['reader_model'].update(mode='dsh_catalog',catalog_route={'provider':'gateway','model':'text-only'},
            missing_image_capability='explicit_fallback', fallback_route={'provider':'gateway','model':'vision-pro'})
        resolved = resolve_reader(cfg,main=main,catalog=cat)
        self.assertEqual(resolved.selection_source,'explicit_user_fallback')
        self.assertEqual(resolved.model,'vision-pro')

    def test_bad_fallback_rejected(self):
        cfg, cat, main = fixture()
        cfg['reader_model'].update(mode='dsh_catalog',catalog_route={'provider':'gateway','model':'text-only'},
            missing_image_capability='explicit_fallback', fallback_route={'provider':'gateway','model':'text-only'})
        with self.assertRaisesRegex(ModelRouteError,'Image capability'): resolve_reader(cfg,main=main,catalog=cat)

    def test_unsupported_explicit_effort_fails_closed(self):
        cfg, cat, main = fixture()
        cfg['reader_model'].update(mode='dsh_catalog',catalog_route={'provider':'gateway','model':'vision-pro'},
            thinking={'mode':'explicit','effort_id':'xhigh'})
        with self.assertRaisesRegex(ModelRouteError,'not advertised'): resolve_reader(cfg,main=main,catalog=cat)

    def test_unsupported_inherited_effort_fails_closed(self):
        cfg, cat, main = fixture()
        cfg['reader_model'].update(mode='dsh_catalog',catalog_route={'provider':'gateway','model':'no-effort-vision'})
        with self.assertRaisesRegex(ModelRouteError,'not advertised'): resolve_reader(cfg,main=main,catalog=cat)

    def test_optional_effort_downgrade(self):
        cfg, cat, main = fixture()
        cfg['reader_model'].update(mode='dsh_catalog',catalog_route={'provider':'gateway','model':'no-effort-vision'},
                                    on_missing_reasoning_effort='provider_default')
        resolved = resolve_reader(cfg,main=main,catalog=cat)
        self.assertIsNone(resolved.reasoning_effort)
        self.assertEqual(resolved.reasoning_source,'provider_default_after_unsupported_effort')

    def test_role_reader_uses_reader_choice(self):
        cfg, cat, main = fixture()
        cfg['reader_model'].update(mode='dsh_catalog',catalog_route={'provider':'gateway','model':'vision-pro'},
                                    thinking={'mode':'explicit','effort_id':'max'})
        role = resolve_role(cfg,'reader',main=main,catalog=cat)
        self.assertEqual((role.model,role.reasoning_effort),('vision-pro','max'))

    def test_role_crossing_verifier_needs_image(self):
        cfg, cat, main = fixture()
        cfg['subagents']['roles']['crossing_verifier']['model']={'mode':'dsh_catalog','provider':'gateway','model':'text-only'}
        with self.assertRaisesRegex(ModelRouteError,'Image capability'): resolve_role(cfg,'crossing_verifier',main=main,catalog=cat)

    def test_text_role_can_use_text_model(self):
        cfg, cat, main = fixture()
        cfg['subagents']['roles']['topology_auditor']['model']={'mode':'dsh_catalog','provider':'gateway','model':'text-only'}
        resolved = resolve_role(cfg,'topology_auditor',main=main,catalog=cat)
        self.assertEqual(resolved.model,'text-only')
        self.assertFalse(resolved.image_capable)

    def test_disabled_role_rejected(self):
        cfg, cat, main = fixture()
        cfg['subagents']['roles']['reader']['enabled']=False
        with self.assertRaisesRegex(ModelRouteError,'disabled'): resolve_role(cfg,'reader',main=main,catalog=cat)

    def test_job_snapshot_is_immutable(self):
        cfg, cat, main = fixture()
        first = resolve_reader(cfg,main=main,catalog=cat)
        main['model']='session-vision'  # changing reason is enough to simulate a new session choice
        main['reasoningEffort']='low'
        second = resolve_reader(cfg,main=main,catalog=cat)
        self.assertEqual(first.reasoning_effort,'high')
        self.assertEqual(second.reasoning_effort,'low')

    def test_dsh_profile_presets_not_mutated(self):
        cfg, cat, main = fixture()
        before = deepcopy(cfg)
        resolve_role(cfg,'render_author',main=main,catalog=cat)
        self.assertEqual(cfg,before)


if __name__=='__main__': unittest.main()
