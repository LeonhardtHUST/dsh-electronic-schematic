# Optional native DSH subagent prompts

These are **prompt templates**, not installed DSH Agent Presets. They are meant for on-demand child sessions with DSH-native Spawn. Leave multi-agent mode disabled by default. Host permissions, model route policies and subagent capacity/depth take priority.

When an independent child persona is required, define it through a *DSH Agent Preset* and attach these instructions as a **scoped system-prompt section** of that preset; send the particular task, document identifiers, IR paths, and evidence through the child's initial `prompt`. Do not attempt to replace the host system prompt or pass a `system` role in `agentOptions`, which supports model selection only. Never treat a forked inherited-context child as a fresh isolated reader.

Role files specify task scope and response contract. Delegate only when the triggering condition is met, and provide sufficient context to a fresh Spawn child (it does not automatically see the parent's conversation). Exchange artifacts by immutable versioned JSON/files rather than duplicating the image and full context for text-only roles.
