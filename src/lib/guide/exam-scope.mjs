/**
 * Which topics an exam covers, and the path through them.
 * The published syllabus decides. Lockie never guesses what is in a mid-sem or an end-sem.
 */

export const EXAM_LABELS = { mid_sem: 'Mid-Sem', end_sem: 'End-Sem', general: 'whole subject' };
export const examLabel = (type) => EXAM_LABELS[type] ?? EXAM_LABELS.general;
export const isExamType = (type) => type === 'mid_sem' || type === 'end_sem';

/**
 * Turns the syllabus an admin ticked into the exact topics and chapters in the exam.
 * - "Whole chapter" brings every topic of that chapter.
 * - A topic brings the subtopics under it.
 * - A topic that is ticked off explicitly stays out, even inside a whole chapter.
 *
 * @param {{
 *   examType?: string | null;
 *   topics: Array<{ id: string; unit_id?: string | null; parent_topic_id?: string | null; chapter_coverage?: boolean }>;
 *   items: Array<{ topic_id: string; included?: boolean; note?: string | null }>;
 * }} input
 * @returns {{ status: 'all' | 'scoped' | 'missing'; topicIds: Set<string>; unitIds: Set<string>; notes: Map<string, string> }}
 */
export function resolveExamScope({ examType, topics, items }) {
  const topicIds = new Set();
  const unitIds = new Set();
  const notes = new Map();
  if (!isExamType(examType)) return { status: 'all', topicIds, unitIds, notes };

  const byId = new Map(topics.map((t) => [String(t.id), t]));
  const known = items.filter((i) => byId.has(String(i.topic_id)));
  const excluded = new Set(known.filter((i) => i.included === false).map((i) => String(i.topic_id)));
  const included = known.filter((i) => i.included !== false);
  if (!included.length) return { status: 'missing', topicIds, unitIds, notes };

  const children = new Map();
  for (const t of topics) {
    if (!t.parent_topic_id) continue;
    const key = String(t.parent_topic_id);
    children.set(key, [...(children.get(key) ?? []), t]);
  }
  const add = (topic) => {
    const id = String(topic.id);
    if (excluded.has(id) || topicIds.has(id)) return;
    topicIds.add(id);
    if (topic.unit_id) unitIds.add(String(topic.unit_id));
    for (const child of children.get(id) ?? []) add(child);
  };
  for (const item of included) {
    const topic = byId.get(String(item.topic_id));
    const note = String(item.note ?? '').trim();
    if (note) notes.set(String(topic.chapter_coverage && topic.unit_id ? topic.unit_id : topic.id), note.slice(0, 300));
    if (topic.chapter_coverage && topic.unit_id) {
      unitIds.add(String(topic.unit_id));
      for (const t of topics) if (String(t.unit_id) === String(topic.unit_id)) add(t);
    } else add(topic);
  }
  return { status: 'scoped', topicIds, unitIds, notes };
}

/** Which exams have a syllabus with real topics in it. */
export function examsWithSyllabus(topics, itemsByExam) {
  return ['mid_sem', 'end_sem'].filter(
    (examType) => resolveExamScope({ examType, topics, items: itemsByExam[examType] ?? [] }).status === 'scoped',
  );
}

/** An exam belongs to a student only when its semester does. The same semester number in another batch does not count. */
export function isExamForSemester(exam, { semesterId, semesterNumber }) {
  if (exam.semester_id) return Boolean(semesterId) && String(exam.semester_id) === String(semesterId);
  return !exam.semester || Number(exam.semester) === Number(semesterNumber);
}

/**
 * The exam to count down to: the one that was picked, else the next one of the chosen kind.
 * @template {{ id: string; name: string; exam_type: string; semester?: number | null; semester_id?: string | null; featured?: boolean | null }} E
 * @param {E[] | null | undefined} exams
 * @param {{ semesterId: string | null; semesterNumber: number }} semester
 * @param {{ examId?: string | null; examType?: string | null; subjectCode?: string }} [wanted]
 * @returns {E | null}
 */
export function pickExamEvent(exams, semester, { examId = null, examType = null, subjectCode = '' } = {}) {
  const mine = (exams ?? []).filter((e) => isExamForSemester(e, semester));
  const ofType = isExamType(examType) ? mine.filter((e) => e.exam_type === examType) : mine;
  const code = String(subjectCode || '').toLowerCase();
  return ofType.find((e) => examId && String(e.id) === String(examId)) ?? (code ? ofType.find((e) => String(e.name).toLowerCase().includes(code)) : null) ?? ofType.find((e) => e.featured) ?? ofType[0] ?? null;
}

/**
 * Tells the tutor where the exam stops.
 * @param {{ examType?: string | null; subjectName: string; semesterName?: string | null; outside?: string[]; note?: string }} input
 */
export function scopeRules({ examType, subjectName, semesterName, outside = [], note = '' }) {
  const lines = [
    `STAY IN: ${subjectName}${semesterName ? ` (${semesterName})` : ''}. Never move on to topics of another subject or a later semester. Anything that could belong to this subject gets a full answer. If the student asks about something clearly outside it, answer in two short sentences and bring them back.`,
    'NEVER claim to know what will be in the exam paper, and never invent syllabus items, marks schemes or exam dates.',
  ];
  if (isExamType(examType)) {
    lines.push(
      `EXAM SCOPE: The student is preparing for the ${examLabel(examType)} exam. Teach and test only what is in that syllabus.`,
    );
    if (outside.length)
      lines.push(
        `NOT IN THIS EXAM (never teach or test these; if the student asks about one, answer in two short sentences and say it is not in their ${examLabel(examType)}): ${outside.slice(0, 25).join('; ')}.`,
      );
  }
  if (note) lines.push(`SYLLABUS NOTE FROM THE COLLEGE (information about what to cover): ${note}`);
  return lines.join('\n');
}

/**
 * @typedef {{
 *   active: boolean;
 *   topicIds: string[];
 *   done: string[];
 *   weak: string[];
 *   testedUnits: string[];
 *   round: number;
 *   mockDone: boolean;
 * }} PrepState
 */

/** Syllabus order: finish one chapter before the next. */
export function orderPrepTopics(items, units) {
  const unitRank = new Map(units.map((u, i) => [String(u.id), i]));
  const rank = (item) => (item.unitId ? (unitRank.get(String(item.unitId)) ?? 998) : 999);
  return [...items].sort((a, b) => rank(a) - rank(b) || (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
}

/** @returns {PrepState} */
export function createPrep(items, units, { fromZero = false } = {}) {
  const ordered = orderPrepTopics(items, units);
  const done = fromZero ? [] : ordered.filter((i) => i.completed).map((i) => i.id);
  // Chapters finished earlier are not tested again here; the mock still covers them.
  const unitIds = [...new Set(ordered.map((i) => i.unitId).filter(Boolean))];
  const testedUnits = unitIds.filter((id) => ordered.every((i) => i.unitId !== id || done.includes(i.id)));
  return { active: true, topicIds: ordered.map((i) => i.id), done, weak: [], testedUnits, round: 1, mockDone: false };
}

/** @returns {PrepState | null} */
export function readPrep(state) {
  const prep = state?.prep;
  return prep && Array.isArray(prep.topicIds) && prep.topicIds.length ? prep : null;
}

/**
 * Records how a topic went. Leaving one without passing it puts it on the comeback list.
 * @param {PrepState} prep
 * @param {string | null | undefined} topicId
 * @param {boolean} passed
 * @returns {PrepState}
 */
export function markPrepTopic(prep, topicId, passed) {
  if (!topicId || !prep.topicIds.includes(topicId)) return prep;
  const weak = prep.weak.filter((id) => id !== topicId);
  return {
    ...prep,
    done: prep.done.includes(topicId) ? prep.done : [...prep.done, topicId],
    weak: passed ? weak : [...weak, topicId],
  };
}

/**
 * What comes next in full exam prep: every topic, a test after each chapter, one comeback round
 * for weak topics, then a mock over the whole exam.
 * @param {PrepState} prep
 * @param {Array<{ id: string; unitId: string | null }>} items the topics that are in the exam right now
 * @returns {{ kind: 'topic'; topicId: string } | { kind: 'chapter_test'; unitId: string } | { kind: 'comeback'; topicIds: string[] } | { kind: 'mock' } | { kind: 'finish' }}
 */
export function nextPrepStep(prep, items) {
  const byId = new Map(items.map((i) => [i.id, i]));
  const path = prep.topicIds.filter((id) => byId.has(id));
  const open = path.filter((id) => !prep.done.includes(id));
  const unitOf = (id) => byId.get(id)?.unitId ?? null;

  // A chapter is tested once it has been taught here, before moving on.
  const units = [...new Set(path.map(unitOf).filter(Boolean))];
  for (const unitId of units) {
    const topics = path.filter((id) => unitOf(id) === unitId);
    const firstOpen = topics.find((id) => !prep.done.includes(id));
    if (firstOpen) return { kind: 'topic', topicId: firstOpen };
    if (topics.length > 1 && !prep.testedUnits.includes(unitId)) return { kind: 'chapter_test', unitId };
  }
  if (open.length) return { kind: 'topic', topicId: open[0] };
  const weak = prep.weak.filter((id) => byId.has(id));
  if (weak.length && prep.round === 1) return { kind: 'comeback', topicIds: weak };
  if (!prep.mockDone) return { kind: 'mock' };
  return { kind: 'finish' };
}

/** @param {PrepState} prep */
export function startComeback(prep, topicIds) {
  return { ...prep, round: 2, weak: [], done: prep.done.filter((id) => !topicIds.includes(id)) };
}

/** Counts for the progress bar. Topics on the comeback list are taught but not passed. */
export function prepProgress(prep, items) {
  const inScope = new Set(items.map((i) => i.id));
  const path = prep.topicIds.filter((id) => inScope.has(id));
  const done = path.filter((id) => prep.done.includes(id) && !prep.weak.includes(id)).length;
  return {
    total: path.length,
    done,
    weak: prep.weak.filter((id) => inScope.has(id)).length,
    percent: path.length ? Math.round((done * 100) / path.length) : 0,
  };
}

/**
 * A mock covers every chapter: weak topics first, then a fair share from each chapter.
 * @template {{ id: string; unitId: string | null; examWeightage?: number }} T
 * @param {T[]} items
 * @param {{ weak: string[] }} prep
 * @returns {T[]}
 */
export function pickMockTopics(items, prep, limit = 12) {
  const weak = items.filter((i) => prep.weak.includes(i.id));
  const groups = new Map();
  for (const item of items) {
    if (prep.weak.includes(item.id)) continue;
    const key = String(item.unitId);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  for (const list of groups.values()) list.sort((a, b) => (b.examWeightage ?? 0) - (a.examWeightage ?? 0));
  const picked = weak.slice(0, Math.ceil(limit / 2));
  while (picked.length < limit && [...groups.values()].some((l) => l.length)) {
    for (const list of groups.values()) {
      if (picked.length >= limit) break;
      if (list.length) picked.push(list.shift());
    }
  }
  const order = new Map(items.map((i, n) => [i.id, n]));
  return picked.sort((a, b) => order.get(a.id) - order.get(b.id));
}
