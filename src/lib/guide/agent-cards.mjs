export const GUIDE_CARD_TYPES = ['roadmap', 'mindmap', 'mission', 'resource', 'quiz', 'upgrade'];

/**
 * Extracts and validates structured JSON cards and source citations against
 * tool-verified authorized resource IDs so the model can never forge citations or entitlements.
 */
export function validateGuideAgentOutput({
  rawText,
  authorizedResourceIds = new Set(),
  authorizedResourceTitles = new Map(),
  allowUpgradeCard = false,
}) {
  let replyText = '';
  let candidateCards = [];
  let candidateCitations = [];
  let suggestedLockieState = 'talking';

  const trimmed = String(rawText || '').trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      replyText = typeof parsed.reply === 'string' ? parsed.reply.trim() : '';
      if (Array.isArray(parsed.cards)) candidateCards = parsed.cards;
      if (Array.isArray(parsed.citations)) candidateCitations = parsed.citations;
      if (typeof parsed.lockieState === 'string') suggestedLockieState = parsed.lockieState;
    } catch {
      replyText = trimmed;
    }
  } else {
    replyText = trimmed;
  }

  const verifiedCitations = [];
  const seenCit = new Set();
  for (const cit of candidateCitations) {
    if (!cit || typeof cit !== 'object') continue;
    const rid = String(cit.resourceId || '').trim();
    if (!rid || !authorizedResourceIds.has(rid)) continue;
    const pageLabel = String(cit.label || cit.location || '').trim().slice(0, 80);
    const key = `${rid}:${pageLabel}`;
    if (seenCit.has(key)) continue;
    seenCit.add(key);
    verifiedCitations.push({
      resourceId: rid,
      title: authorizedResourceTitles.get(rid) || String(cit.title || 'Course source').slice(0, 120),
      label: pageLabel || (cit.pageNumber ? `p. ${cit.pageNumber}` : 'Course source'),
      pageNumber: Number.isInteger(cit.pageNumber) ? cit.pageNumber : null,
      excerpt: typeof cit.excerpt === 'string' ? cit.excerpt.slice(0, 220) : '',
    });
  }

  const verifiedCards = [];
  for (const card of candidateCards.slice(0, 4)) {
    if (!card || typeof card !== 'object') continue;
    const type = String(card.type || '');
    if (!GUIDE_CARD_TYPES.includes(type)) continue;
    if (type === 'upgrade' && !allowUpgradeCard) continue;

    if (type === 'resource') {
      const rid = String(card.resourceId || '').trim();
      if (!rid || !authorizedResourceIds.has(rid)) continue;
    }

    verifiedCards.push({
      type,
      title: String(card.title || '').trim().slice(0, 140) || 'Study step',
      subtitle: typeof card.subtitle === 'string' ? card.subtitle.trim().slice(0, 200) : '',
      resourceId: typeof card.resourceId === 'string' && authorizedResourceIds.has(card.resourceId)
        ? card.resourceId
        : undefined,
      subjectId: typeof card.subjectId === 'string' ? card.subjectId : undefined,
      topicId: typeof card.topicId === 'string' ? card.topicId : undefined,
      missionId: typeof card.missionId === 'string' ? card.missionId : undefined,
      href: typeof card.href === 'string' && card.href.startsWith('/') ? card.href : undefined,
      actionLabel: typeof card.actionLabel === 'string' ? card.actionLabel.trim().slice(0, 40) : undefined,
      items: Array.isArray(card.items) ? card.items.slice(0, 6) : undefined,
    });
  }

  return {
    replyText: replyText || 'Here is your next focused study step based on your courses.',
    cards: verifiedCards,
    citations: verifiedCitations,
    lockieState: suggestedLockieState,
  };
}
