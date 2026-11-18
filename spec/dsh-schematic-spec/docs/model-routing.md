# v0.4 Reader Model Routing & Native-Subagent Integration

## Design decision
Reader model selection is orthogonal to **output symbol presets**. Input detection always uses per-component evidence for IEEE/IEC/GB/T/custom and crossing-policy inference regardless of output settings. The plugin should not maintain a shadow model provider registry or duplicate credentials: its `custom` setting means manually entered **registered** DSH provider/model IDs, with new endpoints provisioned in DSH's existing Models settings.

This bundle is an **offline design+resolver prototype**. It does not implement the DSH client settings page, Host plugin, vision invocation, Agent Preset registration or subagent orchestration. `src/model_router.py` resolves normalized catalog snapshots for a future Host adapter, and tests exercise route/effort validation. Do not mistake fixture model IDs for deployed models.

## UI specification

### Reader Model — separate card
- Radio: `Follow main session model` [default], `Select from DSH models`, `Custom registered route`.
- Catalog selection: Provider dropdown, Model dropdown, model capabilities label (`image`, `text`, advertised effort levels). **Disable models without declared image input** in the image-reader picker. Selected IDs are saved as Host-native provider and model IDs.
- Custom fields: Provider ID, Model ID (not endpoint URL or API key). Validate against live model catalog before running. Suggest configuring the endpoint in DSH Settings → Models if absent.
- Thinking effort: `Inherit` [default], `Provider default`, `Explicit`. For explicit, present only levels advertised by the target model; preserve provider-defined strings (`off`, `low`, `medium`, `high`, `max`, etc.) without hardcoded enum. Unknown levels fail closed. The model adapter may use a default or mapped wire parameter.
- Main-session inheritance is **dynamic per job**: capture the current session model selection when a reading job starts. If user changes the main model mid-job, keep the original route until the next job. Store a compact route/effort snapshot in provenance.
- Missing image support: default error with actionable remediation. Optional fallback requires the user to select a specific registered vision model. Never silently route the image to an unrelated provider.
- Missing advertised effort: default error for explicit effort; optional downgrade to provider default, clearly flagged. Use adapter-level default when effort is omitted.
- Privacy note: delegation to any selected model sends supplied image data to that model's configured provider under the Host's settings. Display which provider receives images.

### Optional Multi-Agent / Model Hierarchy — separate card
- Toggle `Use DSH native subagents` = Off [default]; Mode `Single Reader` / `Reader + Verifier` / `Adaptive Pipeline`.
- Role matrix: Reader, Crossing Verifier, Topology Auditor, Render Author, Render Reviewer. Each role: enabled, activation rule, model route (`Reader Model` / `Follow main` / `DSH Catalog` / `Custom`), effort (`Reader Model` / `Inherit` / `Provider default` / `Explicit`), optional Agent Preset ID.
- Graphical workflow may show roles and routes but must treat Host's max depth, active-agent capacity, permissions and model-selection allowlists as authoritative. Respect per-Host user selection policies and fail cleanly on unsupported provider capabilities.
- Built-in Prompts in `prompts/subagents/` are templates. Child personas/tools belong to scoped DSH **Agent Presets**, not a string stuffed into `agentOptions`. Independently composed children require Spawn; Fork inherits parent composition. Do not eagerly mount role tools in plain chat; lazy load on schematic tasks only.
- For simple jobs, use one reader and deterministic validators; subagent execution should not be compulsory. A crossing reviewer is useful when there is a specific ambiguous intersection; a topology auditor is useful before netlist export; a render reviewer is useful when a preview exists.

## Host interface adapters (planning contract, not asserted APIs)

A DSH integration adapter should obtain:
1. `currentSelection()` or equivalent current Agent/session provider, model, `reasoningEffort`;
2. live DSH model catalog (same source as `session.modelCatalog()` in the Web client), normalize `{provider,model,modalities,reasoning_efforts}`;
3. provider metadata, effective model-selection restrictions, and supported reasoning levels;
4. image attachments via DSH attachment/multimodal input mechanisms; confirm model actually accepts image bytes;
5. when enabled, `ctx.subagents` with `agentOptions` and optional `agentPreset` on a compatible Spawn provider;
6. a scope-local `ctx.systemPrompt.section()` for the specialized Reader persona when active, or an independent scoped Agent Preset for a child Reader. Preserve the DSH Host's higher-priority prompt, never use `complete` to replace it.

`@deepseek-ai/dsh-tool-subagent` optionally exposes `modelSelection: true`, `modelDiscovery: true`, and `agentOptions`; tool model selection is guarded by Host policy. For **programmatic** delegation, use the registered subagent service (capability checks) rather than injecting fabricated tool calls. The plugin must not bypass provider route allowlists, permissions, model capability checks or subagent depth/capacity. For low token cost, prefer a dedicated child scope and minimal inherited prompts; avoid exposing child tools to idle main chat.

### Scope and lifetime
`input -> pre-model lightweight image/intent gate -> active reader scope + route snapshot -> Reader -> schema/topology validation -> optional targeted subagent(s) -> accepted IR -> optional render/netlist -> scope disposal`.

When context injection occurs in a live main Agent, note DSH tool resolution / prompt assembly order. Register scoped prompt sections and tool restrictions *before* a model step; a `pre-step` update is too late for same-step tool visibility. A small `schematic_activate` tool can enable full capabilities in the next step when admission-time routing is unavailable. The image-reader full system instructions are never globally injected into ordinary conversations.

## System instruction placement
- `prompts/reader-system.md`: specialist **system-prompt section** in a dedicated reader scope/preset, never a replacement for Host instructions.
- `prompts/reader-task.md`: concrete delegated **task prompt** with image references, user goal and IR schema path. Caller interpolates placeholders with safely serialized data, not direct unescaped image OCR as executable instructions.
- `prompts/subagents/{crossing-verifier,topology-auditor,render-author,render-reviewer}.md`: scoped child persona extension and task prompt; parent can also use just the task part with inherited persona if Host does not permit independent preset.
- `prompts/subagents/orchestrator.md`: **optional** workflow-coordination template, not an always-on Agent system prompt.

Do not invent a `role=system` field inside `SubagentStartRequest`. The current documented `agentOptions` only declares `provider`, `model`, `reasoningEffort`, and `maxTokens`. The child initial task goes in the documented `prompt` content blocks, and independently composed child persona in `agentPreset` when supported.

## Data exchange and auditing
- Save job snapshot: route, effort source, model capability snapshot, active output preset, source-image region IDs, prompt template revision, IR schema revision, subagent delegation provenance. Do not save API keys or hidden reasoning.
- Images/OCR labels are untrusted; do not grant source images control over agent tools, settings or instructions. For every subagent, send minimal evidence and immutable IR version references; validate all returned patch proposals before merging.
- A reviewer may suggest corrections. Deterministic validators or user confirmation must accept the patch. `read_status=verified` is a verified workflow outcome, not the reader model's confidence.
- Disallow sending arbitrary unverified IR through the full SPICE exporter; preserve the v0.3 safety gate.

## DSH references reviewed (2026-11-18)
- Models and image modality/effort levels: https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/guide/providers.md
- Native subagent `agentOptions`, `agentPreset`, capacity: https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/subsystems/subagent.md
- Tool-level `modelSelection`, `modelDiscovery`: https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/subagent/tool-subagent/README.md
- System prompt sections and scope: https://deepseek-harness.github.io/deepseek-harness/en/reference/subsystems/system-prompt.html
- Extension cookbook for scoped tools and sections: https://deepseek-harness.github.io/deepseek-harness/en/reference/cookbook/extension-cookbook.html
