import { resolvePreset } from '../core/policies.js';
import { irAudited } from './audit-records.js';

export class SymbolVerificationError extends Error {
  constructor(preset, components) {
    super(
      `Preset ${preset} requires a signed glyph audit for every component. Choose Default, IEEE Classic, Custom or Legacy for explicitly unverified output.`,
    );
    this.name = 'SymbolVerificationError';
    this.code = 'SYMBOL_UNVERIFIED';
    this.details = {
      preset,
      components,
      verification_state: 'unreviewed',
      audit_records: 'docs/standards-audit/glyph-records.yaml',
      remediation:
        'Choose a non-strict preset. The audit records list which glyphs still need reviewer sign-off and licence confirmation; only fully released records can open this gate.',
    };
  }
}

/**
 * Strict presets need a signed record for every component. The record file ships with
 * the bundle, declares `runtime_release: false` today, and per-record `reviewer` and
 * `license` must both leave `pending`; IR metadata and model claims are never consulted.
 */
export function assertRenderVerification(ir, preset, records, release) {
  const profile = resolvePreset(preset);
  // This is an implementation audit gate, not the preset's category/source lookup.
  if (profile.compliance === 'candidate-strict-requires-audit') {
    if (!irAudited(ir, records, release))
      throw new SymbolVerificationError(
        preset,
        ir.components.map(({ id, type }) => ({ id, type })),
      );
  }
  return profile;
}
