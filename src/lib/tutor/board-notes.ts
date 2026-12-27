import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { lessonNotes, pickTopics } from './as-notes.mjs';
import type { Point } from './generate-helpers.mjs';
import type { Lesson } from './types';

type Row = { id: string; unit_id: string; version: number; title: string; brief: { points?: Point[] } | null };

/**
 * The published AI Tutor lessons as notes for Lockie everywhere else, so the chat teaches the way the
 * whiteboard does. Lockie puts them in new words; the lessons themselves stay in AI Tutor.
 * Lessons are an extra here: if they cannot be read, Lockie teaches from the uploaded notes alone.
 */
export async function boardNotes(db: SupabaseClient, where: { units: string[] } | { subjects: string[] }, hint: string, max = 5000): Promise<string[]> {
  const ids = 'units' in where ? where.units : where.subjects;
  if (!ids.length) return [];
  const { data: live } = await db
    .from('tutor_chapters').select('unit_id, live_version, units!inner(status)')
    .not('live_version', 'is', null).eq('units.status', 'published').in('units' in where ? 'unit_id' : 'subject_id', ids);
  if (!live?.length) return [];
  const version = new Map(live.map((row) => [row.unit_id as string, Number(row.live_version)]));
  const { data } = await db.from('tutor_topics').select('id, unit_id, version, title, brief').in('unit_id', [...version.keys()]).order('position').limit(1000);
  const picked = pickTopics(((data ?? []) as Row[]).filter((row) => row.version === version.get(row.unit_id)), hint, version.size === 1);
  if (!picked.length) return [];
  const { data: lessons } = await db.from('tutor_topics').select('id, lesson').in('id', picked.map((row) => row.id));
  const byId = new Map((lessons ?? []).map((row) => [row.id as string, row.lesson as Lesson | null]));
  return picked.map((row) => lessonNotes(row.title, byId.get(row.id), hint, Math.floor(max / picked.length))).filter(Boolean);
}
