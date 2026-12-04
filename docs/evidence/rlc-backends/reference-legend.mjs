// These are fixed RLC SVG evidence scripts, not a generic SVG/ground classifier.
export function referenceLegend(texts, seenNets) {
  const rows = texts.filter((text) => /^Reference\s*ground/u.test(text));
  if (rows.length !== 1) throw new Error('expected exactly one reference ground legend');
  const [text] = rows;
  // dvisvgm serializes label words into spans without literal spaces.
  const net = /^Reference\s*ground\s*\(SPICE\s*node\s*0\):\s*([^\s]+)$/u.exec(text)?.[1];
  if (!net || !seenNets.has(net)) throw new Error('SPICE node 0 legend must name a visible net');
  return { text, net };
}
