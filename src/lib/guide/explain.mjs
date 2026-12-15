export const EXPLAIN_MODES = ['eli5', 'exam_answer', 'tapmi_case'];

export const EXPLAIN_MODE_META = {
  eli5: {
    id: 'eli5',
    label: 'ELI5',
    shortLabel: 'Simple',
    description: 'Clear plain-English intuition while keeping essential academic terms.',
  },
  exam_answer: {
    id: 'exam_answer',
    label: 'Exam answer',
    shortLabel: 'Exam',
    description: 'Structured BBA exam-ready points with key terminology.',
  },
  tapmi_case: {
    id: 'tapmi_case',
    label: 'TAPMI case style',
    shortLabel: 'Case',
    description: 'Connects the slide concept to a grounded business case when supported by notes.',
  },
};

export function normalizeExplainMode(mode) {
  return EXPLAIN_MODES.includes(mode) ? mode : null;
}

export function isSlideTextSufficient(pageText, minChars = 35) {
  if (typeof pageText !== 'string') return false;
  const cleaned = pageText.replace(/\s+/g, ' ').trim();
  if (cleaned.length < minChars) return false;
  const alphaCount = (cleaned.match(/[a-zA-Z0-9]/g) || []).length;
  return alphaCount >= 20;
}

export function formatSourceCitation(ref) {
  if (!ref || typeof ref !== 'object') return 'Course material';
  const title = typeof ref.title === 'string' && ref.title.trim() ? ref.title.trim() : 'Course material';
  const page = Number.isInteger(ref.page) && ref.page > 0 ? ref.page : null;
  return page ? `${title} · slide/page ${page}` : title;
}

export function hasValidSourceReferences(refs) {
  return Array.isArray(refs) && refs.some(
    (item) => item && typeof item === 'object' && typeof item.title === 'string' && item.title.trim().length > 0,
  );
}

export function buildExplainInsufficientMessage(resourceTitle, pageNumber) {
  const label = resourceTitle ? `${resourceTitle}, page ${pageNumber}` : `page ${pageNumber}`;
  return `This slide (${label}) appears to be an image or has insufficient readable text to explain reliably. Try an adjacent slide with text or ask Lockie in Guide chat with your specific question.`;
}
