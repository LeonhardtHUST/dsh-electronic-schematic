function hasUnsupportedTextCharacters(value) {
  for (const character of value) {
    const code = character.codePointAt(0);
    if (
      code <= 0x08 ||
      (code >= 0x0b && code <= 0x0c) ||
      (code >= 0x0e && code <= 0x1f) ||
      code >= 0xfffe
    )
      return true;
  }
  return false;
}

// Data is escaped for the target language; generated sources are never executed.
export function text(value) {
  const string = String(value ?? '');
  if (hasUnsupportedTextCharacters(string))
    throw new Error('unsupported control character in render label');
  if (string.length > 500)
    throw new Error('unsupported render label length (maximum 500 characters)');
  return string;
}
export function xml(value) {
  return text(String(value ?? '').slice(0, 500)).replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char],
  );
}
export function tex(value) {
  return text(value)
    .replace(
      /[\\{}$&#%_^~]/g,
      (char) =>
        ({
          '\\': '\\textbackslash{}',
          '{': '\\{',
          '}': '\\}',
          $: '\\$',
          '&': '\\&',
          '#': '\\#',
          '%': '\\%',
          _: '\\_',
          '^': '\\textasciicircum{}',
          '~': '\\textasciitilde{}',
        })[char],
    )
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/Ω/g, '\\ensuremath{\\Omega}');
}
// JSON string escapes form a valid Python string literal for this subset. Escape
// Unicode line separators explicitly rather than inserting physical source lines.
export const py = (value) =>
  JSON.stringify(text(value))
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
