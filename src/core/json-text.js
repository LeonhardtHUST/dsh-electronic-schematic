/** Parse one JSON value without accepting duplicate member names or unbounded nesting.
 * Callers separately bound the bytes before decoding or entering this parser.
 */
export function parseUniqueJson(text) {
  const invalid = () => {
    throw new Error('Invalid or oversized JSON document');
  };
  const stack = [];
  let previous;
  let tokens = 0;
  let offset = 0;
  const whitespace = (code) => code === 32 || code === 9 || code === 10 || code === 13;
  const punctuation = '{}[]:,';
  while (offset < text.length) {
    const start = offset;
    const first = text[offset++];
    if (whitespace(first.charCodeAt(0))) continue;
    if (++tokens > 120_000) invalid();
    if (first === '"') {
      // Scan each quoted token once; never retry from inside a malformed string.
      let closed = false;
      while (offset < text.length) {
        const next = text[offset++];
        if (next === '\\') offset++;
        else if (next === '"') {
          closed = true;
          break;
        }
      }
      if (!closed) invalid();
    } else if (!punctuation.includes(first)) {
      // Literal/number syntax is checked by JSON.parse after this token walk.
      while (
        offset < text.length &&
        !whitespace(text.charCodeAt(offset)) &&
        text[offset] !== '"' &&
        !punctuation.includes(text[offset])
      )
        offset++;
    }
    const token = text.slice(start, offset);
    if (token === '{' || token === '[') {
      stack.push(token === '{' ? new Set() : null);
      if (stack.length > 48) invalid();
    } else if (token === '}' || token === ']') {
      if (!stack.length) invalid();
      stack.pop();
    } else if (token === ':') {
      const keys = stack.at(-1);
      if (!keys || !previous?.startsWith('"')) invalid();
      // Decode escaped keys before comparing them. JSON.parse below still
      // checks the syntax of the complete document, not just this token walk.
      const key = JSON.parse(previous);
      if (keys.has(key)) invalid();
      keys.add(key);
    }
    previous = token;
  }
  return JSON.parse(text);
}
