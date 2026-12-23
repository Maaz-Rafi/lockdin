/**
 * Models often write LaTeX inside JSON with single backslashes. `\frac`, `\times`, `\beta`, `\nu` and
 * `\rho` are then valid JSON escapes, so JSON.parse silently turns them into control characters and
 * the student sees "rac" or "imes". This doubles the backslash of anything that is a LaTeX command.
 */
const LATEX_AFTER_ESCAPE = {
  b: /^(?:eta|inom|ar|egin|oldsymbol|mathbf|ullet|igl|igr|ig|ackslash|ot|matrix|cancel)(?![a-z])/,
  f: /^(?:rac|orall|lat|loor)(?![a-z])/,
  n: /^(?:u|eq|abla|e|otin|eg|ot|ewline|mid|leq|geq)(?![a-z])/,
  r: /^(?:ho|ight|ightarrow|floor|angle|ceil|ule|brace)(?![a-z])/,
  t: /^(?:imes|heta|ext|extbf|extit|an|au|o|frac|ilde|herefore|riangle|op|extrm)(?![a-z])/,
};

export function repairLatexEscapes(raw) {
  const text = String(raw || '');
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    const next = text[i + 1] ?? '';
    if (next === '\\' || next === '"' || next === '/') {
      out += ch + next;
      i += 1;
      continue;
    }
    if (next === 'u' && /^[0-9a-fA-F]{4}/.test(text.slice(i + 2, i + 6))) {
      out += ch;
      continue;
    }
    const known = LATEX_AFTER_ESCAPE[next];
    if (known) {
      out += known.test(text.slice(i + 2, i + 20)) ? '\\\\' : ch;
      continue;
    }
    // Not a legal JSON escape at all (\hat, \sum, \%, \,): it can only be LaTeX.
    out += '\\\\';
  }
  return out;
}

/**
 * Parses the first JSON object in a model reply. Returns null instead of throwing.
 * @param {string} raw
 * @returns {any}
 */
export function parseModelJson(raw) {
  const text = String(raw || '');
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  const body = text.slice(start, end + 1);
  for (const candidate of [repairLatexEscapes(body), body]) {
    try {
      return JSON.parse(candidate);
    } catch {
      // try the next form
    }
  }
  return null;
}

/**
 * Pulls every complete object out of a named array, even when the reply was cut off part-way.
 * @param {string} raw
 * @param {string} key
 * @returns {any[]}
 */
export function salvageJsonArray(raw, key) {
  const whole = parseModelJson(raw);
  if (Array.isArray(whole?.[key])) return whole[key];
  const text = repairLatexEscapes(raw);
  const at = text.indexOf(`"${key}"`);
  if (at < 0) return [];
  const items = [];
  let depth = 0;
  let from = -1;
  let inString = false;
  for (let i = text.indexOf('[', at) + 1; i > 0 && i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (ch === '\\') i += 1;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') {
      if (depth === 0) from = i;
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        try {
          items.push(JSON.parse(text.slice(from, i + 1)));
        } catch {
          // skip a malformed item
        }
      }
    } else if (ch === ']' && depth === 0) break;
  }
  return items;
}
