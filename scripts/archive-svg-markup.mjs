// Prefilter for fixed archive readers. Only literal SVG markup can supply
// evidence here. This is not a parser for CSS, <use>, or arbitrary XML.
export function archiveDrawingMarkup(svg) {
  const boundaries =
    /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\/?defs(?=[\s/>])(?:[^'"<>]|"[^"]*"|'[^']*')*>|<!--|<!\[CDATA\[|<\/?defs(?=[\s/>]|$)/gu;
  const visible = [];
  let consumed = 0;
  let depth = 0;
  for (const match of svg.matchAll(boundaries)) {
    const [token] = match;
    if (!token.endsWith('>')) throw new Error('unbalanced SVG definitions or opaque markup');
    if (depth === 0) visible.push(svg.slice(consumed, match.index));
    if (token.startsWith('</defs')) {
      if (!depth || !/^<\/defs\s*>$/u.test(token)) throw new Error('unbalanced SVG definitions');
      depth--;
    } else if (token.startsWith('<defs') && !token.endsWith('/>')) {
      depth++;
    }
    consumed = match.index + token.length;
  }
  if (depth !== 0) throw new Error('unbalanced SVG definitions');
  visible.push(svg.slice(consumed));
  return visible.join('');
}
