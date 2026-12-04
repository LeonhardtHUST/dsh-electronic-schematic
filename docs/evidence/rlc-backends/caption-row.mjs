const FIXTURE_ORDER = ['V1', 'R1', 'L1', 'C1'];
// Independent fixed-fixture expectations, not taken from a source or an IR.
const VALUES = new Map([
  ['V1', ['DC', '10']],
  ['R1', ['100', 'Ω']],
  ['L1', ['10', 'mH']],
  ['C1', ['100', 'nF']],
]);

export function requireCaptionValue(id, text, backend) {
  const values = VALUES.get(id);
  const gap = backend === 'circuitikz' ? '' : ' ';
  // CircuiTikZ positions separate tspans instead of using literal spaces.
  // U+2126 (OHM SIGN) and U+03A9 (Greek capital omega) are equivalent here;
  // do not fold case or normalize other unit prefixes or digits.
  if (!values || text.replaceAll('Ω', 'Ω') !== `${id}:${gap}${values.join(gap)}`)
    throw new Error(`${id}: caption does not match its fixed RLC value`);
}

// Frozen archive layout only: align the visible caption baseline to its own
// row, not to an adjacent component or a distant caption in the same order.
export function requireCaptionRow(id, y, rows, index) {
  const axis = rows[index];
  const spacingAbove = index > 0 ? axis - rows[index - 1] : Number.POSITIVE_INFINITY;
  const spacingBelow = index + 1 < rows.length ? rows[index + 1] - axis : Number.POSITIVE_INFINITY;
  const offset = axis - y;
  if (
    id !== FIXTURE_ORDER[index] ||
    !(offset > 0 && offset < Math.min(spacingAbove, spacingBelow) / 2)
  ) {
    throw new Error(`${id}: caption does not match its fixed RLC row`);
  }
}
