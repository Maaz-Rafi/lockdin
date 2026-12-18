const MATH_ENV_NAMES = [
  'bmatrix',
  'pmatrix',
  'vmatrix',
  'Vmatrix',
  'Bmatrix',
  'matrix',
  'smallmatrix',
  'cases',
  'dcases',
  'aligned',
  'align',
  'align*',
  'gather',
  'gather*',
  'equation',
  'equation*',
  'split',
  'array',
];

const BARE_ENV_RE = new RegExp(
  `\\\\begin\\{(${MATH_ENV_NAMES.map((n) => n.replace('*', '\\*')).join('|')})\\}[\\s\\S]*?\\\\end\\{\\1\\}`,
  'g',
);

const EXISTING_MATH_SPAN_RE =
  /(\$\$[\s\S]*?\$\$|\$[^$\n]+?\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|```[\s\S]*?```|`[^`\n]+`)/g;

/**
 * Checks whether a markdown string contains math expressions or LaTeX environments.
 */
export function hasMathContent(raw: string): boolean {
  if (!raw) return false;
  if (/\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)/.test(raw)) return true;
  if (/\\begin\{(?:bmatrix|pmatrix|vmatrix|matrix|cases|aligned|align\*?|equation\*?|array)\}/.test(raw)) {
    return true;
  }
  return /(^|[^\\])\$[^$\n]+\$/.test(raw);
}

/**
 * Normalizes LaTeX delimiters (\[...\], \(...\), and bare \begin{bmatrix}...\end{bmatrix} environments)
 * into remark-math ($...$, $$...$$) without enabling raw HTML or breaking code fences.
 */
export function normalizeMathDelimiters(raw: string): string {
  const input = String(raw || '');
  if (!input) return '';

  const segments: string[] = [];
  let cursor = 0;

  for (const match of input.matchAll(EXISTING_MATH_SPAN_RE)) {
    const idx = match.index ?? 0;
    if (idx > cursor) {
      const plain = input.slice(cursor, idx).replace(BARE_ENV_RE, (env) => `\n\n$$\n${env.trim()}\n$$\n\n`);
      segments.push(plain);
    }
    const token = match[0];
    if (token.startsWith('```') || token.startsWith('`')) {
      segments.push(token);
    } else if (token.startsWith('\\[') && token.endsWith('\\]')) {
      const inner = token.slice(2, -2).trim();
      segments.push(`\n\n$$\n${inner}\n$$\n\n`);
    } else if (token.startsWith('\\(') && token.endsWith('\\)')) {
      const inner = token.slice(2, -2).trim();
      segments.push(`$${inner}$`);
    } else if (token.startsWith('$$') && token.endsWith('$$')) {
      const inner = token.slice(2, -2).trim();
      if (inner.includes('\n') || inner.includes('\\begin{') || inner.includes('\\\\')) {
        segments.push(`\n\n$$\n${inner}\n$$\n\n`);
      } else {
        segments.push(`$$${inner}$$`);
      }
    } else {
      segments.push(token);
    }
    cursor = idx + token.length;
  }

  if (cursor < input.length) {
    const tail = input.slice(cursor).replace(BARE_ENV_RE, (env) => `\n\n$$\n${env.trim()}\n$$\n\n`);
    segments.push(tail);
  }

  return segments.join('').replace(/\n{3,}/g, '\n\n').trim();
}
