const FORBIDDEN_SVG_PATTERNS = [
  /<\s*script\b/i,
  /<\s*foreignObject\b/i,
  /<\s*iframe\b/i,
  /\bon[a-z]+\s*=/i,
  /javascript\s*:/i,
  /xlink:href\s*=\s*['"]https?:/i,
  /href\s*=\s*['"]https?:/i,
];

/**
 * Validates that a deterministic inline SVG diagram contains no executable elements,
 * event handlers, foreignObject, or external resource loads.
 */
export function isSafeInlineSvg(svg: string): boolean {
  const input = String(svg || '').trim();
  if (!input.startsWith('<svg') || !input.endsWith('</svg>')) return false;
  return !FORBIDDEN_SVG_PATTERNS.some((re) => re.test(input));
}
