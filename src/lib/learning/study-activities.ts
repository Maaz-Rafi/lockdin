export type StudyQuizItem = {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  citation: string;
  general: boolean;
};

export type StudyPracticeItem = {
  topic: string;
  reason: string;
  question: string;
  answer: string;
  citation: string;
};

export function studyActivity(question: string) {
  if (/\b(?:quiz me|quiz on|quiz (?:about|for|with|of)|(?:create|make|generate|give|write)\b[^.!?]{0,48}\bquiz|mcqs?|multiple[ -]choice questions?)\b/i.test(question)) return 'quiz';
  if (/\b(?:practice (?:exam |test )?questions|mock (?:exam|test)|exam[ -]style questions|(?:possible|likely|predicted) (?:exam )?questions|what (?:could|might|will) (?:come up|be asked)|questions? (?:that )?(?:can|could|may|might) come)\b/i.test(question)) return 'practice';
  return 'answer';
}

export function quizSize(question: string) {
  const counts = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
  const count = question.match(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)[ -]+(?:(?:easy|medium|hard|difficult|challenging|multiple[ -]choice)[ -]+)*(?:questions?|mcqs?)\b/i)?.[1];
  if (!count) return 5;
  return Math.min(30, Math.max(1, /^\d+$/.test(count) ? Number(count) : counts.indexOf(count.toLowerCase()) + 1));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function shortText(value: unknown, limit: number): value is string {
  return typeof value === 'string' && Boolean(value.trim()) && value.length <= limit;
}

const sourceLabel = /^\[(?:S\d+|BANK-[a-f0-9]+)\]$/i;

export function readQuiz(value: unknown, count: number): StudyQuizItem[] | null {
  if (!Array.isArray(value) || value.length !== count) return null;
  const items: StudyQuizItem[] = [];
  const questions = new Set<string>();
  for (const row of value) {
    if (!isRecord(row) || !shortText(row.question, 1500) || !shortText(row.explanation, 12000)
        || !Array.isArray(row.options) || row.options.length !== 4 || !row.options.every(option => shortText(option, 800))
        || new Set(row.options.map(option => option.trim().toLowerCase())).size !== 4
        || !Number.isInteger(row.correctIndex) || Number(row.correctIndex) < 0 || Number(row.correctIndex) > 3
        || typeof row.citation !== 'string' || typeof row.general !== 'boolean'
        || (row.general ? row.citation !== '' : !sourceLabel.test(row.citation))) return null;
    const normalized = row.question.trim().toLowerCase();
    if (questions.has(normalized)) return null;
    questions.add(normalized);
    items.push({
      question: row.question, options: row.options, correctIndex: Number(row.correctIndex),
      explanation: row.explanation, citation: row.citation, general: row.general,
    });
  }
  return items;
}

export function readPractice(value: unknown): StudyPracticeItem[] | null {
  if (!Array.isArray(value) || !value.length || value.length > 30) return null;
  const items: StudyPracticeItem[] = [];
  for (const row of value) {
    if (!isRecord(row) || !shortText(row.topic, 300) || !shortText(row.reason, 6000)
        || !shortText(row.question, 2500) || !shortText(row.answer, 30000)
        || typeof row.citation !== 'string' || (row.citation !== '' && !sourceLabel.test(row.citation))) return null;
    items.push({ topic: row.topic, reason: row.reason, question: row.question, answer: row.answer, citation: row.citation });
  }
  return items;
}
