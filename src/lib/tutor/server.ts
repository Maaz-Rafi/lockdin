import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getStudentAIAvailability } from '@/lib/ai/gateway';
import { checkMinorPromptSafety } from '@/lib/ai/safety.mjs';
import { soundsInCrisis } from '@/lib/guide/lockie-voice.mjs';
import { getEffectiveStudentSemester } from '@/lib/learning/semester-scope';
import { LearningError, type StudentContext } from '@/lib/learning/server';
import { canOpen, claimFreeLesson, premiumOnly, type TutorAccess } from './access';
import { askTutorAI, FLASH_LITE, LUNA } from './ai';
import { readCached, writeCached } from './cache';
import { cleanBeats, doubtKey, doubtOverlap, FIXED_LINES, lineText, looksPersonal, QUICK_ASKS, speakable } from './lesson.mjs';
import { DOUBT_PROMPT } from './prompts.mjs';
import { doubtVoice, voiceFor, type Voice } from './voice';
import type { Beat, Lesson, SessionState, Show, TutorDoubt, TutorSession, TutorTopic } from './types';

type Profile = StudentContext['profile'];

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const isId = (value: unknown): value is string => typeof value === 'string' && UUID.test(value);

const KEEP_DAYS = 90;
const retry = (message = 'That did not load. Please try again.') => new LearningError(503, message);

/** Subjects of the student's semester that have at least one published AI Tutor chapter. */
export async function tutorCatalog(db: SupabaseClient, profile: Profile, access: TutorAccess) {
  const [subjects, units, chapters, semester, sessions] = await Promise.all([
    db.from('subjects').select('id, name, semester, sort_order').eq('status', 'published').order('sort_order'),
    db.from('units').select('id, name, unit_number, subject_id, sort_order').eq('status', 'published').order('sort_order').order('unit_number'),
    db.from('tutor_chapters').select('unit_id, live_version').not('live_version', 'is', null),
    getEffectiveStudentSemester(db, profile),
    listSessions(db, profile.id),
  ]);
  if (subjects.error || units.error || chapters.error) throw retry();
  const live = new Map((chapters.data ?? []).map((row) => [row.unit_id as string, Number(row.live_version)]));
  const topics = live.size
    ? await db.from('tutor_topics').select('unit_id, version, title').in('unit_id', [...live.keys()]).order('position')
    : { data: [], error: null };
  if (topics.error) throw retry();
  const mine = (subjects.data ?? []).filter((subject) =>
    semester.allowedSubjectIds.size ? semester.allowedSubjectIds.has(subject.id) : !subject.semester || subject.semester === semester.semesterNumber,
  );
  return {
    subjects: mine.map((subject) => ({
      id: subject.id as string,
      name: subject.name as string,
      chapters: (units.data ?? [])
        .filter((unit) => unit.subject_id === subject.id)
        .map((unit) => ({
          id: unit.id as string,
          number: Number(unit.unit_number),
          name: unit.name as string,
          topics: (topics.data ?? [])
            .filter((topic) => topic.unit_id === unit.id && topic.version === live.get(unit.id))
            .map((topic) => topic.title as string),
        })),
    })),
    sessions,
    access,
  };
}

export async function listSessions(db: SupabaseClient, studentId: string) {
  // Old boards leave on their own: 90 days after they were last opened.
  await db.from('tutor_sessions').delete().eq('student_id', studentId).lt('expires_at', new Date().toISOString());
  const { data } = await db
    .from('tutor_sessions').select('id, title, topic_ids, state, updated_at, subjects(name)')
    .eq('student_id', studentId).order('updated_at', { ascending: false }).limit(60);
  return (data ?? []).map((row) => ({
    id: row.id as string,
    title: row.title as string,
    subject: String((row.subjects as unknown as { name?: string } | null)?.name ?? ''),
    topics: (row.topic_ids as string[]).length,
    done: Object.values((row.state as SessionState).topics ?? {}).filter((topic) => topic.done).length,
    updatedAt: row.updated_at as string,
  }));
}

export async function createSession(db: SupabaseClient, profile: Profile, unitIds: string[], access: TutorAccess) {
  // Without Premium a board holds one chapter: the free one, or the first one they picked.
  const ids = [...new Set(unitIds)].slice(0, access.premium ? undefined : 1);
  if (!ids.length || ids.length > 20 || !ids.every(isId)) throw new LearningError(400, 'Pick at least one chapter first.');
  const [units, chapters] = await Promise.all([
    db.from('units').select('id, name, unit_number, subject_id, sort_order').in('id', ids).eq('status', 'published').order('sort_order').order('unit_number'),
    db.from('tutor_chapters').select('unit_id, live_version').in('unit_id', ids).not('live_version', 'is', null),
  ]);
  if (units.error || chapters.error) throw retry();
  const live = new Map((chapters.data ?? []).map((row) => [row.unit_id as string, Number(row.live_version)]));
  const ready = (units.data ?? []).filter((unit) => live.has(unit.id));
  if (!ready.length || new Set(ready.map((unit) => unit.subject_id)).size > 1)
    throw new LearningError(409, 'That chapter is not ready in AI Tutor yet. Pick another one.');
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
    return [{ ...about, lesson: publicLesson(topic.lesson as Lesson), ...(topic.voice ? { voice: topic.voice as string } : {}) }];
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

/** The picture prompt is the writer's note to the image model; students only need the picture. */
export function publicLesson(lesson: Lesson): Lesson {
  const tidy = <T extends { show?: Show }>(part: T): T =>
    part.show?.t === 'picture' ? { ...part, show: { ...part.show, prompt: '' } } : part;
  return {
    beats: lesson.beats.map(tidy),
    quiz: lesson.quiz.map((item) => ({ ...item, wrong: tidy(item.wrong) })),
  };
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
      ...(topic.total ? { right: whole(topic.right, 10), total: whole(topic.total, 10) } : {}),
      ...(Array.isArray(topic.doubts)
        ? { doubts: topic.doubts.filter((doubt) => isId(doubt?.id)).slice(-30).map((doubt) => ({ id: doubt.id, after: whole(doubt.after, 40), q: String(doubt.q ?? '').slice(0, 300) })) }
        : {}),
    };
  }
  return { current: topicIds.includes(String(input.current)) ? input.current : topicIds[0], topics };
}

export async function saveSession(db: SupabaseClient, studentId: string, sessionId: string, state: unknown) {
  if (!isId(sessionId)) throw new LearningError(404, 'That board is not in your history any more.');
  const { data: session } = await db.from('tutor_sessions').select('topic_ids').eq('id', sessionId).eq('student_id', studentId).maybeSingle();
  if (!session) throw new LearningError(404, 'That board is not in your history any more.');
  const now = Date.now();
  const { error } = await db.from('tutor_sessions').update({
    state: cleanState(state, session.topic_ids),
    updated_at: new Date(now).toISOString(),
    expires_at: new Date(now + KEEP_DAYS * 86400000).toISOString(),
  }).eq('id', sessionId).eq('student_id', studentId);
  if (error) throw retry('Your progress could not be saved.');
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
    const voice = isId(query.topic) ? (await readTopic(db, query.topic, access)).voice : null;
    return voiceFor(db, line, { payer: shared, use: 'chapter', voice });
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
  return voiceFor(db, line, { payer: shared, use: 'chapter', voice: topic.voice });
}

/** Bytes of an AI picture or a professor's slide that a lesson really uses. */
export async function pictureForRef(db: SupabaseClient, topicId: string | null, ref: string | null, access: TutorAccess | 'admin'): Promise<Buffer> {
  const topic = await readTopic(db, topicId, access);
  const [, kind, n] = /^([bq])(\d{1,2})$/.exec(String(ref)) ?? [];
  const show = kind === 'b' ? topic.lesson.beats[Number(n)]?.show : kind === 'q' ? topic.lesson.quiz[Number(n)]?.wrong.show : undefined;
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

type SavedDoubt = { id: string; question: string; match_key: string; answer: { beats: Beat[] } };

/**
 * Answers a typed doubt. In order: the same doubt already answered for this topic (free and instant),
 * then the AI, which may still say "this is the same as saved doubt 2" instead of writing a new answer.
 */
export async function answerDoubt(
  db: SupabaseClient,
  profile: Profile,
  input: { topicId: unknown; after: unknown; question: unknown; quick: unknown },
  plan: TutorAccess,
): Promise<{ id: string; beats: Beat[]; reused: boolean }> {
  const topic = await readTopic(db, input.topicId, plan);
  const after = Math.min(whole(input.after, 40), topic.lesson.beats.length - 1);
  const quick = typeof input.quick === 'string' && Object.hasOwn(QUICK_ASKS, input.quick) ? (input.quick as keyof typeof QUICK_ASKS) : null;
  const question = quick ? QUICK_ASKS[quick] : String(input.question ?? '').replace(/\s+/g, ' ').trim().slice(0, 500);
  if (question.length < 2) throw new LearningError(400, 'Type your doubt first.');

  if (soundsInCrisis(question)) {
    return {
      id: '',
      reused: false,
      beats: [{
        say: 'Hey. Forget the lesson for a moment. That sounds really heavy, and you matter more than any exam. Please talk to someone right now. You can call Tele-MANAS on 1 4 4 1 6. It is free, day and night.',
        mood: 'concerned',
        show: { t: 'list', title: 'Please reach out now', items: ['Tele-MANAS: call **14416** (free, day and night)', 'In danger? Call **112**', 'A friend, family member, warden or teacher you trust'] },
      }],
    };
  }

  const line = `beat:${after}`;
  const key = quick ? `quick ${quick}` : doubtKey(question);
  const { data: rows, error } = await db
    .from('tutor_doubts').select('id, question, match_key, answer')
    .eq('topic_id', topic.id).eq('shared', true).in('scope', ['topic', line]).order('used', { ascending: false }).limit(300);
  if (error) throw retry();
  const saved = (rows ?? []) as SavedDoubt[];
  const reuse = async (hit: SavedDoubt) => {
    await db.rpc('tutor_doubt_used', { p_doubt: hit.id });
    return { id: hit.id, beats: hit.answer.beats, reused: true };
  };
  const same = saved.find((row) => row.match_key === key);
  if (same) return reuse(same);

  const access = await getStudentAIAvailability(db, profile.id);
  if (!access.enabled) throw new LearningError(503, access.message ?? 'Doubts are paused right now. The lesson still works.', access.code);
  if (access.pathway === 'minor') {
    const safety = checkMinorPromptSafety(question);
    if (!safety.safe) throw new LearningError(422, safety.reason ?? 'That one cannot be answered here.', 'AI_CONTENT_FILTERED');
  }

  const near = quick ? [] : saved
    .map((row) => ({ row, score: doubtOverlap(key, row.match_key) }))
    .filter((item) => item.score >= 0.34)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);
  const { data: usage } = await db.rpc('ai_tutor_usage', { p_student: profile.id });
  const beat = topic.lesson.beats[after];
  type Reply = { same: SavedDoubt | null; beats: Beat[]; standalone: boolean; onTopic: boolean };
  const reply = await askTutorAI<Reply>(
    {
      db, payer: { student: profile.id }, task: 'tutor-doubt', instructions: DOUBT_PROMPT, maxOutput: 1600, timeoutMs: 14000,
      input: [
        `TOPIC: ${topic.title}`,
        `NOTES:\n${topic.notes.slice(0, 6000)}`,
        `THE LESSON SO FAR:\n${topic.lesson.beats.slice(0, after + 1).map((item) => item.say).join('\n').slice(-1800)}`,
        `THE LINE THEY JUST HEARD: ${beat.say}`,
        beat.show ? `ON THE BOARD: ${JSON.stringify(beat.show).slice(0, 500)}` : '',
        near.length ? `DOUBTS ALREADY ANSWERED:\n${near.map((item, i) => `${i + 1}. ${item.row.question}`).join('\n')}` : '',
        `THE STUDENT'S DOUBT:\n"""${question.replace(/"""/g, '"')}"""`,
      ].filter(Boolean).join('\n\n'),
    },
    // Cheapest first: a free Gemini key costs nothing. On a paid key, Luna is the cheaper of the two.
    usage?.geminiFree ? [FLASH_LITE, LUNA] : [LUNA, FLASH_LITE],
    (data) => {
      const raw = data as { same_as?: unknown; standalone?: unknown; on_topic?: unknown; beats?: unknown };
      const pick = near[Number(raw.same_as) - 1]?.row ?? null;
      const beats = withoutPictures(cleanBeats(raw.beats, 3) as Beat[]);
      return pick || beats.length ? { same: pick, beats, standalone: raw.standalone === true, onTopic: raw.on_topic !== false } : null;
    },
  );
  if (!reply) throw new LearningError(502, 'Lockie lost the thread there. Ask again in a few seconds.', 'AI_UNAVAILABLE');
  if (reply.same) return reuse(reply.same);

  const voice = await doubtVoice(db, topic.voice, reply.beats.map((item) => item.say));
  const { data: row, error: saveError } = await db.from('tutor_doubts').insert({
    topic_id: topic.id,
    scope: !quick && reply.standalone ? 'topic' : line,
    question, match_key: key, answer: { beats: reply.beats },
    shared: Boolean(quick) || (reply.onTopic && !looksPersonal(question)),
    asked_by: profile.id, voice,
  }).select('id').single();
  if (saveError) throw retry('The answer could not be saved. Please ask again.');
  // Start the voice now, so it is ready by the time the browser asks for it.
  if (speakable(reply.beats[0].say)) void voiceFor(db, reply.beats[0].say, { payer: { student: profile.id }, use: 'doubt', voice }).catch(() => null);
  return { id: row.id, beats: reply.beats, reused: false };
}
