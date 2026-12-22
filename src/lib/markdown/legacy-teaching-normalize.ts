/**
 * Safely converts legacy structured teaching JSON ({ content: "..." } or { title, content: [{ heading, body }] })
 * into ordinary Markdown while preserving valid LaTeX commands and math braces.
 */
export function normalizeLegacyTeachingOutput(raw: string): string {
  const input = String(raw ?? '');
  if (!input) return '';

  const trimmed = input.trim();
  // Quick exit for normal Markdown (never touch legitimate math braces)
  if (!trimmed.startsWith('{') && !trimmed.includes('"content"')) {
    return input;
  }

  // Only attempt to parse known legacy schema wrapped in optional markdown code fence
  let candidate = trimmed;
  if (candidate.startsWith('```')) {
    candidate = candidate.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  if (!candidate.startsWith('{') || !candidate.endsWith('}')) {
    return input;
  }

  try {
    const parsed = JSON.parse(candidate) as {
      title?: unknown;
      content?: unknown;
      sections?: unknown;
    };

    // Unwrap single-key string wrapper: { "content": "# Markdown..." }
    if (typeof parsed.content === 'string' && parsed.content.trim()) {
      return parsed.content.replace(/\\n(?![a-zA-Z])/g, '\n').trim();
    }

    const items = Array.isArray(parsed.content)
      ? parsed.content
      : Array.isArray(parsed.sections)
        ? parsed.sections
        : null;

    if (!items || items.length === 0) {
      return input;
    }

    const parts: string[] = [];
    if (typeof parsed.title === 'string' && parsed.title.trim()) {
      parts.push(`## ${parsed.title.trim()}`);
    }
    for (const item of items) {
      if (item && typeof item === 'object') {
        const rec = item as { heading?: unknown; title?: unknown; body?: unknown; text?: unknown };
        const heading = typeof rec.heading === 'string' ? rec.heading : typeof rec.title === 'string' ? rec.title : '';
        const body = typeof rec.body === 'string' ? rec.body : typeof rec.text === 'string' ? rec.text : '';
        if (heading.trim()) parts.push(`### ${heading.trim()}`);
        if (body.trim()) parts.push(body.replace(/\\n/g, '\n').trim());
      } else if (typeof item === 'string' && item.trim()) {
        parts.push(item.replace(/\\n/g, '\n').trim());
      }
    }
    return parts.length > 0 ? parts.join('\n\n') : input;
  } catch {
    return input;
  }
}
