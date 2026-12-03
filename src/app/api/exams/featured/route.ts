import { createClient } from '@supabase/supabase-js';
import { unstable_cache } from 'next/cache';
import { featuredExamTag } from '@/lib/learning/cache-tags';
import { redisGetJson, redisSetJson } from '@/lib/cache/redis';

const featuredExam = unstable_cache(async (url: string) => {
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error();
  const db = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (url, init) => fetch(url, { ...init, cache: 'no-store', signal: AbortSignal.timeout(8000) }),
    },
  });
  const { data, error } = await db
    .from('exam_events')
    .select('id,name,semester,exam_type,start_date,start_time,end_date,timezone,active,featured,status,updated_at')
    .eq('status', 'published')
    .eq('active', true)
    .eq('featured', true)
    .maybeSingle();
  if (error) throw new Error();
  return data;
}, ['featured-exam'], { tags: [featuredExamTag], revalidate: 30 });

export async function GET() {
  try {
    const cacheKey = `featured-exam:${process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''}`;
    const cached = await redisGetJson<{ event: unknown }>(cacheKey);
    if (cached) {
      return Response.json(cached, {
        headers: { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60' },
      });
    }
    const event = await featuredExam(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '');
    await redisSetJson(cacheKey, { event }, 30);
    return Response.json({ event }, {
      headers: { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60' },
    });
  } catch {
    return Response.json(
      { error: 'Exam calendar is temporarily unavailable.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
