import { createClient } from '@supabase/supabase-js';
export async function GET() {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
      key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) throw new Error();
    const db = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (url, init) =>
          fetch(url, {
            ...init,
            cache: 'no-store',
            signal: AbortSignal.timeout(8000),
          }),
      },
    });
    const { data, error } = await db
      .from('exam_events')
      .select(
        'id,name,semester,exam_type,start_date,start_time,end_date,timezone,active,featured,status,updated_at',
      )
      .eq('status', 'published')
      .eq('active', true)
      .eq('featured', true)
      .maybeSingle();
    if (error) throw new Error();
    return Response.json(
      { event: data },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch {
    return Response.json(
      { error: 'Exam calendar is temporarily unavailable.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
