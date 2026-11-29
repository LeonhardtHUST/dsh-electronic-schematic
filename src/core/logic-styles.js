// Non-strict layout choices. A family/style pair never grants a glyph audit.
export const LOGIC_STYLES = Object.freeze({
  ieee: Object.freeze({
    system: 'IEEE',
    standard: 'IEEE/ANSI 91/91a-1991',
    style: 'distinctive-shape',
  }),
  iec: Object.freeze({ system: 'IEC', standard: 'IEC 60617:2026 DB', style: 'rectangular' }),
  gbt: Object.freeze({ system: 'GB/T', standard: 'GB/T 4728.12-2022', style: 'rectangular' }),
});
export const LOGIC_CATEGORY = 'logic_basic';
export const LOGIC_GATE_TYPES = Object.freeze(['logic_basic.and', 'logic_basic.or']);

export const canonicalLogicType = (type) =>
  type === 'logic.and' ? 'logic_basic.and' : type === 'logic.or' ? 'logic_basic.or' : type;
