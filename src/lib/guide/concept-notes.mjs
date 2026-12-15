export function hasVerifiedCitations(sourceReferences) {
  return (
    Array.isArray(sourceReferences) &&
    sourceReferences.length > 0 &&
    sourceReferences.every(
      (ref) =>
        ref &&
        typeof ref === 'object' &&
        typeof ref.title === 'string' &&
        ref.title.trim().length > 0,
    )
  );
}

export function canAdminApproveContent({ sourceReferences, adminReplacedSources = false }) {
  if (hasVerifiedCitations(sourceReferences)) return { ok: true, reason: '' };
  if (adminReplacedSources) {
    return {
      ok: false,
      reason: 'Provide at least one verified source reference before approving.',
    };
  }
  return {
    ok: false,
    reason: 'Cannot publish a draft without verified source references. Add verified sources first.',
  };
}

export function sanitizeConceptNoteDraft(raw = {}) {
  const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 160) : '';
  const content = typeof raw.content === 'string' ? raw.content.trim().slice(0, 12000) : '';
  const refs = Array.isArray(raw.source_references)
    ? raw.source_references.filter((r) => r && typeof r.title === 'string' && r.title.trim())
    : [];
  return { title, content, source_references: refs };
}
