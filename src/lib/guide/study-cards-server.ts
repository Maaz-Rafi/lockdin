import 'server-only';
import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { LearningError } from '@/lib/learning/server';
import { cleanCards, reviewCard } from './study-cards.mjs';

export interface StudyCard {
  id: string;
  topic_title: string;
  kind: 'flashcard' | 'trick';
  front: string;
  back: string;
  box: number;
  next_review_at: string;
  created_at: string;
}

const COLUMNS = 'id, topic_title, kind, front, back, box, next_review_at, created_at';
const MAX_CARDS = 600;
const UUID_RE = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const uuidOrNull = (v: unknown) => (typeof v === 'string' && UUID_RE.test(v) ? v : null);

/** The table arrives with a migration, so say so plainly until it has been applied. */
function fail(error: { code?: string }): never {
  if (error.code === '42P01' || error.code === 'PGRST205')
    throw new LearningError(503, 'Saving cards is not switched on yet. Your admin needs to run the latest database update.', 'CARDS_NOT_READY');
  throw new LearningError(503, 'Your cards could not be reached. Please try again.');
}

export async function listStudyCards(db: SupabaseClient, studentId: string) {
  const { data, error } = await db
    .from('student_study_cards')
    .select(COLUMNS)
    .eq('user_id', studentId)
    .order('next_review_at', { ascending: true })
    .limit(MAX_CARDS);
  if (error) fail(error);
  const cards = (data ?? []) as StudyCard[];
  const now = Date.now();
  return { cards, dueCount: cards.filter((c) => Date.parse(c.next_review_at) <= now).length };
}

export async function saveStudyCards(
  db: SupabaseClient,
  studentId: string,
  input: { kind?: unknown; cards?: unknown; topicTitle?: unknown; subjectId?: unknown; topicId?: unknown },
) {
  const kind = input.kind === 'trick' ? 'trick' : 'flashcard';
  const cards = cleanCards(input.cards);
  if (!cards.length) throw new LearningError(400, 'There is nothing to save yet.');
  const { count, error: countError } = await db
    .from('student_study_cards')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', studentId);
  if (countError) fail(countError);
  if ((count ?? 0) + cards.length > MAX_CARDS)
    throw new LearningError(409, `You already have ${MAX_CARDS} cards saved. Delete a few old ones first.`);
  const { error } = await db.from('student_study_cards').upsert(
    cards.map((c) => ({
      user_id: studentId,
      subject_id: uuidOrNull(input.subjectId),
      topic_id: uuidOrNull(input.topicId),
      topic_title: String(input.topicTitle ?? '').trim().slice(0, 160),
      kind,
      front: c.front,
      back: c.back,
      fingerprint: createHash('md5').update(`${kind}:${c.front.toLowerCase()}`).digest('hex'),
    })),
    // Saving the same card again must not reset how well you know it.
    { onConflict: 'user_id,fingerprint', ignoreDuplicates: true },
  );
  if (error) fail(error);
  return { saved: cards.length };
}

export async function reviewStudyCard(db: SupabaseClient, studentId: string, cardId: unknown, knew: boolean) {
  const id = uuidOrNull(cardId);
  if (!id) throw new LearningError(400, 'Card not found.');
  const { data, error } = await db
    .from('student_study_cards')
    .select('id, box')
    .eq('id', id)
    .eq('user_id', studentId)
    .maybeSingle();
  if (error) fail(error);
  if (!data) throw new LearningError(404, 'Card not found.');
  const next = reviewCard(Number(data.box), knew);
  const { error: updateError } = await db
    .from('student_study_cards')
    .update({ box: next.box, next_review_at: next.nextReviewAt, updated_at: new Date().toISOString() })
    .eq('id', id)
    .eq('user_id', studentId);
  if (updateError) fail(updateError);
  return { box: next.box, nextReviewAt: next.nextReviewAt };
}

export async function deleteStudyCard(db: SupabaseClient, studentId: string, cardId: unknown) {
  const id = uuidOrNull(cardId);
  if (!id) throw new LearningError(400, 'Card not found.');
  const { error } = await db.from('student_study_cards').delete().eq('id', id).eq('user_id', studentId);
  if (error) fail(error);
  return { deleted: true };
}
