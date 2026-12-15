export const QUESTION_SOURCE_PRIORITY = [
  'battle_bank',
  'past_paper',
  'syllabus_weightage',
  'ai_draft',
];

export function mergeLikelyExamQuestions({
  approvedBank = [],
  suggestions = [],
  limit = 12,
}) {
  const normalizedBank = (approvedBank || []).map((q) => ({
    id: `bank:${q.id}`,
    question_text: q.question,
    difficulty: q.difficulty || 'medium',
    suggested_marks: q.difficulty === 'hard' ? 10 : q.difficulty === 'medium' ? 5 : 2,
    expected_length: q.difficulty === 'hard' ? 'long' : 'medium',
    source_kind: 'battle_bank',
    source_label: 'Verified Question Bank',
    source_references: q.source ? [q.source] : [],
    relevance_reason: 'Approved question bank item linked to this topic.',
    professor_hinted: false,
    status: 'approved',
    is_draft: false,
  }));

  const normalizedSuggestions = (suggestions || []).map((item) => ({
    id: item.id,
    question_text: item.question_text,
    difficulty: item.difficulty || 'medium',
    suggested_marks: item.suggested_marks ?? null,
    expected_length: item.expected_length || 'short',
    source_kind: item.source_kind || 'ai_draft',
    source_label:
      item.source_kind === 'past_paper'
        ? 'Past Paper'
        : item.source_kind === 'syllabus_weightage'
          ? 'Syllabus Weightage'
          : item.status === 'approved'
            ? 'Reviewed Suggestion'
            : 'AI Draft (Unverified)',
    source_references: Array.isArray(item.source_references) ? item.source_references : [],
    relevance_reason: item.relevance_reason || '',
    professor_hinted: Boolean(item.professor_hinted),
    status: item.status || 'draft',
    is_draft: item.status !== 'approved',
  }));

  const priorityRank = (item) => {
    const idx = QUESTION_SOURCE_PRIORITY.indexOf(item.source_kind);
    return (idx === -1 ? 99 : idx) + (item.is_draft ? 10 : 0);
  };

  return [...normalizedBank, ...normalizedSuggestions]
    .sort((a, b) => priorityRank(a) - priorityRank(b))
    .slice(0, limit);
}
