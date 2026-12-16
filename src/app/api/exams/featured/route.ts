import { createClient } from '@supabase/supabase-js';
import { unstable_cache } from 'next/cache';
import { studentContext } from '@/lib/learning/server';
import { getEffectiveStudentSemester } from '@/lib/learning/semester-scope';
import { featuredExamTag } from '@/lib/learning/cache-tags';

const featuredExam = unstable_cache(
  async (url: string, semesterNumber: number | null) => {
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) throw new Error();
    const db = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (u, init) => fetch(u, { ...init, cache: 'no-store', signal: AbortSignal.timeout(8000) }),
      },
    });
    let query = db
      .from('exam_events')
      .select('id,name,semester,exam_type,start_date,start_time,end_date,timezone,active,featured,status,updated_at')
      .eq('status', 'published')
      .eq('active', true)
      .eq('featured', true);

    if (semesterNumber !== null) {
      query = query.eq('semester', semesterNumber);
    }

    const { data, error } = await query.limit(1).maybeSingle();
    if (error) throw new Error();
    if (data || semesterNumber === null) return data;

    // Fallback to nearest published active exam inside student's semester
    const nextRes = await db
      .from('exam_events')
      .select('id,name,semester,exam_type,start_date,start_time,end_date,timezone,active,featured,status,updated_at')
      .eq('status', 'published')
      .eq('active', true)
      .eq('semester', semesterNumber)
      .order('start_date', { ascending: true })
      .limit(1)
      .maybeSingle();
    return nextRes.data ?? null;
  },
  ['featured-exam'],
  { tags: [featuredExamTag], revalidate: 30 },
);

export async function GET() {
  try {
    let semNum: number | null = null;
    const ctx = await studentContext().catch(() => null);
    if (ctx?.profile) {
      const effective = await getEffectiveStudentSemester(ctx.db, ctx.profile);
      semNum = effective.semesterNumber;
    }
    const event = await featuredExam(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '', semNum);
    return Response.json({ event }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return Response.json(
      { error: 'Exam calendar is temporarily unavailable.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
