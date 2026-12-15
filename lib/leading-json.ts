/**
 * Parses the first complete JSON object or array at the start of a response body,
 * tolerating text after it (or leading whitespace/BOM before it).
 *
 * Legacy Laravel endpoints `echo`/`return json_encode(...)`, so a PHP notice or a
 * stray echo printed after the JSON turns an otherwise valid reply into an
 * unparseable one. Returns `{ value, trailing }` when a leading JSON value is
 * found, or `null` when the body does not start with one.
 */
export function parseLeadingJson(text: string): { value: unknown; trailing: string } | null {
  const start = text.search(/\S/);
  if (start < 0) return null;
  // Skip a UTF-8 BOM if it is the first non-space character.
  const begin = text.charCodeAt(start) === 0xfeff ? start + 1 : start;
  const open = text[begin];
  if (open !== '{' && open !== '[') return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = begin; i < text.length; i += 1) {
    const ch = text[i];

    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }

    if (ch === '"') inString = true;
    else if (ch === '{' || ch === '[') depth += 1;
    else if (ch === '}' || ch === ']') {
      depth -= 1;
      if (depth === 0) {
        try {
          return { value: JSON.parse(text.slice(begin, i + 1)), trailing: text.slice(i + 1) };
        } catch {
          return null;
        }
      }
    }
  }

  return null;
}
