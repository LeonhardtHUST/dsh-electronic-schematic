# Project instructions

- Use vite-plus (`vp`) for all Node package management and task execution. Do not invoke npm, pnpm, or yarn directly.
- Commit messages follow `@commitlint/config-angular`. The subject must include at least one Han character. **Commits are automatic** (user instruction, 2026-12-01): after a tested increment, stage the relevant paths and commit without asking. Still review the staged diff first, keep each commit scoped to one increment, and never push without separate authorization.
- Read `spec/delivery-v1.0/AGENT-HANDOFF.md` first, then use `spec/delivery-v1.0/DSH-Schematic-PRD.md` as the sole requirements authority and `acceptance.yaml` as its acceptance contract.
- Keep both `spec/dsh-schematic-spec/` and `spec/delivery-v1.0/` as immutable source references. Preserve delivery bytes for MANIFEST hashes; ignore generated Python bytecode. Implement runtime code elsewhere.
- Maintain the long-term goal and overall roadmap through all P0/P1/P2 stages. Do not close the overall goal after a local milestone. Keep `PLAN.md`, feature matrix, T01–T18 evidence, and handoff current.
- The user authorized local Git commits for tested increments and a clean worktree at checkpoints; as of 2026-12-01 commits happen automatically. Use Chinese Angular subjects, review staged content, and never push without separate authorization.
- Read the installed DSH documentation before using Host or Client APIs. Never edit the DSH installation or profile manifests directly.
- UI actions and agent tools must call the same Host operation layer.
- Reader recognition is independent of output symbol presets. Preserve source evidence and uncertainty; never infer an electrical connection from plausibility alone.
- SPICE export fails closed for unresolved, unconfirmed, inconsistent, or unsupported circuits. Do not execute generated code or simulation automatically.
- Use only registered DSH provider/model IDs. Never read, copy, log, or implement storage for API credentials.
- Strict output presets reject unverified glyph implementations with `SYMBOL_UNVERIFIED`. Category membership or IR/model-authored audit metadata cannot authorize a glyph. Non-strict output must disclose pending verification.
- Source generation is not backend execution. Fixture/unit tests are not real-model or installed-host E2E. Mark missing dependencies and unmeasured results honestly.
- Coordinate disjoint write scopes through Agent Teams. Run tests and review the final diff before delivery.
