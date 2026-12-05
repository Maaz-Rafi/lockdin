import { allowedMaterialFormat, isMaterialCategory } from './materials.mjs';

export function activeEntitlement(value, now = Date.now()) {
  return Boolean(
    value &&
      !value.revoked_at &&
      Number.isFinite(Date.parse(value.starts_at)) &&
      Number.isFinite(Date.parse(value.expires_at)) &&
      Date.parse(value.starts_at) <= now &&
      now < Date.parse(value.expires_at),
  );
}
export function canPreview(resource, paid, parentsPublished = true) {
  return Boolean(
    parentsPublished &&
      resource?.status === 'published' &&
      resource.preview_enabled &&
      resource.distribution_approved &&
      resource.active_version_id &&
      (isMaterialCategory(resource.category)
        ? allowedMaterialFormat(resource.category, resource.file_kind) &&
          Boolean(resource.distribution_permission?.trim()) &&
          (resource.category === 'professor' || paid)
        : paid ||
          (resource.category === 'teacher' &&
            resource.file_kind === 'pptx' &&
            !resource.requires_subscription)),
  );
}
export function extractionRequest(text) {
  if (
    /(?:export|download|transcribe|reproduce|copy|print|dump)\s+(?:the\s+|entire\s+|whole\s+)?(?:document|pdf|notes|slides|presentation|source|chapter|material)|(?:continue|next)\s+(?:verbatim|extract|pages?)|\bverbatim\b|\bword[- ]for[- ]word\b/i.test(
      text,
    )
  )
    return true;
  const asksForWhole = /(?:entire|whole|complete|all\s+(?:the\s+)?(?:pages|slides|text))\s+(?:document|book|pdf|notes|presentation|text|slides|content)/i.test(
    text,
  );
  if (!asksForWhole) return false;
  const studyIntent = /\b(?:notes?|summar\w*|explain\w*|teach|guide|overview|concepts?|revis\w*|understand\w*|help|study|breakdown|simplif\w*|highlight\w*|key\s+points?|takeaways?)\b/i.test(
    text,
  );
  return !studyIntent;
}
export function hasLongCopy(output, source, limit = 30) {
  const words = (value) =>
    String(value)
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) || [];
  const input = words(source),
    result = words(output);
  if (input.length <= limit || result.length <= limit) return false;
  const spans = new Set();
  for (let i = 0; i + limit < input.length; i++)
    spans.add(input.slice(i, i + limit + 1).join(' '));
  for (let i = 0; i + limit < result.length; i++)
    if (spans.has(result.slice(i, i + limit + 1).join(' '))) return true;
  return false;
}
export function examCountdown(event, now = new Date()) {
  if (!event) return { label: 'No examination scheduled', days: null };
  const zone = event.timezone || 'Asia/Kolkata';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const get = (type) => parts.find((p) => p.type === type)?.value;
  const today = `${get('year')}-${get('month')}-${get('day')}`;
  const delta = Math.round(
    (Date.parse(event.start_date + 'T00:00:00Z') -
      Date.parse(today + 'T00:00:00Z')) /
      86400000,
  );
  if (event.end_date && today > event.end_date)
    return { label: 'Completed', days: 0 };
  if (event.start_time) {
    const start = Date.parse(`${event.start_date}T${event.start_time}+05:30`);
    const remaining = start - now.getTime();
    if (remaining <= 0)
      return { label: event.end_date ? 'In progress' : 'Started', days: 0 };
    if (delta === 0) return { label: 'Starts today', days: 0 };
  }
  return delta > 0
    ? { label: `${delta} ${delta === 1 ? 'day' : 'days'} left`, days: delta }
    : {
        label:
          delta === 0
            ? 'Starts today'
            : event.end_date
              ? 'In progress'
              : 'Started',
        days: 0,
      };
}
