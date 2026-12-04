// Prefilter for fixed archive readers. Only literal SVG markup can supply
// evidence here. This is not a parser for CSS, <use>, or arbitrary XML.
export function archiveDrawingMarkup(svg) {
  const boundaries =
    /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<(\/?)(defs|symbol)(?=[\s/>])(?:[^'"<>]|"[^"]*"|'[^']*')*>|<!--|<!\[CDATA\[|<\/?(?:defs|symbol)(?=[\s/>]|$)/gu;
  const visible = [];
  const definitions = [];
  let consumed = 0;
  for (const match of svg.matchAll(boundaries)) {
    const [token, closing, name] = match;
    if (!token.endsWith('>')) throw new Error('unbalanced SVG definitions or opaque markup');
    if (!definitions.length) visible.push(svg.slice(consumed, match.index));
    if (closing === '/') {
      if (definitions.pop() !== name || !/^<\/(?:defs|symbol)\s*>$/u.test(token))
        throw new Error('unbalanced SVG definitions');
    } else if (name && !token.endsWith('/>')) {
      definitions.push(name);
    }
    consumed = match.index + token.length;
  }
  if (definitions.length) throw new Error('unbalanced SVG definitions');
  visible.push(svg.slice(consumed));
  return visible.join('');
}
