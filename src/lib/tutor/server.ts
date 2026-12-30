import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getStudentAIAvailability } from '@/lib/ai/gateway';
import { checkMinorPromptSafety } from '@/lib/ai/safety.mjs';
import { soundsInCrisis } from '@/lib/guide/lockie-voice.mjs';
import { getEffectiveStudentSemester } from '@/lib/learning/semester-scope';
import { LearningError, type StudentContext } from '@/lib/learning/server';
import { canOpen, claimFreeLesson, premiumOnly, type TutorAccess } from './access';
import { estimateMarking, isNonAnswer, MARKING_INSTRUCTIONS, readMarking, type Marking } from '@/lib/guide/answer-marking.mjs';
import { askTutorAI, tryOrder, FLASH_LITE, LUNA, searchWeb } from './ai';
import { readCached, writeCached } from './cache';
import { cloneLine, cloneOf } from './clone';
import { cleanBeats, doubtKey, doubtOverlap, FIXED_LINES, lineText, looksPersonal, mapShows, MAX_WRITTEN, questionAt, QUICK_ASKS, speakable } from './lesson.mjs';
import { DOUBT_PROMPT, DOUBT_WEB } from './prompts.mjs';
import { closestLines, isFullAnswer, MAX_DOUBT, MAX_DOUBT_BEATS, MAX_DOUBT_SAY, readDoubtText } from './doubt-text.mjs';
import { doubtVoice, voiceFor, type Voice } from './voice';
import { creditTopics, finishedTopics } from './progress';
import type { Beat, Earned, Lesson, SessionState, Show, StudentLesson, TutorDoubt, TutorSession, TutorTopic } from './types';

type Profile = StudentContext['profile'];

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const isId = (value: unknown): value is string => typeof value === 'string' && UUID.test(value);

const KEEP_DAYS = 90;
const retry = (message = 'That did not load. Please try again.') => new LearningError(503, message);

/** The database hands out 1000 rows at a time, and many chapters with many topics are more than that. */
export async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<{ data: T[]; error: unknown }> {
  const data: T[] = [];
  for (let from = 0; ; from += 1000) {
    const reply = await page(from, from + 999);
    if (reply.error) return { data, error: reply.error };
    data.push(...(reply.data ?? []));
    if ((reply.data?.length ?? 0) < 1000) return { data, error: null };
  }
}

/** Subjects of the student's semester that have at least one published AI Tutor chapter. */
export async function tutorCatalog(db: SupabaseClient, profile: Profile, access: TutorAccess) {
  const [subjects, units, chapters, semester, sessions, completed] = await Promise.all([
    db.from('subjects').select('id, name, sort_order').eq('status', 'published').order('sort_order'),
    db.from('units').select('id, name, unit_number, subject_id, sort_order').eq('status', 'published').order('sort_order').order('unit_number'),
    db.from('tutor_chapters').select('unit_id, live_version').not('live_version', 'is', null),
    getEffectiveStudentSemester(db, profile),
    listSessions(db, profile.id),
    db.from('student_chapter_progress').select('chapter_id').eq('student_id', profile.id).eq('manually_completed', true),
  ]);
  const finished = finishedTopics(sessions.map((session) => session.state));
  const complete = new Set((completed.data ?? []).map((row) => row.chapter_id as string));
  const past = sessions.filter((session) => !session.subjectId || semester.allowedSubjectIds.has(session.subjectId));
  if (subjects.error || units.error || chapters.error) throw retry();
  const live = new Map((chapters.data ?? []).map((row) => [row.unit_id as string, Number(row.live_version)]));
  const topics = live.size
    ? await allRows<{ id: string; unit_id: string; version: number; title: string }>((from, to) =>
        db.from('tutor_topics').select('id, unit_id, version, title').in('unit_id', [...live.keys()]).order('position').order('id').range(from, to))
    : { data: [], error: null };
  if (topics.error) throw retry();
  // Only the student's own semester. An empty semester shows nothing, never another semester's subjects.
  const mine = (subjects.data ?? []).filter((subject) => semester.allowedSubjectIds.has(subject.id));
  return {
    subjects: mine.map((subject) => ({
      id: subject.id as string,
      name: subject.name as string,
      chapters: (units.data ?? [])
        .filter((unit) => unit.subject_id === subject.id)
        .map((unit) => {
          const own = (topics.data ?? []).filter((topic) => topic.unit_id === unit.id && topic.version === live.get(unit.id));
          return {
            id: unit.id as string,
            number: Number(unit.unit_number),
            name: unit.name as string,
            topics: own.map((topic) => topic.title),
            done: own.filter((topic) => finished.has(topic.id)).length,
            complete: complete.has(unit.id),
          };
        }),
    })),
    sessions: past.map(({ id, title, subject, topics, done, updatedAt }) => ({ id, title, subject, topics, done, updatedAt })),
    otherSemester: sessions.length - past.length,
    access,
  };
}

export async function listSessions(db: SupabaseClient, studentId: string) {
  // Old boards leave on their own: 90 days after they were last opened.
  const now = new Date().toISOString();
  const [{ data }] = await Promise.all([
    db.from('tutor_sessions').select('id, title, topic_ids, state, updated_at, subject_id, subjects(name)')
      .eq('student_id', studentId).gte('expires_at', now).order('updated_at', { ascending: false }).limit(60),
    db.from('tutor_sessions').delete().eq('student_id', studentId).lt('expires_at', now),
  ]);
  return (data ?? []).map((row) => ({
    id: row.id as string,
    title: row.title as string,
    subjectId: (row.subject_id as string | null) ?? '',
    subject: String((row.subjects as unknown as { name?: string } | null)?.name ?? ''),
    topics: (row.topic_ids as string[]).length,
    state: row.state as SessionState,
    done: Object.values((row.state as SessionState).topics ?? {}).filter((topic) => topic.done).length,
    updatedAt: row.updated_at as string,
  }));
}

export async function createSession(db: SupabaseClient, profile: Profile, unitIds: string[], access: TutorAccess) {
  // Without Premium a board holds one chapter: the free one, or the first one they picked.
  const ids = [...new Set(unitIds)].slice(0, access.premium ? undefined : 1);
  if (!ids.length || ids.length > 20 || !ids.every(isId)) throw new LearningError(400, 'Pick at least one chapter first.');
  const [semester, units, chapters] = await Promise.all([
    getEffectiveStudentSemester(db, profile),
    db.from('units').select('id, name, unit_number, subject_id, sort_order').in('id', ids).eq('status', 'published').order('sort_order').order('unit_number'),
    db.from('tutor_chapters').select('unit_id, live_version').in('unit_id', ids).not('live_version', 'is', null),
  ]);
  if (units.error || chapters.error) throw retry();
  const live = new Map((chapters.data ?? []).map((row) => [row.unit_id as string, Number(row.live_version)]));
  const ready = (units.data ?? []).filter((unit) => live.has(unit.id));
  if (!ready.length || new Set(ready.map((unit) => unit.subject_id)).size > 1)
    throw new LearningError(409, 'That chapter is not ready in AI Tutor yet. Pick another one.');
  if (!semester.allowedSubjectIds.has(ready[0].subject_id))
    throw new LearningError(403, `That chapter is not in ${semester.semesterName}. You can change your semester in Settings.`);
  if (!access.premium && access.freeUnit && access.freeUnit !== ids[0])
    throw premiumOnly('You already used your free lesson on another chapter. Get Premium to open every lesson.');
  const { data: topics, error } = await db
    .from('tutor_topics').select('id, unit_id, version').in('unit_id', ready.map((unit) => unit.id)).not('lesson', 'is', null).order('position');
  if (error) throw retry();
  const topicIds = ready.flatMap((unit) =>
    (topics ?? []).filter((topic) => topic.unit_id === unit.id && topic.version === live.get(unit.id)).map((topic) => topic.id as string),
  );
  if (!topicIds.length) throw new LearningError(409, 'That chapter is not ready in AI Tutor yet. Pick another one.');
  const allowed = access.premium || access.freeUnit ? access : await claimFreeLesson(db, profile.id, ids[0]);
  const title = ready.map((unit) => unit.name).join(', ').slice(0, 240);
  const saved = await db
    .from('tutor_sessions')
    .insert({ student_id: profile.id, subject_id: ready[0].subject_id, title, topic_ids: topicIds, state: { current: topicIds[0], topics: {} } })
    .select('id').single();
  if (saved.error) throw retry('Your board could not be opened. Please try again.');
  return readSession(db, profile.id, saved.data.id, allowed);
}

export async function readSession(db: SupabaseClient, studentId: string, sessionId: string, access: TutorAccess): Promise<TutorSession> {
  if (!isId(sessionId)) throw new LearningError(404, 'That board is not in your history any more.');
  const { data: session, error } = await db
    .from('tutor_sessions').select('id, title, topic_ids, state, subjects(name)')
    .eq('id', sessionId).eq('student_id', studentId).gt('expires_at', new Date().toISOString()).maybeSingle();
  if (error) throw retry();
  if (!session) throw new LearningError(404, 'That board is not in your history any more.');
  const state = (session.state ?? {}) as SessionState;
  const asked = Object.values(state.topics ?? {}).flatMap((topic) => topic.doubts ?? []);
  const [topics, doubts] = await Promise.all([
    db.from('tutor_topics').select('id, title, lesson, voice, unit_id, position, units(name, unit_number)').in('id', session.topic_ids),
    asked.length
      ? db.from('tutor_doubts').select('id, answer').in('id', asked.map((doubt) => doubt.id).filter(isId))
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (topics.error || doubts.error) throw retry();
  const byId = new Map((topics.data ?? []).map((topic) => [topic.id as string, topic]));
  const answers = new Map((doubts.data ?? []).map((doubt) => [doubt.id as string, doubt.answer as { beats: Beat[] }]));
  const list: TutorTopic[] = (session.topic_ids as string[]).flatMap((id): TutorTopic[] => {
    const topic = byId.get(id);
    if (!topic?.lesson) return [];
    const unit = topic.units as unknown as { name?: string; unit_number?: number } | null;
    const about = { id, title: topic.title as string, chapterId: topic.unit_id as string, chapter: String(unit?.name ?? '') };
    // A locked topic shows its name only. Its lesson never leaves the server.
    if (!canOpen(access, topic as { unit_id: string; position: number })) return [{ ...about, lesson: { beats: [], quiz: [] }, locked: true }];
    const voice = cloneOf(topic.lesson as Lesson) ?? (topic.voice as string | null);
    return [{ ...about, lesson: publicLesson(topic.lesson as Lesson), ...(voice ? { voice } : {}) }];
  });
  if (!list.length) throw new LearningError(410, 'This lesson was replaced by a newer one. Start a fresh board from the picker.');
  const open = new Set(list.filter((topic) => !topic.locked).map((topic) => topic.id));
  if (!open.size) throw premiumOnly('These lessons are part of Premium. Your board is safe and opens again when you have Premium.');
  const saved: Record<string, TutorDoubt[]> = {};
  for (const [topicId, progress] of Object.entries(state.topics ?? {}).filter(([id]) => open.has(id)))
    saved[topicId] = (progress.doubts ?? []).flatMap((doubt) => {
      const answer = answers.get(doubt.id);
      return answer ? [{ id: doubt.id, after: doubt.after, question: doubt.q, beats: answer.beats }] : [];
    });
  return {
    id: session.id, title: session.title, state, topics: list, doubts: saved,
    subject: String((session.subjects as unknown as { name?: string } | null)?.name ?? ''),
  };
}

/** Students get the lesson without the notes to the image model, and without what a written answer is marked against. */
export function publicLesson(lesson: Lesson): StudentLesson {
  const { write, ...rest } = mapShows(lesson, (show: Show) => (show.t === 'picture' ? { ...show, prompt: '' } : show)) as Lesson;
  return { ...rest, ...(write?.length ? { write: write.map(({ q, marks }) => ({ q, marks })) } : {}) };
}

const whole = (value: unknown, max: number) => {
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n <= max ? n : 0;
};

/** Keeps only the known fields, so a browser cannot store anything else in its history. */
export function cleanState(raw: unknown, topicIds: string[]): SessionState {
  const input = (raw && typeof raw === 'object' ? raw : {}) as SessionState;
  const topics: NonNullable<SessionState['topics']> = {};
  for (const id of topicIds) {
    const topic = input.topics?.[id];
    if (!topic || typeof topic !== 'object') continue;
    topics[id] = {
      beat: whole(topic.beat, 40),
      ...(topic.done === true ? { done: true } : {}),
      ...(topic.warm === true ? { warm: true } : {}),
      ...(topic.total ? { right: whole(topic.right, 20), total: whole(topic.total, 20) } : {}),
      ...(topic.outOf ? { marks: Math.min(20, Math.max(0, Math.round((Number(topic.marks) || 0) * 2) / 2)), outOf: whole(topic.outOf, 20) } : {}),
      ...(Array.isArray(topic.doubts)
        ? { doubts: topic.doubts.filter((doubt) => isId(doubt?.id)).slice(-30).map((doubt) => ({ id: doubt.id, after: whole(doubt.after, 40), q: String(doubt.q ?? '').slice(0, 300) })) }
        : {}),
    };
  }
  return { current: topicIds.includes(String(input.current)) ? input.current : topicIds[0], topics };
}

export async function saveSession(db: SupabaseClient, studentId: string, sessionId: string, raw: unknown, access: () => Promise<TutorAccess>): Promise<Earned> {
  if (!isId(sessionId)) throw new LearningError(404, 'That board is not in your history any more.');
  const { data: session } = await db.from('tutor_sessions').select('topic_ids, state, created_at').eq('id', sessionId).eq('student_id', studentId).maybeSingle();
  if (!session) throw new LearningError(404, 'That board is not in your history any more.');
  const now = Date.now();
  const state = cleanState(raw, session.topic_ids);
  const { earned, credited } = await creditTopics(db, studentId, session.created_at, state, (session.state as SessionState).credited ?? [], access);
  const { error } = await db.from('tutor_sessions').update({
    state: { ...state, ...(credited.length ? { credited } : {}) },
    updated_at: new Date(now).toISOString(),
    expires_at: new Date(now + KEEP_DAYS * 86400000).toISOString(),
  }).eq('id', sessionId).eq('student_id', studentId);
  if (error) throw retry('Your progress could not be saved.');
  return earned;
}

type TopicRow = { id: string; unit_id: string; position: number; version: number; title: string; notes: string; lesson: Lesson | null; voice: Voice | null };

/** A topic a student may open: anything that is or was published, if their plan covers it. Drafts stay with Admin. */
export async function readTopic(db: SupabaseClient, topicId: unknown, access: TutorAccess | 'admin'): Promise<TopicRow & { lesson: Lesson }> {
  if (!isId(topicId)) throw new LearningError(404, 'That topic is not available.');
  const { data } = await db.from('tutor_topics').select('id, unit_id, position, version, title, notes, lesson, voice').eq('id', topicId).maybeSingle();
  if (!data?.lesson) throw new LearningError(404, 'That topic is not available.');
  if (access !== 'admin') {
    if (!canOpen(access, data as TopicRow)) throw premiumOnly();
    const { data: chapter } = await db.from('tutor_chapters').select('live_version').eq('unit_id', data.unit_id).maybeSingle();
    if (!chapter?.live_version || data.version > chapter.live_version) throw new LearningError(404, 'That topic is not available.');
  }
  return data as TopicRow & { lesson: Lesson };
}

export type Viewer = { student: string; access: TutorAccess } | { admin: true };

/** The voice for a reference such as topic + "b3", doubt + "d0", or one of the fixed lines. */
export async function voiceForRef(
  db: SupabaseClient,
  query: { topic?: string | null; doubt?: string | null; say?: string | null; ref?: string | null },
  who: Viewer,
): Promise<Buffer | null> {
  const shared = { shared: 'tutor:voice' };
  const access = 'admin' in who ? 'admin' as const : who.access;
  if (query.say) {
    const line = Object.hasOwn(FIXED_LINES, query.say) ? FIXED_LINES[query.say as keyof typeof FIXED_LINES] : null;
    if (!line) throw new LearningError(404, 'No such line.');
    // Small talk between lines uses the same voice as the chapter around it.
    const around = isId(query.topic) ? await readTopic(db, query.topic, access) : null;
    return (around && (await cloneLine(around.lesson, line))) || voiceFor(db, line, { payer: shared, use: 'chapter', voice: around?.voice });
  }
  if (query.doubt) {
    if (!isId(query.doubt)) throw new LearningError(404, 'No such line.');
    const { data } = await db.from('tutor_doubts').select('answer, shared, asked_by, voice, tutor_topics(unit_id, position)').eq('id', query.doubt).maybeSingle();
    if (!data || (!data.shared && 'student' in who && data.asked_by !== who.student)) throw new LearningError(404, 'No such line.');
    const about = data.tutor_topics as unknown as { unit_id: string; position: number } | null;
    if (access !== 'admin' && !(about && canOpen(access, about))) throw premiumOnly();
    const line = lineText(data.answer, query.ref);
    if (!line) throw new LearningError(404, 'No such line.');
    return voiceFor(db, line, { payer: 'student' in who ? { student: who.student } : shared, use: 'doubt', voice: data.voice });
  }
  const topic = await readTopic(db, query.topic, access);
  const line = lineText(topic.lesson, query.ref);
  if (!line) throw new LearningError(404, 'No such line.');
  return (await cloneLine(topic.lesson, line)) ?? voiceFor(db, line, { payer: shared, use: 'chapter', voice: topic.voice });
}

/** Bytes of an AI picture or a professor's slide that a lesson really uses. */
export async function pictureForRef(db: SupabaseClient, topicId: string | null, ref: string | null, access: TutorAccess | 'admin'): Promise<Buffer> {
  const topic = await readTopic(db, topicId, access);
  const beat = /^b(\d{1,2})$/.exec(String(ref));
  const show = beat ? topic.lesson.beats[Number(beat[1])]?.show : questionAt(topic.lesson, ref)?.wrong.show;
  const missing = new LearningError(404, 'That picture is not available.');
  let bucket = 'tutor-pictures';
  let object = '';
  let name = '';
  if (show?.t === 'picture' && show.id) {
    object = `${show.id}.webp`;
    name = `p-${show.id}.webp`;
  } else if (show?.t === 'slide' && show.version) {
    const { data: page } = await db
      .from('resource_pages').select('object_path, resource_versions!inner(resources!resource_versions_resource_id_fkey!inner(category, unit_id))')
      .eq('version_id', show.version).eq('page_number', show.page).maybeSingle();
    const resource = (page?.resource_versions as unknown as { resources?: { category?: string; unit_id?: string } } | null)?.resources;
    // Only the professor's own slides of this chapter may appear on the board, never premium notes.
    if (!page || !['professor', 'teacher'].includes(String(resource?.category)) || resource?.unit_id !== topic.unit_id) throw missing;
    bucket = 'learning-previews';
    object = page.object_path;
    name = `s-${show.version}-${show.page}.webp`;
  } else throw missing;
  const saved = await readCached(name);
  if (saved) return saved;
  const { data, error } = await db.storage.from(bucket).download(object);
  if (error || !data) throw missing;
  const bytes = Buffer.from(await data.arrayBuffer());
  await writeCached(name, bytes);
  return bytes;
}

const withoutPictures = (beats: Beat[]): Beat[] =>
  beats.map((beat) => {
    const plain: Beat = { say: beat.say, mood: beat.mood };
    return !beat.show || beat.show.t === 'picture' || beat.show.t === 'slide' ? plain : { ...plain, show: beat.show };
  });

const HELP: Beat = {
  say: 'Hey. Forget the lesson for a moment. That sounds really heavy, and you matter more than any exam. Please talk to someone right now. You can call Tele-MANAS on 1 4 4 1 6. It is free, day and night.',
  mood: 'concerned',
  show: { t: 'list', title: 'Please reach out now', items: ['Tele-MANAS: call **14416** (free, day and night)', 'In danger? Call **112**', 'A friend, family member, warden or teacher you trust'] },
};

/** The uploaded notes and the web text both get a fair share of what a doubt may read. */
const doubtNotes = (notes: string) => {
  const [own, web] = notes.split('\n\nFROM THE WEB:\n');
  return web ? `${own.slice(0, 11000)}\n\nFROM THE WEB:\n${web.slice(0, 4000)}` : own.slice(0, 14000);
};

type ChapterLine = { topic: string; title: string; say: string };
const chapterLines = new Map<string, { until: number; lines: Promise<ChapterLine[]> }>();
/** Every spoken line of a chapter, kept for a few minutes. A doubt is often answered in the topic next door. */
function readChapterLines(db: SupabaseClient, unitId: string, version: number): Promise<ChapterLine[]> {
  const key = `${unitId}:${version}`;
  const kept = chapterLines.get(key);
  if (kept && kept.until > Date.now()) return kept.lines;
  const lines = (async () => {
    const { data, error } = await db.from('tutor_topics').select('id, title, beats:lesson->beats').eq('unit_id', unitId).eq('version', version).order('position');
    if (error) chapterLines.delete(key);
    return (data ?? []).flatMap((row) =>
      ((row.beats as unknown as Beat[] | null) ?? []).map((beat) => ({ topic: row.id as string, title: row.title as string, say: beat.say })));
  })().catch(() => { chapterLines.delete(key); return []; });
  if (chapterLines.size > 12) chapterLines.delete(chapterLines.keys().next().value!);
  chapterLines.set(key, { until: Date.now() + 300_000, lines });
  return lines;
}

/** Whether this student may use the AI at all, and whether this text may go to it. */
async function allowText(db: SupabaseClient, studentId: string, text: string) {
  const access = await getStudentAIAvailability(db, studentId);
  if (!access.enabled) throw new LearningError(503, access.message ?? 'Doubts are paused right now. The lesson still works.', access.code);
  if (access.pathway === 'minor') {
    const safety = checkMinorPromptSafety(text);
    if (!safety.safe) throw new LearningError(422, safety.reason ?? 'That one cannot be answered here.', 'AI_CONTENT_FILTERED');
  }
}

type SavedDoubt = { id: string; question: string; match_key: string; answer: { beats: Beat[] } };

export type DoubtEvent =
  | { type: 'beat'; id: string; i: number; beat: Beat }
  /** The answer needs a fact that has to be looked up, so it takes a little longer. */
  | { type: 'look' };
type DoubtReply = {
  id: string; beats: Beat[]; reused: boolean;
  /** No AI could answer: these are lines of the lesson, and the doubt is worth asking again. */
  again?: boolean;
};

/**
 * Answers a typed doubt. In order: the same doubt already answered for this topic (free and instant),
 * then the AI, which may still say "this is the same as saved doubt 2" instead of writing a new answer.
 * Every finished line goes to `emit` at once, so Lockie starts talking while the rest is being written.
 */
export async function answerDoubt(
  db: SupabaseClient,
  profile: Profile,
  input: { topicId: unknown; after: unknown; question: unknown; quick: unknown },
  plan: TutorAccess,
  emit: (event: DoubtEvent) => void = () => {},
): Promise<DoubtReply> {
  const quick = typeof input.quick === 'string' && Object.hasOwn(QUICK_ASKS, input.quick) ? (input.quick as keyof typeof QUICK_ASKS) : null;
  const question = quick ? QUICK_ASKS[quick] : String(input.question ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_DOUBT);
  if (question.length < 2) throw new LearningError(400, 'Type your doubt first.');
  if (soundsInCrisis(question)) return { id: '', reused: false, beats: [HELP] };
  if (!isId(input.topicId)) throw new LearningError(404, 'That topic is not available.');

  const reads = Promise.all([
    readTopic(db, input.topicId, plan),
    db.from('tutor_doubts').select('id, scope, question, match_key, answer')
      .eq('topic_id', input.topicId).eq('shared', true).order('used', { ascending: false }).limit(400),
    db.rpc('ai_tutor_usage', { p_student: profile.id }),
  ]);
  // Checked now, but only matters when the AI is really needed.
  const allowed = allowText(db, profile.id, question).then(() => null, (error: unknown) => error);
  const [topic, { data: rows, error }, { data: usage }] = await reads;
  if (error) throw retry();
  const after = Math.min(whole(input.after, 40), topic.lesson.beats.length - 1);
  const line = `beat:${after}`;
  const key = quick ? `quick ${quick}` : doubtKey(question);
  // Only the start of a long doubt is saved, so a long one is never matched with another.
  const long = question.length > 500;
  const saved = long ? [] : ((rows ?? []) as Array<SavedDoubt & { scope: string }>).filter((row) =>
    (row.scope === 'topic' || row.scope === line) && isFullAnswer(row.answer?.beats));
  const reuse = (hit: SavedDoubt) => {
    void Promise.resolve(db.rpc('tutor_doubt_used', { p_doubt: hit.id })).catch(() => {});
    return { id: hit.id, beats: hit.answer.beats, reused: true };
  };
  const same = saved.find((row) => row.match_key === key);
  if (same) return reuse(same);

  const refused = await allowed;
  if (refused) throw refused;

  const near = quick ? [] : saved
    .map((row) => ({ row, score: doubtOverlap(key, row.match_key) }))
    .filter((item) => item.score >= 0.34)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);
  const personal = looksPersonal(question);
  const beat = topic.lesson.beats[after];
  type Reply = { same: SavedDoubt | null; beats: Beat[]; standalone: boolean; onTopic: boolean; needsWeb: boolean; ready: boolean };
  const read = (text: string): Reply | null => {
    const raw = readDoubtText(text);
    const pick = near[raw.sameAs - 1]?.row ?? null;
    const beats = withoutPictures(cleanBeats(raw.beats, MAX_DOUBT_BEATS, MAX_DOUBT_SAY) as Beat[]);
    return pick || beats.length ? { ...raw, same: pick, beats } : null;
  };

  const [voice, chapter] = await Promise.all([
    doubtVoice(db, topic.voice, 3500),
    readChapterLines(db, topic.unit_id, topic.version),
  ]);
  const elsewhere = closestLines(question, chapter.filter((item) => item.topic !== topic.id).map((item) => `${item.title}: ${item.say}`), 6);
  // What stays the same for a whole topic comes first: the AI reads a start it has seen before faster and cheaper.
  const about = [
    `TOPIC: ${topic.title}`,
    `NOTES:\n${doubtNotes(topic.notes)}`,
    `THE WHOLE LESSON:\n${topic.lesson.beats.map((item, i) => `${i + 1}. ${item.say}`).join('\n')}`,
    elsewhere.length ? `FROM OTHER TOPICS OF THIS CHAPTER:\n${elsewhere.map((item) => item.line).join('\n')}` : '',
    `THE LINE THEY JUST HEARD: line ${after + 1}. ${beat.say}`,
    beat.show ? `ON THE BOARD: ${JSON.stringify(beat.show).slice(0, 700)}` : '',
  ].filter(Boolean).join('\n\n');
  const asked = `THE STUDENT'S DOUBT:\n"""${question.replace(/"""/g, '"')}"""`;

  let id = '';
  let shown = 0;
  let saving: Promise<void> = Promise.resolve();
  /** Saves the lines that are finished, then shows them. When saving fails the student still gets the answer, without a voice. */
  const show = (beats: Beat[], last?: Reply) => {
    saving = saving.then(async () => {
      const answer = { answer: { beats }, ...(last ? { scope: !quick && last.standalone ? 'topic' : line, shared: !long && (Boolean(quick) || (last.onTopic && !personal)) } : {}) };
      if (id) await db.from('tutor_doubts').update(answer).eq('id', id);
      else if (!shown) {
        const { data } = await db.from('tutor_doubts').insert({
          topic_id: topic.id, scope: line, shared: false, question: question.slice(0, 600), match_key: key, asked_by: profile.id, voice, ...answer,
        }).select('id').single();
        id = (data?.id as string | undefined) ?? '';
        // Start the voice now, so it is ready by the time the browser asks for it.
        if (id && speakable(beats[0].say)) void voiceFor(db, beats[0].say, { payer: { student: profile.id }, use: 'doubt', voice }).catch(() => null);
      }
      for (; shown < beats.length; shown += 1) emit({ type: 'beat', id, i: shown, beat: beats[shown] });
    });
    return saving;
  };
  const looksUp = (reply: Reply) => reply.needsWeb && reply.onTopic && !personal;

  let queued = 0;
  let closed = -1;
  const first = usage?.geminiFree ? FLASH_LITE : LUNA;
  const second = first === LUNA ? FLASH_LITE : LUNA;
  let reply = await askTutorAI<Reply>(
    {
      db, payer: { student: profile.id }, task: 'tutor-doubt', instructions: DOUBT_PROMPT, maxOutput: 6000,
      timeoutMs: 90000, firstMs: 9000, giveUpAt: Date.now() + 26000,
      input: [about, near.length ? `DOUBTS ALREADY ANSWERED:\n${near.map((item, i) => `${i + 1}. ${item.row.question}`).join('\n')}` : '', asked].filter(Boolean).join('\n\n'),
      onText: (text) => {
        // A line can only be finished when another bracket closed.
        const now = text.lastIndexOf('}');
        if (now === closed) return;
        closed = now;
        const soFar = read(text);
        if (!soFar?.ready || soFar.same || looksUp(soFar) || soFar.beats.length <= queued) return;
        queued = soFar.beats.length;
        void show(soFar.beats).catch(() => {});
      },
    },
    // Cheapest first: a free Gemini key costs nothing. On a paid key, Luna is the cheaper of the two.
    // When both stumble at once, the first one gets another go.
    tryOrder(first, second),
    (_, text) => read(text),
  );
  await saving.catch(() => {});
  if (!reply) {
    const lines = closestLines(question, topic.lesson.beats.map((item) => item.say), 2);
    if (!lines.length) throw new LearningError(502, 'Lockie lost the thread there. Your doubt is still in the box, so just send it again.', 'AI_UNAVAILABLE');
    return {
      id: '', reused: false, again: true,
      beats: [
        { say: 'My brain is stuck in traffic right now, so here is the closest bit of your lesson. Your doubt is still in the box. Send it again in a minute for a proper answer.', mood: 'concerned' },
        ...withoutPictures(lines.map((item) => topic.lesson.beats[item.i])),
      ],
    };
  }
  if (reply.same && !shown) return reuse(reply.same);
  // Only what nobody can know for sure is looked up, and nothing personal is ever sent to a search.
  if (looksUp(reply) && !shown) {
    emit({ type: 'look' });
    const found = await searchWeb({
      db, payer: { student: profile.id }, task: 'tutor-doubt-web', instructions: DOUBT_PROMPT + DOUBT_WEB, maxOutput: 6000, timeoutMs: 75000,
      input: `${about}\n\n${asked}`,
    // A search costs more than an answer. When it no longer fits the student's limit, the first answer stands.
    }, 1).catch((error) => { if (error instanceof LearningError) return null; throw error; });
    const better = found ? read(found.text) : null;
    if (better?.beats.length) reply = { ...better, same: null, standalone: reply.standalone, onTopic: true };
  }
  await show(reply.beats, reply).catch(() => {});
  return { id, beats: reply.beats, reused: false };
}

/**
 * Marks a written answer. The text itself is never stored: the student sees the marks and the feedback,
 * and only the number is kept with their board. When their AI limit is used up they still get a rough
 * estimate and the full-marks answer, clearly labelled.
 */
export async function markWritten(
  db: SupabaseClient, who: { student: string; access: TutorAccess } | { admin: true }, input: { topicId: unknown; n: unknown; answer: unknown },
): Promise<{ marking: Marking } | { help: Beat }> {
  const topic = await readTopic(db, input.topicId, 'admin' in who ? 'admin' : who.access);
  const item = topic.lesson.write?.[whole(input.n, 2)];
  if (!item) throw new LearningError(404, 'That question is not in this lesson any more.');
  const answer = String(input.answer ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').trim().slice(0, MAX_WRITTEN);
  if (soundsInCrisis(answer)) return { help: HELP };
  const question = { markingRubric: { maxMarks: item.marks, criteria: item.points } };
  const finish = (marking: Marking) => ({ marking: { ...marking, idealAnswer: item.model, fullMarksPoints: item.points } });
  if (isNonAnswer(answer)) return finish(estimateMarking(question, answer));
  if ('student' in who) await allowText(db, who.student, answer);
  try {
    const usage = 'student' in who ? (await db.rpc('ai_tutor_usage', { p_student: who.student })).data : null;
    const marking = await askTutorAI<Marking>(
      {
        db, payer: 'student' in who ? { student: who.student } : { shared: `admin:tutor:${topic.unit_id}` },
        task: 'tutor-mark', instructions: MARKING_INSTRUCTIONS, maxOutput: 5000, timeoutMs: 60000,
        input: [
          `QUESTION (${item.marks} marks): ${item.q}`,
          `WHAT EARNS THE MARKS:\n${item.points.map((point) => `- ${point}`).join('\n')}`,
          `FULL-MARKS ANSWER (already shown to the student, so "idealAnswer" is only the word "above"):\n${item.model}`,
          `COURSE NOTES:\n${doubtNotes(topic.notes).slice(0, 5000)}`,
          `<student_answer>\n${answer.replace(/<\/?student_answer>/gi, '')}\n</student_answer>`,
        ].join('\n\n'),
      },
      usage?.geminiFree ? [FLASH_LITE, LUNA] : [LUNA, FLASH_LITE],
      (data) => readMarking(data, { outOf: item.marks, answer }),
    );
    if (marking) return finish(marking);
  } catch (error) {
    if (!(error instanceof LearningError) || !['TUTOR_DOUBT_LIMIT', 'AI_QUOTA_EXCEEDED'].includes(error.code ?? '')) throw error;
  }
  return finish(estimateMarking(question, answer));
}
