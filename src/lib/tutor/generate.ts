import 'server-only';
import { randomUUID } from 'node:crypto';
import OpenAI from 'openai';
import sharp from 'sharp';
import type { SupabaseClient } from '@supabase/supabase-js';
import { LearningError } from '@/lib/learning/server';
import { askTutorAI, FLASH_LITE, geminiReady, LUNA, lunaReady, searchWeb } from './ai';
import { openCharge } from './ledger';
import { cleanBeats, cleanLesson, cleanShow, cleanSources, mapShows } from './lesson.mjs';
import {
  addQuestions, applyFixes, applyPunch, insertBeats, isMaths, mergePoints, notesForTopic, lessonLength, MAX_TOPICS, parsePoints, parseTopics, sliceNotes, slideFacts, topicTarget,
  unusedPages, webNeed, type NoteSource, type Point,
} from './generate-helpers.mjs';
import {
  CHECK_PROMPT, MORE_PROMPT, PICTURE_STYLE, planPrompt, POINTS_PROMPT, PUNCH_PROMPT, questionsPrompt, SYLLABUS_PROMPT, WEB_PROMPT, WRITE_PROMPT,
} from './prompts.mjs';
import { chapterSources, chapterSyllabus } from './sources';
import type { Beat, Lesson, Show, WebSource } from './types';

export const chapterPayer = (unitId: string) => ({ shared: `admin:tutor:${unitId}` });
const MAX_PICTURES = 4;
/** Web searches cost money each time, so only the topics with the thinnest notes get one. */
const MAX_WEB_TOPICS = 3;
/** Lines at a time: quick enough, and gentle on a small server. */
const WORKERS = 3;
const pictureModel = () => process.env.TUTOR_PICTURE_MODEL?.trim() || 'gpt-image-2.5-flare';

type Job = { db: SupabaseClient; unitId: string; jobId: string; version: number };

/** Saves progress, and stops quietly when somebody else has taken the job over. */
async function report(job: Job, patch: Record<string, unknown>) {
  const { data } = await job.db
    .from('tutor_chapters')
    .update({ ...patch, job_beat_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq('unit_id', job.unitId)
    .eq('job_id', job.jobId)
    .select('unit_id');
  if (!data?.length) throw new Error('JOB_TAKEN_OVER');
}

/** What a topic must teach. Topics written before checklists existed only have `covers` and `pages`. */
type Brief = {
  covers?: string[]; pages?: string[]; points?: Point[];
  /** wanted: looked up while writing. done: the web text is already in the notes. */
  web?: 'wanted' | 'done'; sources?: WebSource[];
};
type TopicRow = { id: string; position: number; title: string; brief: Brief; notes: string; lesson: Lesson | null };
type Chapter = { subject: string; name: string; titles: string[]; visualPages: number[]; professorVersion: string | null };

const pointsOf = (brief: Brief): Point[] => brief.points ?? (brief.covers ?? []).map((text) => ({ text, from: brief.pages ?? [] }));
const numbered = (points: Point[]) => points.map((point, i) =>
  [`${i + 1}. ${point.text}${point.syllabus ? ' (in the exam syllabus)' : ''}`, ...(point.parts ?? []).map((part) => `   - ${part}`)].join('\n')).join('\n');
const outline = (lesson: Lesson) => lesson.beats.map((beat, n) => `${n}: ${beat.say}${beat.show ? ` | board: ${JSON.stringify(beat.show)}` : ''}`).join('\n');

/** Looks up what the uploaded notes do not explain and keeps it with the topic, so doubts can use it too. */
async function lookUp(db: SupabaseClient, unitId: string, chapter: Chapter, topic: Pick<TopicRow, 'title' | 'brief' | 'notes'>) {
  const found = await searchWeb({
    db, payer: chapterPayer(unitId), task: 'tutor-web', instructions: WEB_PROMPT, maxOutput: 5000, timeoutMs: 100000,
    input: `SUBJECT: ${chapter.subject}\nCHAPTER: ${chapter.name}\nTOPIC: ${topic.title}\nPOINTS:\n${numbered(pointsOf(topic.brief))}`,
  });
  if (!found) return topic;
  return {
    ...topic,
    notes: `${topic.notes}\n\nFROM THE WEB:\n${found.text.slice(0, 9000)}`,
    brief: { ...topic.brief, web: 'done' as const, sources: cleanSources(found.sources) },
  };
}

async function writeTopic(
  db: SupabaseClient, unitId: string, chapter: Chapter, given: Pick<TopicRow, 'title' | 'brief' | 'notes' | 'position'>,
): Promise<{ lesson: Lesson; brief: Brief; notes: string } | null> {
  const payer = chapterPayer(unitId);
  const topic = given.brief.web === 'wanted' ? { ...given, ...(await lookUp(db, unitId, chapter, given)) } : given;
  const points = pointsOf(topic.brief);
  const others = chapter.titles.filter((title) => title !== topic.title);
  const about = [`SUBJECT: ${chapter.subject}`, `CHAPTER: ${chapter.name}`, `TOPIC ${topic.position}: ${topic.title}`].join('\n');
  const mustTeach = `POINTS TO TEACH, every one of them, with everything listed under it:\n${numbered(points)}`;
  const { least, most } = lessonLength(points.length);
  const notes = `NOTES:\n${topic.notes || '(The uploaded material does not explain this. Use what every standard BBA textbook agrees on.)'}`;

  const draft = await askTutorAI<Lesson>(
    {
      db, payer, task: 'tutor-write', instructions: WRITE_PROMPT, maxOutput: 15000, timeoutMs: 170000, effort: 'medium',
      input: [
        about, mustTeach, `LENGTH: ${least} to ${most} beats.`,
        others.length ? `Taught in other lessons, so only mention these if you must: ${others.join('; ')}` : '',
        chapter.visualPages.length
          ? `The professor's slides ${chapter.visualPages.join(', ')} are mostly pictures. If one fits this topic you may show it: {"t":"slide","page":number,"caption"}.`
          : 'Do not use the "slide" form.',
        notes,
      ].filter(Boolean).join('\n\n'),
    },
    [LUNA, LUNA, FLASH_LITE],
    // Much shorter than asked means points were only named instead of taught.
    (data) => {
      const beats = cleanBeats((data as { beats?: unknown })?.beats) as Beat[];
      return beats.length >= Math.max(8, least - 4) && beats.filter((beat) => beat.show).length >= 5 ? { beats, quiz: [] } : null;
    },
  );
  if (!draft) return null;
  let lesson = draft;

  // A second writer with a different sense of humour. Its lines are kept only if no fact went missing.
  if (geminiReady(false)) {
    const punched = await askTutorAI<{ lines: unknown[] }>(
      {
        db, payer, task: 'tutor-punch', instructions: PUNCH_PROMPT, maxOutput: 5000, timeoutMs: 45000,
        input: JSON.stringify({ topic: topic.title, lines: lesson.beats.map((beat, n) => ({ n, say: beat.say })) }),
      },
      [FLASH_LITE],
      (data) => (Array.isArray((data as { lines?: unknown })?.lines) ? (data as { lines: unknown[] }) : null),
    );
    if (punched) lesson = applyPunch(lesson, punched.lines) as Lesson;
  }

  const written = !isMaths(chapter.subject);
  const asked = await askTutorAI<Lesson>(
    {
      db, payer, task: 'tutor-questions', instructions: questionsPrompt(written), maxOutput: 12000, timeoutMs: 120000, effort: 'medium',
      input: [about, mustTeach, `THE LESSON, line by line:\n${outline(lesson)}`, notes].join('\n\n'),
    },
    [LUNA, LUNA, FLASH_LITE],
    (data) => cleanLesson(addQuestions(lesson, data, { written })) as Lesson | null,
  );
  if (!asked) return null;
  lesson = asked;

  type Verdict = { fixes: unknown[]; missing: number[] };
  const checked = await askTutorAI<Verdict>(
    {
      db, payer, task: 'tutor-check', instructions: CHECK_PROMPT, maxOutput: 7000, timeoutMs: 100000,
      input: `${mustTeach}\n\n${notes}\n\nLESSON "${topic.title}":\n${JSON.stringify(lesson)}`,
    },
    [LUNA],
    (data) => {
      const raw = data as { fixes?: unknown; missing?: unknown };
      if (!Array.isArray(raw?.fixes)) return null;
      return { fixes: raw.fixes, missing: (Array.isArray(raw.missing) ? raw.missing : []).map(Number).filter((n) => points[n - 1]) };
    },
  );
  if (checked?.fixes.length) lesson = (cleanLesson(applyFixes(lesson, checked.fixes)) as Lesson | null) ?? lesson;

  let left = new Set(checked?.missing ?? []);
  if (left.size) {
    const more = await askTutorAI<{ lesson: Lesson; taught: number[] }>(
      {
        db, payer, task: 'tutor-more', instructions: MORE_PROMPT, maxOutput: 7000, timeoutMs: 100000, effort: 'medium',
        input: `${about}\n\nMISSING POINTS:\n${[...left].map((n) => `${n}. ${[points[n - 1].text, ...(points[n - 1].parts ?? [])].join(' | ')}`).join('\n')}\n\nTHE LESSON:\n${outline(lesson)}\n\n${notes}`,
      },
      [LUNA, FLASH_LITE],
      (data) => {
        const next = insertBeats(lesson, (data as { parts?: unknown })?.parts) as { lesson: Lesson; taught: number[] };
        return next.taught.length ? next : null;
      },
    );
    if (more) {
      lesson = (cleanLesson(more.lesson) as Lesson | null) ?? lesson;
      left = new Set([...left].filter((n) => !more.taught.includes(n)));
    }
  }
  const sources = topic.brief.sources ?? [];
  return {
    lesson: { ...pinSlides(lesson, chapter), ...(sources.length ? { sources } : {}) },
    notes: topic.notes,
    // Without a verdict nobody knows, so Admin is not told that everything is in.
    brief: { ...topic.brief, points: points.map((point, i) => ({ ...point, taught: checked ? !left.has(i + 1) : undefined })) },
  };
}

/** A slide is shown only from the professor's file, and only a page that was offered. */
function pinSlides(lesson: Lesson, chapter: Pick<Chapter, 'visualPages' | 'professorVersion'>): Lesson {
  return mapShows(lesson, (show: Show, ref: string): Show | undefined => {
    // Pictures are drawn for the lesson's own lines only.
    if (show.t === 'picture' && !ref.startsWith('b')) return sketchInstead(show);
    if (show.t !== 'slide') return show;
    if (chapter.professorVersion && chapter.visualPages.includes(show.page)) return { ...show, version: chapter.professorVersion };
    return show.caption ? { t: 'note', text: show.caption } : undefined;
  }) as Lesson;
}

/** Draws one picture and stores it. Returns its id, or null when it could not be made. */
export async function drawPicture(db: SupabaseClient, unitId: string, prompt: string): Promise<string | null> {
  if (!lunaReady() || !prompt) return null;
  const words = PICTURE_STYLE + prompt;
  const settle = await openCharge(db, chapterPayer(unitId), { task: 'tutor-picture', model: 'gpt-image-2.5-flare', input: words.length / 3, output: 400 });
  if (!settle) return null;
  try {
    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, maxRetries: 0 });
    const reply = await client.images.generate(
      { model: pictureModel(), prompt: words, size: '1024x1024', quality: 'low', n: 1, output_format: 'webp' },
      { signal: AbortSignal.timeout(90000) },
    );
    await settle('success', { input: reply.usage?.input_tokens ?? 0, visible: reply.usage?.output_tokens ?? 0 }, 200);
    const bytes = reply.data?.[0]?.b64_json;
    if (!bytes) return null;
    const image = await sharp(Buffer.from(bytes, 'base64')).resize(900, 900, { fit: 'inside' }).webp({ quality: 78 }).toBuffer();
    const id = randomUUID();
    const { error } = await db.storage.from('tutor-pictures').upload(`${id}.webp`, image, { contentType: 'image/webp' });
    if (error) {
      console.warn('AI Tutor picture was not saved', { message: error.message });
      return null;
    }
    return id;
  } catch (error) {
    const http = Number((error as { status?: number })?.status) || null;
    await settle('failed', http ? { input: 0 } : undefined, http);
    console.warn('AI Tutor picture failed', { http });
    return null;
  }
}

/** A picture that could not be drawn becomes a hand sketch, so the board never has a hole in it. */
export const sketchInstead = (show: Extract<Show, { t: 'picture' }>): Show =>
  cleanShow({ t: 'sketch', title: '', items: [{ icon: show.icon, label: show.caption || 'Picture this' }], link: 'none' }) as Show;

async function drawPictures(job: Job, topics: Array<{ id: string; lesson: Lesson }>) {
  let left = MAX_PICTURES;
  for (const topic of topics) {
    let changed = false;
    const beats: Beat[] = [];
    for (const beat of topic.lesson.beats) {
      if (beat.show?.t !== 'picture' || beat.show.id) {
        beats.push(beat);
        continue;
      }
      const id = left > 0 ? await drawPicture(job.db, job.unitId, beat.show.prompt) : null;
      if (id) left -= 1;
      changed = true;
      beats.push({ ...beat, show: id ? { ...beat.show, id } : sketchInstead(beat.show) });
      await report(job, {});
    }
    if (changed) await job.db.from('tutor_topics').update({ lesson: { ...topic.lesson, beats } }).eq('id', topic.id);
  }
}

/** What the shared ledger says this chapter has cost so far, in rupees. Free Gemini calls count as zero. */
export async function chapterCost(db: SupabaseClient, unitId: string): Promise<number> {
  const { data } = await db
    .from('ai_gateway_operations')
    .select('ai_gateway_attempts(model, standard_inr, account_charge_is_free)')
    .eq('owner', chapterPayer(unitId).shared)
    .limit(1000);
  let total = 0;
  for (const row of data ?? [])
    for (const call of (row.ai_gateway_attempts ?? []) as Array<{ model: string; standard_inr: number | null; account_charge_is_free: boolean | null }>)
      if (!(call.model.startsWith('gemini') && call.account_charge_is_free)) total += Number(call.standard_inr ?? 0);
  return total;
}

async function chapterInfo(db: SupabaseClient, unitId: string) {
  const { data } = await db.from('units').select('id, name, subject_id, subjects(name)').eq('id', unitId).maybeSingle();
  if (!data) throw new LearningError(404, 'That chapter no longer exists.');
  const subject = data.subjects as unknown as { name?: string } | null;
  return { name: String(data.name), subjectId: String(data.subject_id), subject: String(subject?.name ?? '') };
}

/** Admin pressed the button: books the job. The caller then runs it in the background. */
export async function startChapterJob(db: SupabaseClient, unitId: string): Promise<Job & { resume: boolean }> {
  if (!lunaReady()) throw new LearningError(503, 'OpenAI is not switched on for this server, so lessons cannot be written yet.', 'AI_NOT_CONFIGURED');
  const info = await chapterInfo(db, unitId);
  const sources = await chapterSources(db, unitId);
  if (!sources.length)
    throw new LearningError(422, 'This chapter has no published file with readable text yet. Upload the PPT or notes in Notes & Materials first.', 'NO_SOURCES');
  await db.from('tutor_chapters').upsert({ unit_id: unitId, subject_id: info.subjectId }, { onConflict: 'unit_id', ignoreDuplicates: true });
  const jobId = randomUUID();
  const { data: claimed, error } = await db.rpc('tutor_claim_job', { p_unit: unitId, p_job: jobId });
  if (error) throw new LearningError(503, 'The lesson writer could not start. Please try again.');
  if (!claimed) throw new LearningError(409, 'Lockie is already writing this chapter.', 'ALREADY_RUNNING');

  const { data: chapter } = await db.from('tutor_chapters').select('live_version, draft_version').eq('unit_id', unitId).single();
  const live = Number(chapter?.live_version ?? 0);
  const draft = Number(chapter?.draft_version ?? 0);
  // Pick up a run that broke halfway instead of paying for the same topics twice.
  let resume = false;
  if (draft > live) {
    const { data: rows } = await db.from('tutor_topics').select('id, lesson').eq('unit_id', unitId).eq('version', draft);
    // A plan with too many topics is left behind: planning again costs less than finishing it.
    resume = Boolean(rows?.length && rows.length <= MAX_TOPICS && rows.some((row) => !row.lesson));
  }
  const version = resume ? draft : Math.max(live, draft) + 1;
  await db.from('tutor_chapters').update({
    draft_version: version,
    job_step: resume ? 'Picking up where it stopped' : 'Reading the notes',
    ...(resume ? {} : { job_done: 0, job_total: 0 }),
    sources: sources.map(({ letter, title, category }) => ({ letter, title, category })),
  }).eq('unit_id', unitId);
  return { db, unitId, jobId, version, resume };
}

/** Runs a few jobs at a time and keeps the order of the answers. */
async function inTurns<T, R>(items: T[], work: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  let at = 0;
  const worker = async () => {
    for (let i = at++; i < items.length; i = at++) out[i] = await work(items[i]);
  };
  await Promise.all(Array.from({ length: WORKERS }, worker));
  return out;
}

/** Reads every page and the syllabus, and sorts everything they contain into topics. Nothing is dropped on the way. */
async function planChapter(job: Job, info: { subject: string; subjectId: string; name: string }, sources: NoteSource[]) {
  const { db, unitId } = job;
  const payer = chapterPayer(unitId);
  const head = `SUBJECT: ${info.subject}\nCHAPTER: ${info.name}`;
  const read = async (slices: string[], label: string) => {
    let done = 0;
    const lists = await inTurns(slices, async (text) => {
      const points = await askTutorAI<Point[]>(
        { db, payer, task: 'tutor-points', instructions: POINTS_PROMPT, input: `${head}\n\nNOTES:\n${text}`, maxOutput: 9000, timeoutMs: 110000 },
        [LUNA, LUNA, FLASH_LITE],
        (data) => parsePoints(data),
      );
      if (!points) throw new Error('READ_FAILED');
      done += 1;
      await report(job, { job_step: `${label} (${done} of ${slices.length})` });
      return points;
    });
    return lists;
  };
  await report(job, { job_step: 'Reading every page' });
  let points = mergePoints(await read(sliceNotes(sources), 'Reading every page')) as Point[];
  const skipped = sliceNotes(unusedPages(sources, points));
  if (skipped.length) points = mergePoints([points, ...(await read(skipped, 'Looking again at pages with nothing found'))]) as Point[];

  await report(job, { job_step: 'Checking the syllabus' });
  const syllabus = await chapterSyllabus(db, unitId, info.subjectId);
  if (syllabus.text || syllabus.files.length) {
    type Items = Array<{ text: string; points: number[] }>;
    const ask = {
      db, payer, task: 'tutor-syllabus', instructions: SYLLABUS_PROMPT, maxOutput: 7000, timeoutMs: 110000,
      input: `${head}\nOTHER CHAPTERS OF THIS SUBJECT: ${syllabus.others.join('; ') || 'none'}\n\nSYLLABUS:\n${syllabus.text || '(in the attached file)'}\n\nPOINTS ALREADY FOUND:\n${numbered(points)}`,
    };
    const accept = (data: unknown): Items | null => {
      const items = (data as { items?: unknown })?.items;
      if (!Array.isArray(items)) return null;
      return items.map((item) => ({
        text: String(item?.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 260),
        points: (Array.isArray(item?.points) ? item.points : []).map(Number).filter((n: number) => points[n - 1]),
      })).filter((item) => item.text.length > 3);
    };
    const items = (syllabus.files.length ? await askTutorAI<Items>({ ...ask, files: syllabus.files }, [LUNA], accept) : null)
      ?? (syllabus.text ? await askTutorAI<Items>(ask, [LUNA, LUNA, FLASH_LITE], accept) : null);
    if (!items && syllabus.text) throw new Error('READ_FAILED');
    for (const item of items ?? []) for (const n of item.points) points[n - 1].syllabus = true;
    points = mergePoints([points, (items ?? []).filter((item) => !item.points.length).map((item) => ({ text: item.text, from: [], syllabus: true }))]) as Point[];
  }
  if (points.length < 4) throw new Error('TOO_LITTLE');

  await report(job, { job_step: `Sorting ${points.length} points into topics` });
  const topics = await askTutorAI(
    { db, payer, task: 'tutor-plan', instructions: planPrompt(topicTarget(points.length), MAX_TOPICS), effort: 'medium', input: `${head}\n\nPOINTS:\n${numbered(points)}`, maxOutput: 9000, timeoutMs: 120000 },
    [LUNA, LUNA, FLASH_LITE],
    (data) => parseTopics(data, points),
  );
  if (!topics) throw new Error('PLAN_FAILED');
  const planned = topics.map((topic) => {
    const notes = notesForTopic(sources, topic);
    return { ...topic, notes, need: webNeed(topic.points, notes) };
  });
  const thin = new Set(planned.filter((topic) => topic.need > 0).sort((a, b) => b.need - a.need).slice(0, MAX_WEB_TOPICS));
  return planned.map((topic) => ({
    title: topic.title, notes: topic.notes,
    brief: { points: topic.points, ...(thin.has(topic) ? { web: 'wanted' as const } : {}) } satisfies Brief,
  }));
}

export async function runChapterJob(job: Job & { resume: boolean }) {
  const { db, unitId, version } = job;
  // Long steps say nothing for a while, so this keeps telling everybody the job is alive.
  const pulse = setInterval(() => void report(job, {}).catch(() => {}), 60000);
  try {
    const [info, sources] = await Promise.all([chapterInfo(db, unitId), chapterSources(db, unitId)]);
    if (!job.resume) {
      const plan = await planChapter(job, info, sources);
      const { error } = await db.from('tutor_topics').insert(
        plan.map((topic, i) => ({ unit_id: unitId, version, position: i + 1, title: topic.title, brief: topic.brief, notes: topic.notes })),
      );
      if (error) throw new Error('PLAN_NOT_SAVED');
    }

    const { data: rows } = await db
      .from('tutor_topics').select('id, position, title, brief, notes, lesson')
      .eq('unit_id', unitId).eq('version', version).order('position');
    const topics = (rows ?? []) as TopicRow[];
    const waiting = topics.filter((topic) => !topic.lesson);
    let done = topics.length - waiting.length;
    const label = () => `Writing topic ${Math.min(done + 1, topics.length)} of ${topics.length}`;
    await report(job, { job_total: topics.length, job_done: done, job_step: label() });

    const chapter = {
      subject: info.subject, name: info.name, titles: topics.map((topic) => topic.title),
      ...slideFacts(sources),
    };
    let failed = 0;
    const worker = async () => {
      for (let topic = waiting.shift(); topic; topic = waiting.shift()) {
        const made = await writeTopic(db, unitId, chapter, topic);
        if (!made) {
          failed += 1;
          continue;
        }
        const { error } = await db.from('tutor_topics').update(made).eq('id', topic.id);
        if (error) throw new Error('TOPIC_NOT_SAVED');
        topic.lesson = made.lesson;
        done += 1;
        await report(job, { job_done: done, job_step: label() });
      }
    };
    await Promise.all(Array.from({ length: WORKERS }, worker));
    if (failed) throw new Error('TOPICS_FAILED');
    await report(job, { job_step: 'Drawing the pictures' });
    await drawPictures(job, topics.map((topic) => ({ id: topic.id, lesson: topic.lesson! })));
    await report(job, { job_status: 'ready', job_step: 'Ready to check and publish', cost_inr: await chapterCost(db, unitId) });
  } catch (error) {
    const code = error instanceof Error ? error.message : '';
    if (code === 'JOB_TAKEN_OVER') return;
    console.error('AI Tutor chapter job failed', { unitId, code: code.slice(0, 80) });
    const message = code === 'TOPICS_FAILED'
      ? 'Some topics could not be written. Press Continue and only the missing ones are written again.'
      : code === 'TOO_LITTLE'
        ? 'The files of this chapter hold almost no readable text. Upload the PPT or notes as text, not as photos, and try again.'
        : 'Lockie stopped halfway. Press Continue to pick up from here, nothing finished is lost.';
    await report(job, { job_status: 'failed', job_error: message, cost_inr: await chapterCost(db, unitId).catch(() => 0) }).catch(() => {});
  } finally {
    clearInterval(pulse);
  }
}

export const REWRITING = 'Rewriting';

/** Books one topic to be written again. It takes a few minutes, so it runs in the background like a chapter. */
export async function startRewrite(db: SupabaseClient, unitId: string, topicId: string): Promise<Job & { topicId: string }> {
  if (!lunaReady()) throw new LearningError(503, 'OpenAI is not switched on for this server, so lessons cannot be written yet.', 'AI_NOT_CONFIGURED');
  const { data: topic } = await db.from('tutor_topics').select('id, version, position').eq('id', topicId).eq('unit_id', unitId).maybeSingle();
  if (!topic) throw new LearningError(404, 'That topic no longer exists.');
  const { data: chapter } = await db.from('tutor_chapters').select('job_status').eq('unit_id', unitId).maybeSingle();
  if (chapter?.job_status === 'failed') throw new LearningError(409, 'This chapter is not finished yet. Go back and press Continue first.');
  const jobId = randomUUID();
  const { data: claimed, error } = await db.rpc('tutor_claim_job', { p_unit: unitId, p_job: jobId });
  if (error) throw new LearningError(503, 'The lesson writer could not start. Please try again.');
  if (!claimed) throw new LearningError(409, 'Lockie is already writing in this chapter. Give it a few minutes.', 'ALREADY_RUNNING');
  await db.from('tutor_chapters').update({ job_step: `${REWRITING} topic ${topic.position}`, job_done: 0, job_total: 1 }).eq('unit_id', unitId);
  return { db, unitId, jobId, version: topic.version, topicId };
}

/** Writes one topic again and leaves the rest of the chapter alone. The old one stays until the new one is complete. */
export async function runRewrite(job: Job & { topicId: string }): Promise<boolean> {
  const { db, unitId, topicId } = job;
  const pulse = setInterval(() => void report(job, {}).catch(() => {}), 60000);
  let problem = 'The AI did not send back a usable lesson. The old one is untouched, so please try again.';
  let saved = false;
  try {
    const [info, sources, { data: siblings }] = await Promise.all([
      chapterInfo(db, unitId),
      chapterSources(db, unitId),
      db.from('tutor_topics').select('id, position, title, brief, notes, lesson').eq('unit_id', unitId).eq('version', job.version),
    ]);
    const topic = (siblings as TopicRow[] | null)?.find((row) => row.id === topicId);
    if (topic) {
      // Fresh notes, so files and explanations added since the first time count too. Web text already paid for is kept.
      const points = pointsOf(topic.brief);
      const web = topic.brief.web === 'done' ? topic.notes.split('\n\nFROM THE WEB:\n')[1] : undefined;
      const notes = notesForTopic(sources, { title: topic.title, points, pages: topic.brief.pages }) || topic.notes.split('\n\nFROM THE WEB:\n')[0];
      const brief: Brief = { ...topic.brief, points, web: web ? 'done' : webNeed(points, notes) > 0 ? 'wanted' : undefined };
      const made = await writeTopic(
        db, unitId,
        { subject: info.subject, name: info.name, titles: (siblings ?? []).map((row) => row.title), ...slideFacts(sources) },
        { ...topic, brief, notes: web ? `${notes}\n\nFROM THE WEB:\n${web}` : notes },
      );
      if (made) {
        const beats: Beat[] = [];
        for (const beat of made.lesson.beats) {
          if (beat.show?.t !== 'picture') beats.push(beat);
          else {
            const id = await drawPicture(db, unitId, beat.show.prompt);
            beats.push({ ...beat, show: id ? { ...beat.show, id } : sketchInstead(beat.show) });
          }
        }
        const { error } = await db.from('tutor_topics').update({ ...made, lesson: { ...made.lesson, beats }, edited_at: null }).eq('id', topicId);
        if (error) problem = 'The new lesson could not be saved. Please try again.';
        else saved = true;
      }
    }
  } catch (error) {
    if (error instanceof Error && error.message === 'JOB_TAKEN_OVER') return false;
    console.error('AI Tutor topic rewrite failed', { unitId, name: error instanceof Error ? error.name : 'unknown' });
  } finally {
    clearInterval(pulse);
    await report(job, {
      job_status: 'ready', job_step: 'Ready to check and publish', job_error: saved ? '' : problem, cost_inr: await chapterCost(db, unitId).catch(() => 0),
    }).catch(() => {});
  }
  return saved;
}
