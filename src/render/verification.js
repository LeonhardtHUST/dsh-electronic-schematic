import { resolvePreset } from '../core/policies.js';

export class SymbolVerificationError extends Error {
  constructor(preset, components) {
    super(
      `Preset ${preset} requires verified glyph implementations. No bundled glyphs have symbol-level verification; choose Default, IEEE Classic, Custom or Legacy for explicitly unverified output.`,
    );
    this.name = 'SymbolVerificationError';
    this.code = 'SYMBOL_UNVERIFIED';
    this.details = {
      preset,
      components,
      verification_state: 'unreviewed',
      remediation:
        'Choose a non-strict preset or supply a reviewed implementation through a future audited registry.',
    };
  }
}
export function assertRenderVerification(ir, preset) {
  const profile = resolvePreset(preset);
  // This is an implementation audit gate, not the preset's category/source lookup.
  // Caller IR metadata and component overrides are not a trusted glyph audit.
  if (profile.compliance === 'candidate-strict-requires-audit')
    throw new SymbolVerificationError(
      preset,
      ir.components.map(({ id, type }) => ({ id, type })),
    );
  return profile;
}
