import 'server-only';
import { randomUUID } from 'node:crypto';
import OpenAI from 'openai';
import sharp from 'sharp';
import type { SupabaseClient } from '@supabase/supabase-js';
import { LearningError } from '@/lib/learning/server';
import { askTutorAI, FLASH_LITE, geminiReady, LUNA, lunaReady } from './ai';
import { openCharge } from './ledger';
import { cleanLesson, cleanShow } from './lesson.mjs';
import { applyFixes, applyPunch, buildNotes, notesForTopic, parsePlan, type NoteSource } from './generate-helpers.mjs';
import { CHECK_PROMPT, PICTURE_STYLE, planPrompt, PUNCH_PROMPT, WRITE_PROMPT } from './prompts.mjs';
import type { Beat, Lesson, Show } from './types';

export const chapterPayer = (unitId: string) => ({ shared: `admin:tutor:${unitId}` });
const MAX_PICTURES = 4;
const pictureModel = () => process.env.TUTOR_PICTURE_MODEL?.trim() || 'gpt-image-2.5-flare';

const LETTER: Record<string, 'P' | 'L' | 'S'> = {
  professor: 'P', teacher: 'P', premium_lockdin: 'L', premium: 'L', short_written: 'S', student: 'S',
};

/** Every published file of the chapter that has readable text: professor's PPT, premium notes, short notes. */
export async function chapterSources(db: SupabaseClient, unitId: string): Promise<NoteSource[]> {
  const { data: files, error } = await db
    .from('resources')
    .select('id, title, category, active_version_id, updated_at')
    .eq('unit_id', unitId)
    .eq('status', 'published')
    .not('active_version_id', 'is', null)
    .order('updated_at', { ascending: false });
  if (error) throw new LearningError(503, 'The chapter files could not be read. Please try again.');
  const wanted = (files ?? []).filter((file) => LETTER[file.category]);
  if (!wanted.length) return [];
  const { data: chunks, error: chunkError } = await db
    .from('document_chunks')
    .select('version_id, page_number, chunk_index, content')
    .in('version_id', wanted.map((file) => file.active_version_id))
    .order('chunk_index')
    .limit(1000);
  if (chunkError) throw new LearningError(503, 'The chapter files could not be read. Please try again.');
  return wanted
    .map((file) => ({
      letter: LETTER[file.category],
      title: file.title as string,
      category: file.category as string,
      version: file.active_version_id as string,
      pages: (chunks ?? [])
        .filter((chunk) => chunk.version_id === file.active_version_id)
        .map((chunk) => ({ page: Number(chunk.page_number), text: String(chunk.content) })),
    }))
    .filter((source) => source.pages.length);
}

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

type TopicRow = { id: string; position: number; title: string; brief: { covers?: string[]; pages?: string[] }; notes: string; lesson: Lesson | null };

async function writeTopic(
  db: SupabaseClient,
  unitId: string,
  chapter: { subject: string; name: string; titles: string[]; visualPages: number[]; professorVersion: string | null },
  topic: Pick<TopicRow, 'title' | 'brief' | 'notes' | 'position'>,
): Promise<Lesson | null> {
  const payer = chapterPayer(unitId);
  const others = chapter.titles.filter((title) => title !== topic.title);
  const input = [
    `SUBJECT: ${chapter.subject}`,
    `CHAPTER: ${chapter.name}`,
    `TOPIC ${topic.position}: ${topic.title}`,
    `COVER: ${(topic.brief.covers ?? []).join('; ')}`,
    others.length ? `Taught separately, do not teach these here: ${others.join('; ')}` : '',
    chapter.visualPages.length
      ? `The professor's slides ${chapter.visualPages.join(', ')} are mostly pictures. If one fits this topic you may show it: {"t":"slide","page":number,"caption"}.`
      : 'Do not use the "slide" form.',
    `NOTES:\n${topic.notes}`,
  ].filter(Boolean).join('\n');

  const draft = await askTutorAI<Lesson>(
    { db, payer, task: 'tutor-write', instructions: WRITE_PROMPT, input, maxOutput: 9000, timeoutMs: 110000, effort: 'medium' },
    [LUNA, LUNA, FLASH_LITE],
    (data) => cleanLesson(data) as Lesson | null,
  );
  if (!draft) return null;
  let lesson = draft;

  // A second writer with a different sense of humour. Its lines are kept only if no fact went missing.
  if (geminiReady(false)) {
    const numbered = lesson.beats.map((beat, n) => ({ n, say: beat.say }));
    const punched = await askTutorAI<{ lines: unknown[] }>(
      { db, payer, task: 'tutor-punch', instructions: PUNCH_PROMPT, input: JSON.stringify({ topic: topic.title, lines: numbered }), maxOutput: 3000, timeoutMs: 45000 },
      [FLASH_LITE],
      (data) => (Array.isArray((data as { lines?: unknown })?.lines) ? (data as { lines: unknown[] }) : null),
    );
    if (punched) lesson = applyPunch(lesson, punched.lines) as Lesson;
  }

  const checked = await askTutorAI<{ fixes: unknown[] }>(
    {
      db, payer, task: 'tutor-check', instructions: CHECK_PROMPT, maxOutput: 4000, timeoutMs: 70000,
      input: `NOTES:\n${topic.notes}\n\nLESSON "${topic.title}":\n${JSON.stringify(lesson)}`,
    },
    [LUNA],
    (data) => (Array.isArray((data as { fixes?: unknown })?.fixes) ? (data as { fixes: unknown[] }) : null),
  );
  if (checked?.fixes.length) lesson = (cleanLesson(applyFixes(lesson, checked.fixes)) as Lesson | null) ?? lesson;
  return pinSlides(lesson, chapter);
}

/** A slide is shown only from the professor's file, and only a page that was offered. */
function pinSlides(lesson: Lesson, chapter: { visualPages: number[]; professorVersion: string | null }): Lesson {
  const fix = (show?: Show): Show | undefined => {
    if (show?.t !== 'slide') return show;
    if (chapter.professorVersion && chapter.visualPages.includes(show.page)) return { ...show, version: chapter.professorVersion };
    return show.caption ? { t: 'note', text: show.caption } : undefined;
  };
  const withShow = <T extends { show?: Show }>(part: T): T => {
    const { show, ...rest } = part;
    const next = fix(show);
    return (next ? { ...rest, show: next } : rest) as T;
  };
  return {
    beats: lesson.beats.map(withShow),
    quiz: lesson.quiz.map((item) => ({ ...item, wrong: withShow(item.wrong) })),
  };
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
    resume = Boolean(rows?.length && rows.some((row) => !row.lesson));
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

export async function runChapterJob(job: Job & { resume: boolean }) {
  const { db, unitId, version } = job;
  try {
    const [info, sources] = await Promise.all([chapterInfo(db, unitId), chapterSources(db, unitId)]);
    const notes = buildNotes(sources);

    if (!job.resume) {
      await report(job, { job_step: 'Splitting the chapter into topics' });
      const plan = await askTutorAI(
        {
          db, payer: chapterPayer(unitId), task: 'tutor-plan', instructions: planPrompt(notes.maxTopics), effort: 'medium',
          input: `SUBJECT: ${info.subject}\nCHAPTER: ${info.name}\n\nNOTES:\n${notes.text}`, maxOutput: 5000, timeoutMs: 100000,
        },
        [LUNA, LUNA, FLASH_LITE],
        (data) => parsePlan(data, notes.maxTopics),
      );
      if (!plan) throw new Error('PLAN_FAILED');
      const { error } = await db.from('tutor_topics').insert(
        plan.map((topic, i) => ({
          unit_id: unitId, version, position: i + 1, title: topic.title,
          brief: { covers: topic.covers, pages: topic.pages }, notes: notesForTopic(sources, topic),
        })),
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
      visualPages: notes.visualPages, professorVersion: notes.professorVersion,
    };
    let failed = 0;
    const worker = async () => {
      for (let topic = waiting.shift(); topic; topic = waiting.shift()) {
        const lesson = await writeTopic(db, unitId, chapter, topic);
        if (!lesson) {
          failed += 1;
          continue;
        }
        const { error } = await db.from('tutor_topics').update({ lesson }).eq('id', topic.id);
        if (error) throw new Error('TOPIC_NOT_SAVED');
        topic.lesson = lesson;
        done += 1;
        await report(job, { job_done: done, job_step: label() });
      }
    };
    // Two at a time: quick enough, and gentle on a small server.
    const beat = setInterval(() => void report(job, {}).catch(() => {}), 60000);
    try {
      await Promise.all([worker(), worker()]);
      if (failed) throw new Error('TOPICS_FAILED');
      await report(job, { job_step: 'Drawing the pictures' });
      await drawPictures(job, topics.map((topic) => ({ id: topic.id, lesson: topic.lesson! })));
    } finally {
      clearInterval(beat);
    }
    await report(job, { job_status: 'ready', job_step: 'Ready to check and publish', cost_inr: await chapterCost(db, unitId) });
  } catch (error) {
    const code = error instanceof Error ? error.message : '';
    if (code === 'JOB_TAKEN_OVER') return;
    console.error('AI Tutor chapter job failed', { unitId, code: code.slice(0, 80) });
    const message = code === 'TOPICS_FAILED'
      ? 'Some topics could not be written. Press Continue and only the missing ones are written again.'
      : 'Lockie stopped halfway. Press Continue to pick up from here, nothing finished is lost.';
    await report(job, { job_status: 'failed', job_error: message, cost_inr: await chapterCost(db, unitId).catch(() => 0) }).catch(() => {});
  }
}

/** Writes one topic again and leaves the rest of the chapter alone. */
export async function rewriteTopic(db: SupabaseClient, topicId: string): Promise<Lesson> {
  const { data: topic } = await db
    .from('tutor_topics').select('id, unit_id, version, position, title, brief, notes').eq('id', topicId).maybeSingle();
  if (!topic) throw new LearningError(404, 'That topic no longer exists.');
  const [info, sources, siblings] = await Promise.all([
    chapterInfo(db, topic.unit_id),
    chapterSources(db, topic.unit_id),
    db.from('tutor_topics').select('title').eq('unit_id', topic.unit_id).eq('version', topic.version),
  ]);
  const notes = buildNotes(sources);
  const lesson = await writeTopic(
    db, topic.unit_id,
    { subject: info.subject, name: info.name, titles: (siblings.data ?? []).map((row) => row.title), visualPages: notes.visualPages, professorVersion: notes.professorVersion },
    topic,
  );
  if (!lesson) throw new LearningError(502, 'The AI did not send back a usable lesson. The old one is untouched, so please try again.');
  const beats: Beat[] = [];
  for (const beat of lesson.beats) {
    if (beat.show?.t !== 'picture') beats.push(beat);
    else {
      const id = await drawPicture(db, topic.unit_id, beat.show.prompt);
      beats.push({ ...beat, show: id ? { ...beat.show, id } : sketchInstead(beat.show) });
    }
  }
  const finished = { ...lesson, beats };
  const { error } = await db.from('tutor_topics').update({ lesson: finished, edited_at: null }).eq('id', topicId);
  if (error) throw new LearningError(503, 'The new lesson could not be saved. Please try again.');
  await db.from('tutor_chapters').update({ cost_inr: await chapterCost(db, topic.unit_id) }).eq('unit_id', topic.unit_id);
  return finished;
}

