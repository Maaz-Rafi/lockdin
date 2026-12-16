import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getStudentAccess } from '@/lib/auth/student';
import { sameOrigin } from '@/lib/auth/password.mjs';
import { studentContext } from '@/lib/learning/server';
import { updateStudentMySemester } from '@/lib/learning/semester-scope';

export async function PATCH(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  const access = await getStudentAccess();
  if (!access.authorized || !access.profile) {
    return NextResponse.json({ error: 'Approved student access required.' }, { status: access.status });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }

  const allowedKeys = ['nickname', 'is_public', 'theme_preference', 'preferred_mode', 'current_semester_id'];
  const keys = body && typeof body === 'object' ? Object.keys(body) : [];
  if (!keys.length || keys.some((key) => !allowedKeys.includes(key))) {
    return NextResponse.json(
      { error: 'Only nickname, leaderboard privacy, theme, study mode, and semester preferences can be updated.' },
      { status: 400 },
    );
  }

  const update: Record<string, unknown> = {};
  if ('nickname' in body) {
    if (typeof body.nickname !== 'string' || body.nickname.trim().length > 40) {
      return NextResponse.json({ error: 'Nickname may be up to 40 characters.' }, { status: 400 });
    }
    update.nickname = body.nickname.trim() || null;
  }
  if ('is_public' in body) {
    if (typeof body.is_public !== 'boolean') {
      return NextResponse.json({ error: 'Invalid leaderboard privacy setting.' }, { status: 400 });
    }
    update.is_public = body.is_public;
  }
  if ('theme_preference' in body) {
    if (body.theme_preference !== 'light' && body.theme_preference !== 'dark') {
      return NextResponse.json({ error: 'Theme preference must be light or dark.' }, { status: 400 });
    }
    update.theme_preference = body.theme_preference;
  }
  if ('preferred_mode' in body) {
    if (body.preferred_mode !== 'guide' && body.preferred_mode !== 'classic') {
      return NextResponse.json({ error: 'Study mode preference must be guide or classic.' }, { status: 400 });
    }
    update.preferred_mode = body.preferred_mode;
  }

  let latestProfile = { ...(access.profile as unknown as Record<string, unknown>) };

  if ('current_semester_id' in body) {
    const semId = typeof body.current_semester_id === 'string' ? body.current_semester_id.trim() : '';
    try {
      const ctx = await studentContext();
      const saved = await updateStudentMySemester(ctx.db, ctx.profile, semId);
      latestProfile = { ...(saved.profile as unknown as Record<string, unknown>) };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Only published semesters can be selected.';
      return NextResponse.json({ error: msg }, { status: 400 });
    }
  }

  if (Object.keys(update).length > 0) {
    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase
      .from('profiles')
      .update(update)
      .eq('id', access.profile.id)
      .select('*')
      .single();

    if (error) {
      if (
        (error.code === '42703' || error.code === 'PGRST204') &&
        ('theme_preference' in update || 'preferred_mode' in update)
      ) {
        const { theme_preference: _ignoredTheme, preferred_mode: _ignoredMode, ...fallbackUpdate } = update;
        void _ignoredTheme;
        void _ignoredMode;
        if (Object.keys(fallbackUpdate).length === 0) {
          return NextResponse.json(
            { profile: latestProfile, syncedToProfile: false },
            { headers: { 'Cache-Control': 'private, no-store' } },
          );
        }
        const fallback = await supabase
          .from('profiles')
          .update(fallbackUpdate)
          .eq('id', access.profile.id)
          .select('*')
          .single();
        if (!fallback.error) {
          return NextResponse.json(
            { profile: fallback.data, syncedToProfile: false },
            { headers: { 'Cache-Control': 'private, no-store' } },
          );
        }
      }
      return NextResponse.json({ error: 'Profile settings could not be saved.' }, { status: 503 });
    }
    latestProfile = data as Record<string, unknown>;
  }

  return NextResponse.json(
    { profile: latestProfile, syncedToProfile: true },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}
