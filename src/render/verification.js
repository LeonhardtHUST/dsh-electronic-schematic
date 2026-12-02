import { resolvePreset } from '../core/policies.js';

export class SymbolVerificationError extends Error {
  constructor(preset, components) {
    super(
      `Preset ${preset} requires verified glyph implementations. Choose Default, IEEE Classic, Custom or Legacy for explicitly unverified output.`,
    );
    this.name = 'SymbolVerificationError';
    this.code = 'SYMBOL_UNVERIFIED';
    this.details = {
      preset,
      components,
      verification_state: 'unreviewed',
      audit_records: 'docs/standards-audit/glyph-records.yaml',
      remediation:
        'Choose a non-strict preset. The current audit records are reference notes, not a release registry for exact backend implementations.',
    };
  }
}

/** No implementation is released while only type-level reference notes are available. */
export function assertRenderVerification(ir, preset) {
  const profile = resolvePreset(preset);
  // A strict gate must bind the rendered variant, preset/standard edition, backend,
  // implementation digest and explicit approval. Neither the notes nor the IR do this.
  if (profile.compliance === 'candidate-strict-requires-audit')
    throw new SymbolVerificationError(
      preset,
      ir.components.map(({ id, type }) => ({ id, type })),
    );
  return profile;
}
