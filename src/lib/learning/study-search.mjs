const sourceIdPattern = /^[a-zA-Z0-9_-]{1,100}$/;

export function readStudySearchInput(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { ok: false, code: 'STUDY_SEARCH_INVALID', message: 'Search input is invalid.' };
  }
  const rawIds = value.selectedResourceIds;
  if (!Array.isArray(rawIds) || rawIds.length > 12 || rawIds.some(id => typeof id !== 'string' || !sourceIdPattern.test(id))) {
    return { ok: false, code: 'STUDY_SEARCH_SOURCES_INVALID', message: 'Choose up to 12 available sources.' };
  }
  const query = typeof value.query === 'string' ? value.query.trim() : '';
  if (query.length > 300) {
    return { ok: false, code: 'STUDY_SEARCH_QUERY_INVALID', message: 'Search terms must be 300 characters or fewer.' };
  }
  return { ok: true, query, ids: [...new Set(rawIds)] };
}

function words(value) {
  return [...new Set((value.toLocaleLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? []).slice(0, 32))];
}

export function noteSearchPassages(sources, query) {
  const terms = words(query);
  if (!terms.length) return [];
  return sources.flatMap(source => {
    if (!source || typeof source.content !== 'string') return [];
    return source.content.split(/\n\s*\n/).flatMap((paragraph, index) => {
      const content = paragraph.trim();
      if (!content) return [];
      const normalized = content.toLocaleLowerCase();
      const matches = terms.filter(term => normalized.includes(term)).length;
      return matches ? [{ resource_id: source.id, version_id: null, page_number: null,
        paragraph: index + 1, content: content.slice(0, 1800), score: matches / terms.length }] : [];
    });
  });
}

export function validStudySearchResults(sources, passages, limit = 24) {
  const byId = new Map(sources.map(source => [source.id, source]));
  const valid = [];
  for (const passage of passages) {
    const source = byId.get(passage?.resource_id);
    const score = Number(passage?.score);
    const excerpt = typeof passage?.content === 'string' ? passage.content.trim().slice(0, 1800) : '';
    const pageNumber = Number(passage?.page_number);
    const paragraph = Number(passage?.paragraph);
    const isPageReference = Number.isSafeInteger(pageNumber) && pageNumber > 0 &&
      typeof source?.version === 'string' && passage?.version_id === source.version;
    const isNoteReference = Number.isSafeInteger(paragraph) && paragraph > 0 &&
      source?.version === null && passage?.version_id == null;
    if (!source || !excerpt || !Number.isFinite(score) || score <= 0 || (!isPageReference && !isNoteReference)) continue;
    valid.push({ source, excerpt, score, pageNumber: isPageReference ? pageNumber : null,
      paragraph: isNoteReference ? paragraph : undefined });
  }
  valid.sort((a, b) => b.score - a.score || a.source.id.localeCompare(b.source.id) ||
    (a.pageNumber ?? a.paragraph ?? 0) - (b.pageNumber ?? b.paragraph ?? 0));
  return valid.slice(0, limit).map((item, index) => ({
    citation: {
      id: `S${index + 1}`,
      resourceId: item.source.id,
      versionId: item.source.version,
      documentTitle: item.source.title,
      pageNumber: item.pageNumber,
      paragraph: item.paragraph,
      section: null,
      snippet: item.excerpt,
    },
    excerpt: item.excerpt,
    score: item.score,
  }));
}

export function studySearchStatus(source, { indexed = false, matched = false, processing = null } = {}) {
  if (processing && processing !== 'ready') return processing;
  if (source?.content !== undefined) return matched ? 'matches found' : 'ready · no matching passage';
  if (!indexed) return 'ready · no readable index';
  return matched ? 'indexed · matches found' : 'indexed · no matching passage';
}

export function studyGenerationMessage(code, fallback = 'Study generation is unavailable. Your saved study work remains available.') {
  const messages = {
    AI_DISABLED: 'AI generation is not approved for student accounts yet. Source search and saved study work remain available.',
    AI_ADULT_VERIFICATION_REQUIRED: 'Adult eligibility has not been established for this account. Source search and saved study work remain available.',
    AI_ADULT_ELIGIBILITY_UNAVAILABLE: 'Adult eligibility could not be verified for this account. AI generation remains paused; source search and saved study work remain available.',
    AI_NOT_CONFIGURED: 'No approved AI provider is configured for this environment. Source search and saved study work remain available.',
    AI_NO_INDEX: 'The selected materials have no readable index yet. Check their processing status or choose another source.',
    AI_SOURCE_CHANGED: 'A selected source is inaccessible or changed. Refresh the source list and choose an available source.',
    AI_QUOTA_EXCEEDED: 'The AI usage limit has been reached. Saved study work remains available; retry after the reset.',
    AI_TIMEOUT: 'Generation timed out. Your source search and saved study work remain available; you can retry later.',
    AI_INVALID_CITATIONS: 'The response citations could not be verified. Nothing was saved; please retry later.',
  };
  return messages[code] ?? fallback;
}
